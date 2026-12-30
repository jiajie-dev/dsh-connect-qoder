/**
 * 失败与换号的纯判据（从 index.ts 拆出；导出仍由 index.ts 再导出，API 不变）。
 *
 * 这些函数只依赖注入的上下文与纯类型，不碰 ctx / 配置 / 网络；留在 apply()
 * 尾部会让 index.ts 膨胀到 3000 行，且纯规则无法在不加载整个插件的情况下阅读。
 *
 * @module dsh-connect-qoder/failover-rules
 */

import { fallbackCooldownOf } from './account-pool.ts'
import { qoderAccountId } from './credentials.ts'
import { redactUpstreamText } from './redact.ts'
import type { QoderPoolProbe } from './account-pool.ts'
import type { QoderWebProbeOutcome, QoderWebQuotaExhaustion } from './status-paths.ts'
import type { UpstreamErrorKind } from './upstream.ts'

const FAILOVER_ANNOUNCE_MAX_ENTRIES = 32

const FAIL_OVER_OUTCOME: Record<string, QoderWebProbeOutcome> = {
  // `auth` 不在这张表里：它要分「确认过」与「只是状态兜底猜的」两种处置，
  // 由 credentialOutcomeOf 按上游状态/业务码判定（issue #6）。放进表里就会
  // 又变成一张「一律永久排除」的表。
  'rate-limited': 'rate-limited',
  'quota-exhausted': 'out-of-credit',
  network: 'unavailable',
  transient: 'unavailable',
}

/**
 * 「凭据被拒」这条结论**有没有凭据**。
 *
 * `auth` 这个 kind 只说「像凭据问题」，不说「凭什么」。两种来源的处置必须不同
 * （issue #6）：
 *
 * - **业务码 `105` 确认**（官方码表：登录态或 Access Token 已过期）—— 令牌真的
 *   被拒了，等也没用，永久剔除是对的。
 * - **HTTP 401** —— 401 在这套上游语义里就是凭据被拒，同样永久剔除。
 * - **只是 HTTP 403 兜底猜的**（`classifyHttpStatus` 的 `401/403 → auth`）——
 *   上游把「当日用量用尽」「排队中」「限流」也装在 403 里（实测 403 + 码 110 /
 *   10605）。此时永久剔除会把一个几分钟到几小时就自愈的账号踢出池，而且
 *   **不自愈**：用户被要求换 PAT，换了也没用（问题从来不在凭据）。
 *
 * 所以这里只把**确认过**的拒绝记成永久排除，没确认的降级为冷却（`unavailable`
 * ⇒ `exclusionOf` 走冷却期，到期自动回池）。
 *
 * `context` 缺席（旧调用方 / 不知道来源）时保持原语义：永久排除 —— 宁可多剔除，
 * 也不让一个坏账号一直留在池里被反复选中。
 */
export function credentialOutcomeOf(
  context?: { status?: number | undefined, code?: string | undefined },
): QoderWebProbeOutcome {
  if (context === undefined) return 'credential-rejected'
  if (context.code === '105') return 'credential-rejected'
  if (context.status === 401) return 'credential-rejected'
  return 'unavailable'
}

/**
 * 一次**真实请求**失败要写进账号池的那条测量；kind 不可映射时返回 undefined
 * （不写：内容策略拒绝是「这一次输入」的事实，不是账号的事实，见
 * `exclusionOf` 的 policy-rejected 分支）。
 *
 * 抽成模块级纯函数并导出，是因为它此前是 `onServingFailure` 里的一段内联字面量，
 * 而那段代码有一个**已经发生过的**缺陷：上游原文被丢掉（参数写成 `_message`），
 * 于是池里只有一句结论、没有依据 —— 用户实拍那条 `credential-rejected` 记录连
 * `message` 都没有，卡片只能空口指控「PAT 被拒」，而真相（`code 110` 当日用量
 * 用尽）就在被丢掉的那串字符里。探针路径早就带原文（`redactUpstreamText`），
 * 两条路径写同一个文件却只有一个带。
 *
 * 按本项目的既有教训（「判据与动作打包，于是动作有没有真的发生也能被断言」），
 * 把它做成可测函数而不是留在接线里：接线变异掉，测试照样全绿过一次了。
 *
 * `context`（上游状态 + 业务码）决定「凭据被拒」是永久排除还是冷却，见
 * {@link credentialOutcomeOf}。
 */
export function liveRequestProbe(
  kind: UpstreamErrorKind,
  message: string,
  modelId?: string,
  context?: {
    status?: number | undefined
    code?: string | undefined
    /** 上游申报的等待时长（毫秒），issue #26。 */
    retryAfterMs?: number | undefined
    /** 上游说「我在排队」的证据，issue #26。 */
    queue?: { isQueued: boolean, queueCount?: number, queueType?: string, retryAfterSeconds?: number, serviceAvailable?: boolean } | undefined
    /**
     * 「当日用量用尽」的恢复时刻（签到快照里的 `refreshAtMs`），issue #32。
     *
     * 真实请求撞 `110` 时，上游报文里**没有**等待时长（那是 `10605` 排队信封
     * 才有的字段），于是这条路径此前只能落一条没有 `retryAtMs` 的记录，池子
     * 按 30 分钟兜底 —— 一个要等到次日窗口才恢复的号，每 30 分钟被真实请求
     * 撞一次。探测路径（`probeThrough`）早就接上了这个值，真实路径没有。
     *
     * 只在 `out-of-credit` 时采用，与 {@link cooldownOf} 同一顺序：上游申报的
     * 时长优先，其次才是快照推出来的窗口时刻。
     */
    quotaRefreshAtMs?: number | undefined
  },
): QoderPoolProbe | undefined {
  // 排队优先（issue #26）：上游明说「在排队、服务是好的、30 秒后再来」，
  // 那就不该被记成「连不上上游」（`unavailable`）。上游自己的话比 kind 更具体。
  //
  // 但「排队」有两个形态，必须分开（issue #29）：
  // - `serviceAvailable: true` → `queued`：等一等就好，换号也有意义；
  // - `serviceAvailable: false` → `unavailable`：上游整体在拒服务
  //   （现场 `queueCount: 0`），换号、换 PAT 都无效。记成账号级 `queued`
  //   会让用户以为自己的凭据坏了。
  const queuedByFlag = context?.queue?.isQueued === true
  // issue #44：`10605` 官方定义就是「模型请求排队」（docs.qoder.com/sdk/errors），
  // 是**业务码**层面的排队事实。现场报文被 UI 截断/内层形态导致 `queueOf` 没能
  // 读出 `isQueued` 时，仅靠 flag 会把明确的 403+10605 答复误判成
  // `transient → unavailable` →「连不上上游——上游没有给出可用答复」（两句都错）。
  // 所以业务码 10605 也作为排队信号：它比 flag 弱（flag 带 serviceAvailable 等
  // 更具体的信息），但比「按 kind 猜」强，且只认上游自己给的业务码，不猜字段。
  const queued = queuedByFlag || context?.code === '10605'
  // 「上游整体拒服务」只在 flag 明确给了 serviceAvailable:false 时成立（issue #29）。
  // 业务码 10605 这条兜底路没有 serviceAvailable 证据，不能据此判成整体不可用。
  const upstreamDown = queuedByFlag && context?.queue?.serviceAvailable === false
  const outcome = queued
    ? upstreamDown ? 'unavailable' : 'queued'
    : kind === 'auth' ? credentialOutcomeOf(context) : FAIL_OVER_OUTCOME[kind]
  if (outcome === undefined) return undefined
  const now = Date.now()
  const retryAfterMs = context?.retryAfterMs
  // 「什么时候能再用」有两个来源，必须分清（issue #32）：
  // - 上游申报的等待时长（排队信封）—— 上游明说的时间；
  // - 签到快照里的当日窗口结束时刻 —— **本地推算**的时间（上游只在活动页
  //   给过「次日 10:00」这种口径，`110` 报文本身不带时刻）。
  // 顺序与 `cooldownOf` 一致：申报值优先。`retrySource` 一路带到卡片，否则
  // 用户会把「快照推的」读成「上游说的」。
  const quotaRefreshAtMs = context?.quotaRefreshAtMs
  const retry = retryAfterMs !== undefined && Number.isFinite(retryAfterMs) && retryAfterMs > 0
    ? { retryAtMs: now + retryAfterMs, retrySource: 'upstream-reported' as const }
    : outcome === 'out-of-credit' && quotaRefreshAtMs !== undefined && Number.isFinite(quotaRefreshAtMs)
      ? { retryAtMs: quotaRefreshAtMs, retrySource: 'quota-refresh' as const }
      : {}
  return {
    outcome,
    atMs: now,
    source: 'live-request',
    // 真实请求能说出「哪个模型」时就带上；说不准就不写（而不是写个猜的）。
    // 缺省时这条结论适用于任何模型，是修复前的粗糙行为，不是「所有模型都同意」。
    ...(modelId === undefined || modelId === '' ? {} : { modelId }),
    // 上游申报的等待时刻（issue #26）：上游说「等 30 秒」就是等 30 秒。此前这条
    // 路把申报值丢了，池子按 30 分钟兜底 —— 差 60 倍。
    // issue #32：申报值缺席时，`out-of-credit` 用签到快照的当日窗口时刻，别退
    // 回 30 分钟。
    ...retry,
    // issue #32 第一条建议：连窗口时刻都没有时，这次排除走的是**本地兜底节奏**。
    // `retryAtMs` 继续缺席（那个字段只放上游/推算给出的时刻），改用 `retrySource`
    // 留下痕迹 —— 否则它与「上游没说、我们也不打算再试」在数据里长得一模一样。
    ...fallbackCooldownOf(outcome, retry.retryAtMs, retry.retrySource),
    ...queued
      ? {
          queue: {
            ...context?.queue?.queueCount === undefined ? {} : { queueCount: context.queue.queueCount },
            ...context?.queue?.queueType === undefined ? {} : { queueType: context.queue.queueType },
          },
        }
      : {},
    // 空串不写：那是「没有原因」，与「原因是空」是两件事（卡片按 undefined 说
    // 「上游未给出」）。非空一律脱敏后带上 —— pt- 形态的凭据绝不能进落盘文件。
    ...(message === '' ? {} : { message: redactUpstreamText(message) }),
  }
}

/**
 * 一次真实请求的失败要不要记成**区域级**的「上游报额度耗尽」通知。
 *
 * 与 {@link liveRequestProbe} 的分工：那条按**账号**记、供池换号决策用，且有
 * 两道门（池关不记盘、非成员不记）；这条按**区域**记、纯粹给 UI 看——池关着时
 * 一次 code 110 的失败此前在任何面板上都无处显示（0.7.x 的「今日额度疑似已
 * 用尽」胶囊拆掉后留下的缺口）。只要 `kind` 是 `quota-exhausted`（上游业务码
 * 命中配额族）就记，展示口径「最近一次」——上游恢复正常不会主动通知，所以不
 * 设失效时刻，事实性由时间戳保证。
 *
 * 抽成纯函数的理由同 `liveRequestProbe`：接线变异掉时测试仍能钉住判据。
 */
export function liveQuotaExhaustion(
  kind: UpstreamErrorKind,
  message: string,
  context: { status?: number | undefined, code?: string | undefined } | undefined,
  nowMs: number,
): QoderWebQuotaExhaustion | undefined {
  if (kind !== 'quota-exhausted') return undefined
  return {
    ...(context?.code === undefined || context.code === '' ? {} : { code: context.code }),
    message: redactUpstreamText(message),
    atMs: nowMs,
  }
}

/** 「这个区域此刻允不允许替用户换号」所需要的那一个偏好位。 */
export interface PoolGate {
  enabled: boolean
  memberAccountIds: readonly string[]
}

/**
 * **池开关是换号的唯一授权。** 关闭时不得改用任何别的账号。
 *
 * 这一条此前**缺着**：`nextFailoverCredential` 只读成员名单、从不读
 * `enabled`，于是「关掉账号池」这个最核心的开关**对换号完全无效** —— 只要
 * 成员非空，插件就永远在失败后悄悄换到另一个 PAT 计费，而用户以为自己关掉了
 * 自动行为。默认值是 `enabled: false`，所以这是**每一条全新安装**都在踩的路径。
 *
 * 注意作用域：签到/测试这两个**手动**批量动作**不**挂在这个开关上 —— 它们由
 * 用户亲手点击，不属于「插件替你决定」。只有换号与失败记录设门。
 */
export function poolAllowsFailover(prefs: PoolGate): boolean {
  return prefs.enabled
}

/**
 * 该不该把一次「正在服务的请求失败」记成池状态。
 *
 * 两条守卫各挡一类误伤：
 *
 *  1. **池关不记**：关掉池子意味着插件不再替用户选号、也不再替用户换号。此时
 *     仍把失败写进池状态，用户下次开池会看到一堆根本没参与过任何决策的「上次
 *     失败」，也与「关了就完全回到手动选号」这条承诺冲突。
 *  2. **非成员不记**：勾选成员就是「我同意让这些号参与」。没勾的号不该因为一次
 *     恰好用了它的请求就被判出池 —— 那等于把用户没授权的开销当成默认值。
 *
 * `invalid-request` 一类不必在这里再挡：shim 的 `isFailoverEligible` 已经排除过
 * 它们（400 换谁都是 400），`liveRequestProbe` 不会为它们产出记录。
 */
export function shouldRecordPoolFailure(prefs: PoolGate, accountId: string): boolean {
  if (!prefs.enabled) return false
  if (accountId === '') return false
  return prefs.memberAccountIds.includes(accountId)
}

/**
 * 一条换号播报的去重键：**同一个事实**才合并。
 *
 * 键里刻意含接管账号与失败种类：换成另一个账号回答、或失败原因变了
 * （限流 → 用尽），都是新事实，应当再说一次。反之，一次 Agent 回合里十几轮
 * 调用都以「A 用尽 → B 回答」进行时，它们只是同一件事重复了十几遍。
 */
export function failoverAnnounceKey(input: {
  fromAccountId: string
  toAccountId: string
  kind: string
}): string {
  return `${input.fromAccountId}\u0000${input.toAccountId}\u0000${input.kind}`
}

/**
 * 记录并回答「这条播报是否应当发出」：第一次 true，之后同一个键 false。
 *
 * `seen` 是调用方的有界 Map（值只当作插入顺序序号用，不参与判断）。重复的键会
 * 被重新插入，从而在超限淘汰时保住仍然活跃的那一条。
 */
export function shouldAnnounceFailoverOnce(
  seen: Map<string, number>,
  input: { fromAccountId: string, toAccountId: string, kind: string },
): boolean {
  const key = failoverAnnounceKey(input)
  if (seen.has(key)) {
    seen.delete(key)
    seen.set(key, 0)
    return false
  }
  seen.set(key, 0)
  while (seen.size > FAILOVER_ANNOUNCE_MAX_ENTRIES) {
    const oldest = seen.keys().next()
    if (oldest.done === true) break
    seen.delete(oldest.value)
  }
  return true
}

/** 某个账号不再被排除时，把它参与过的播报记录一并清掉（下一次重新播报）。 */
export function clearAnnouncedFailoversFrom(seen: Map<string, number>, accountId: string): void {
  const prefix = `${accountId}\u0000`
  for (const key of [...seen.keys()]) {
    if (key.startsWith(prefix) || key.includes(`\u0000${accountId}\u0000`)) seen.delete(key)
  }
}

/**
 * @deprecated 用 {@link quotaRefreshOfAccount}（按账号 id）或
 * {@link quotaRefreshOfStored}（再叠一层磁盘）。
 *
 * 保留它只为**不删已发布过的导出**（1.17.4 的 `lib/index.d.ts` 里有这个名字，
 * 补丁版本不该把它拿走）。但它正是 issue #32 那个坑的形状：它替调用方把 PAT
 * 派生成 id，而真实请求路径手里**本来就是 id** —— 再派生一次得到
 * `pat-<hash(pat-…)>`，永远取不到，修复静默失效而纯函数测试全绿。
 *
 * 只在你手里确实是 PAT 时用它；其余情况直接用 id 那个入口。
 */
export function quotaRefreshOf(
  snapshot: Readonly<Record<string, { refreshAtMs?: number }>> | undefined,
  pat: string,
): { quotaRefreshAtMs?: number } {
  return quotaRefreshOfAccount(snapshot, qoderAccountId(pat))
}

/**
 * 「当日用量用尽」(code 110) 的恢复时刻，从签到快照按**账号 id** 取。
 *
 * 上游在签到报文里给了这个时刻（`daily.endAt`），签到批次把它存进快照；这里
 * 就按 id 取。取不到时返回 `{}`（不传）—— 这是**故意的保守**：宁可用 30 分钟
 * 兜底，也不在本机编一个「次日零点」。官方页面上那个数字才是准的，编出来的会
 * 让用户在错的时间回来（与 `cooldownOf` 的既有注释同一条规矩）。
 *
 * ⚠️ **键是账号 id（`pat-…`），不是 PAT**，这是 issue #32 那个坑：真实请求路径
 * （`onServingFailure`）只拿得到 `accountId`，而探测路径手里是 PAT。曾经有一个
 * 内部先 `qoderAccountId(pat)` 再取的入口，把 `pat-abc…` 再哈希一次得到
 * `pat-<hash(pat-…)>`，于是永远取不到、修复静默失效（纯函数测试还全绿）。
 * 现在派生一律由**调用方**做，本函数只认 id —— 少一个入口就少一处能踩。
 */
export function quotaRefreshOfAccount(
  snapshot: Readonly<Record<string, { refreshAtMs?: number }>> | undefined,
  accountId: string,
): { quotaRefreshAtMs?: number } {
  const refreshAtMs = snapshot?.[accountId]?.refreshAtMs
  return refreshAtMs === undefined ? {} : { quotaRefreshAtMs: refreshAtMs }
}

/**
 * 同上，但在进程内快照之外再看一眼**落过盘**的窗口时刻（issue #32 第三条）。
 *
 * 为什么需要第三个入口：`checkinSnapshots` 是进程内对象，注释里也写了「重启后
 * 由下一次签到重新写入」。而 110 的兜底冷却恰恰只在「窗口时刻不知道」时生效 ——
 * 于是进程一重启兜底就必然生效，用户看到的就是「这个号每半小时被试探一次」。
 * 窗口时刻本身是一个**绝对时间点**（上游活动行的 `endAt`），它跨重启仍然成立。
 *
 * 顺序：进程内快照优先（它带今天的 `claimed` 语境），其次磁盘。两者都没有时
 * 返回 `{}`，让调用方走兜底 —— 与这套代码一贯的「宁缺勿错」同规。
 */
export function quotaRefreshOfStored(
  snapshot: Readonly<Record<string, { refreshAtMs?: number }>> | undefined,
  stored: Readonly<Record<string, number>> | undefined,
  accountId: string,
  nowMs: number = Date.now(),
): { quotaRefreshAtMs?: number } {
  const fromSnapshot = quotaRefreshOfAccount(snapshot, accountId)
  if (fromSnapshot.quotaRefreshAtMs !== undefined) return fromSnapshot
  const fromDisk = stored?.[accountId]
  // 已经过去的窗口时刻不算数：拿一个旧日期去当「下次恢复时刻」会让这个号被
  // 判到很久以后才解禁，而那时上游早就恢复了。
  return fromDisk === undefined || fromDisk <= nowMs ? {} : { quotaRefreshAtMs: fromDisk }
}
