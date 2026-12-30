/**
 * The account pool's card section.
 *
 * 参考：dingminhua/dsh-connect-workbuddy（MIT，Copyright (c) 2026 LaoDing）
 *   — `AccountPool.tsx`：草稿态 + dirty 标记 + 「保存/放弃」、`writeField` 验证
 *     写入、批量测试进度、活动日志的计时/配色、池表格的分列与配色，全部沿用。
 * 改动（按 Qoder 现实）：
 *   1. 每日签到走 campaigns 端点，`checkinSupported` 按区域判定（CN 与国际版均已
 *      接通）；为 false 的区域，签到按钮与那一列整体不渲染；
 *   2. 批量测试走 `POST /pool?action=test`，Host 一次性返回 JSON
 *      `{action, modelId, rows}`；**在飞期间**另用 `GET /pool?action=progress`
 *      逐秒读「哪几行已经处理完」（只读宿主内存、不碰上游），活动日志据此
 *      **逐条**落行——等整批响应才写，六行会共用同一秒的时间戳；
 *   3. 账号来自 PAT（settings / env / vault）。**两件不同的事必须分开**：
 *        - 移出池 = 取消勾选并保存（只改 `memberAccountIds`，凭据留着）；
 *        - 彻底删除 = 行内「删除」按钮 + 二次确认（删 vault 条目，并连带收掉
 *          配置里指向它的 `accountId` 与 `memberAccountIds` 残骸）。
 *      此前只有一个「移除」按钮，它做的其实是移出池，却长得像删除：用户点它
 *      期望账号消失，PAT 却原封不动留在 vault 里，「全选」一下又回来了（用户
 *      实拍：「删除唯一的号，但是号并没有删除干净」）。移出池现在只由勾选框表达
 *      （workbuddy 同规），按钮留给真正不可恢复的那个动作。
 *   4. settings / env 的 PAT 不归本插件管，删不动，所以那些行不给删除按钮。
 *
 * Add-PAT 与导出/导入由卡片以单独小节渲染（`AddAccount` / `AccountTransfer`），
 * 本模块只负责池本身：批量动作、成员勾选、偏好设置、活动日志。
 *
 * @module dsh-connect-qoder/client/AccountPool
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLayoutEffect } from 'react'
import { createElement as h } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CreditsPopover } from './credits-popover.tsx'
import {
  CHECKIN_NO_ACTIVITY_MESSAGE,
  QODER_POOL_ACCOUNT_PARAM,
  QODER_POOL_PATH,
  QODER_GITHUB_URL,
  withQoderRegionAndAction,
  withQoderRouteAction,
  withQoderRouteAccount,
} from '../status-paths.ts'
import type {
  QoderWebPool,
  QoderWebPoolAccount,
  QoderWebPoolCheckinRow,
  QoderWebPoolModel,
  QoderWebPoolTestRow,
  QoderWebProbeOutcome,
  QoderWebProbeResult,
  QoderWebRegion,
} from '../status-paths.ts'
import { exclusionText } from './exclusion-text.ts'
import { displayMultiplierOf } from '../promo.ts'
import { BusyOverlay } from './BusyOverlay.tsx'
import type { Translate } from './locales.ts'
import { probeLabelOf, probeResultView } from './probe-label.ts'
import { probeAgeText, probeSourceText } from './probe-age.ts'
import { PROBE_INPUT_TOKEN_CHOICES } from '../probe.ts'
import { remainingText, todayCheckinOpenMs, nextCheckinTime } from './remaining.ts'
import type { QoderActivityCheckinEntry } from '../activity-log.ts'

/** 池日志行的时间戳：只要时钟（日志是「刚刚/刚才」的语境，不需要日期）。 */
function formatClock(atMs: number): string {
  const d = new Date(atMs)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
import {
  draftBaseFor,
  effectiveMemberIds,
  poolFailureText,
  usableMemberIds,
} from './pool-state.ts'
import { isFileContentionWriteError, writePoolPreferences } from './account-selection.ts'
import type { QoderAccountScope } from './account-selection.ts'

/** 客户端写进落盘活动记录的文本行。 */
interface PoolLogTextEntry {
  atMs: number
  text: string
  tone: 'ok' | 'warn' | 'error' | 'info'
}

/** 一行活动记录：客户端文本行，或宿主写的签到事实（渲染时按语种翻译）。 */
type PoolLogEntry = PoolLogTextEntry | QoderActivityCheckinEntry

/** 活动日志条数上限（超出裁最旧）。 */
const LOG_LIMIT = 50

/**
 * 「使用哪个账号」下拉里代表「当前没有任何账号在生效」的哨兵值。
 *
 * 不能用 `''`：那正是「自动（设置 → 环境变量 → 保险库）」这个**真实选项**的
 * 值。共用会让下拉在没有生效账号时显示成「自动」，等于替用户宣称了一个他没做
 * 过的选择——而这正是这个控件存在的意义所在（不显示看起来正常、实际没在跑的
 * 东西）。哨兵带下划线前缀，不可能与真实账号 id 撞上（id 形如 `pat-<hex>`）。
 */
const MANUAL_ACCOUNT_NONE = '__none__'

/** The preferences the card edits as a draft. */
export interface PoolPreferences {
  enabled: boolean
  targetModelId: string
  /** Tokens each test probe sends; `0` means the host's measured default. */
  probeInputTokens: number
  /** The account ids checked into this pool. */
  memberAccountIds: readonly string[]
  /**
   * 用户手动排定的优先级（靠前的先用）。空 = 完全由积分策略决定。
   *
   * 与 `memberAccountIds` 分开：那个是「谁在池里」，这个是「先用谁」。
   */
  orderAccountIds: readonly string[]
  /**
   * 每天在后台自动签到（issue #36）。缺省读作 `false`。
   *
   * 它是这个卡片里**唯一授权后台写入用户账号**的开关，所以缺席绝不能读成开
   * （见 `saved` 里那句 `=== true`）。
   */
  autoCheckin: boolean
}

export interface AccountPoolProps {
  t: Translate
  region: QoderWebRegion
  /** The Host's pool state; absent when the Host has no pool support. */
  pool?: QoderWebPool
  settingsScope?: QoderAccountScope | undefined
  /** Whether the SAME card's other save (the model list) is in flight. */
  siblingBusy?: boolean | undefined
  /**
   * Reports THIS pool's own save in flight, so the card can disable the model
   * save / region switch / credits switch while it runs (workbuddy's
   * `onBusyChange` pattern): pool and models write into ONE region slot, and a
   * stale-snapshot save from either side would roll back the other's write.
   */
  onBusyChange?: ((busy: boolean) => void) | undefined
  /**
   * The account tools (add a PAT / export-import), rendered in a dashed box at
   * the TOP of the settings block — after the heading, before the hint — so
   * "which accounts does this region have" is answered in one place. The card
   * owns these (they need its refresh + region), so they arrive as a node.
   */
  accountTools?: ReactNode | undefined
  /** 内嵌形态：标题栏右侧的「+ 添加 PAT」按钮（自带弹窗 portal）。 */
  addAccountTool?: ReactNode | undefined
  /** 内嵌形态：⋯ 下拉里的导入/导出工具。 */
  moreAccountTools?: ReactNode | undefined
  /** DSH 0.4 内嵌详情页：模式状态并入「当前使用」，账号动作收进下拉菜单。 */
  embedded?: boolean | undefined
  /** Whether this region may be edited (not while the provider is off). */
  canWrite: boolean
  /** Force the card to re-read its usage snapshot after a Host-side action. */
  onChanged?: (() => void | Promise<unknown>) | undefined
  /**
   * 「使用哪个账号」——**账号池关闭时**由用户手动选定服务账号。
   *
   * 这个控件原来在卡片头部（账号行区域），本轮搬到这里，理由有两条：
   *
   * 1. **池开着时它改了不生效**。那时谁服务由 `rankPool` 排序决定，而它仍然
   *    写着 `regions.<region>.accountId`——写了但没人读。控件长得像个权威开关，
   *    实际是个空操作，「看着能改、其实改不了」比没有控件更糟。
   * 2. 它离账号池那张表很远，「现在到底谁在服务」要跨半个卡片才能对上。
   *
   * 现在它是设置区里的一行，且**只在池关闭时渲染**——池关闭时插件不再自己选号，
   * 这时候它是唯一的入口。
   *
   * 由卡片持有写权限与区域，所以作为回调传进来（与 `accountTools` 同规）。
   */
  onSelectAccount?: ((accountId: string) => void) | undefined
}

export function AccountPool(props: AccountPoolProps): ReactNode {
  const { t, region, pool, settingsScope, siblingBusy, canWrite, onChanged, onBusyChange, accountTools, addAccountTool, moreAccountTools, embedded, onSelectAccount } = props
  /** 成员卡实际宽度决定是否切窄列布局。DSH 0.4 详情页把设置卡压到 ~580px，
   *  宽表 colgroup 定宽合计 606px 会把状态列挤成 0、签到文字竖排。用
   *  ResizeObserver 量真实容器（不是视口），按实测宽度切换 colgroup 列宽与窄列类。 */
  const membersRef = useRef<HTMLDivElement | null>(null)
  const [narrowTable, setNarrowTable] = useState(false)
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false)
  const toolsMenuRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!toolsMenuOpen) return
    const onDocClick = (event: MouseEvent) => {
      if (toolsMenuRef.current !== null && !toolsMenuRef.current.contains(event.target as Node)) {
        setToolsMenuOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setToolsMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [toolsMenuOpen])
  useLayoutEffect(() => {
    const el = membersRef.current
    if (el === null) return
    const measure = () => {
      const w = el.getBoundingClientRect().width
      setNarrowTable(w <= 720)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(measure)
    observer?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | undefined>(undefined)
  const [actionError, setActionError] = useState<string | undefined>(undefined)
  /** 正在跑的批量动作（'checkin' | 'test'），undefined = 空闲。两者互斥。 */
  const [batchAction, setBatchAction] = useState<'checkin' | 'test' | undefined>(undefined)
  /** 任一批量动作在跑。两个按钮共用同一把锁，避免签到与测试交错。 */
  const batchBusy = batchAction !== undefined
  /**
   * 正在跑「行内测试」的那一行账号 id；undefined = 空闲。
   *
   * 与 `batchAction` 分开记，是因为**这两件事对使用者的意义不同**：批量会改动
   * 整张表的排名，值得全屏挡一道；而行内测试只测一个账号、结果自有一行日志，
   * 抬遮罩等于让一次轻操作绑架整个界面——用户在其他区域点什么都点不动。
   *
   * 参考：dingminhua/dsh-connect-workbuddy（MIT，Copyright (c) 2026 LaoDing）
   *   — 该项目的 `rowBusyAccountId` / `rowBusyAction`：注释原话是测试「keeps no
   *     veil — it changes no row membership, and its result already has its own
   *     line in the log」。workbuddy 用一个 id + 一个动作名，因为它行内还有
   *     remove；这里删除已经由 `removingId` 单独表达，所以只需要一个 id。
   */
  const [rowTestingId, setRowTestingId] = useState<string | undefined>(undefined)
  /**
   * 行内测试在飞。**它不进遮罩**，但仍然是锁：表里的测试按钮彼此互斥，批量
   * 按钮也要禁用——批量与单行交错会让两拨探针同时打向宿主，谁的结果是谁就
   * 说不清了。
   */
  const rowTestBusy = rowTestingId !== undefined
  /** 正在删除的账号 id；undefined = 空闲。删除过程中锁住整张表。 */
  const [removingId, setRemovingId] = useState<string | undefined>(undefined)
  /**
   * 等待二次确认的「删除账号」目标 id。
   *
   * 删除是**硬删** vault 条目：那是这个账号在本插件里的唯一存储位置，删掉就
   * 找不回来（对比「勾选框」表达的移出池——那只改名单，凭据留着，随时能勾回来）。
   * 所以按第一下只把这一行换成确认条，第二个按钮才真的删。
   *
   * 用两步内联确认而不是 `window.confirm`：不阻塞、可被测试、禁用态下也能复位
   * （workbuddy 的删除是「暂时隐藏」、可 rescan 找回，所以它不需要确认；这里
   * 没有第二来源可按，必须有）。
   */
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | undefined>(undefined)
  const [confirmAnchor, setConfirmAnchor] = useState<{ top: number, right: number, name: string } | undefined>(undefined)
  const confirmPopRef = useRef<HTMLDivElement | null>(null)
  const [creditsAccountId, setCreditsAccountId] = useState<string | undefined>(undefined)
  const creditsAnchorRef = useRef<HTMLElement | null>(null)
  const creditsAccount = creditsAccountId === undefined
    ? undefined
    : pool?.accounts.find(account => account.accountId === creditsAccountId)
  useEffect(() => {
    if (creditsAccountId !== undefined
      && (creditsAccount === undefined || creditsAccount.credits === undefined
        || creditsAccount.dedicated === undefined || creditsAccount.dedicated.length === 0)) {
      setCreditsAccountId(undefined)
    }
  }, [creditsAccountId, creditsAccount])
  useEffect(() => {
    if (!embedded || confirmDeleteId === undefined) return
    const close = () => setConfirmDeleteId(undefined)
    const onDocClick = (event: MouseEvent) => {
      if (confirmPopRef.current !== null && !confirmPopRef.current.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [embedded, confirmDeleteId])
  // 活动记录来自宿主落盘文件：后台自动签到与手动批共用一份，跨重载/重启保留。
  const [log, setLog] = useState<readonly PoolLogEntry[]>([])
  const loadLog = useCallback(async (targetRegion: QoderWebRegion): Promise<void> => {
    try {
      const response = await fetch(withQoderRouteAction(QODER_POOL_PATH, targetRegion, 'activity'), { credentials: 'same-origin' })
      if (!response.ok) return
      const raw = await response.json().catch(() => ({})) as Record<string, unknown>
      if (Array.isArray(raw['entries'])) setLog(raw['entries'] as PoolLogEntry[])
    } catch { /* 活动记录是观测，读不到不打扰界面 */ }
  }, [])
  useEffect(() => {
    setLog([])
    void loadLog(region)
  }, [region, loadLog])
  // 测试模型/请求体积是低频设置，与活动记录一样默认折叠。
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [draftRegion, setDraftRegion] = useState<string | undefined>(undefined)
  const [draftPool, setDraftPool] = useState<PoolPreferences | null>(null)
  const mounted = useRef(true)
  /** 幽灵成员自愈的防重入标记（见 render 前的那个 effect）。 */
  const pruningRef = useRef(false)
  useEffect(() => {
    mounted.current = true
    setNowMs(Date.now())
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
      // 后台自动签到不经过手动批，靠这条心跳把宿主新落的签到记录带进界面。
      void loadLog(region)
    }, 20_000)
    return () => window.clearInterval(timer)
  }, [region, loadLog])

  // 签到 / 测试在飞期间每 2.5 秒重读一次快照。
  //
  // 两种整批动作都是串行的（测试是真实探针，一池六个号就是几分钟），宿主每处理
  // 完一个账号就把那一条写进快照（测试见 src/index.ts 的 `onRow`，签到见
  // `applyCheckinRow`），所以重读到的是**逐行翻新的进度**：一行接一行变成这次的
  // 结果。两种动作都不再抬遮罩，界面必须自己动起来，否则「不锁」只是把「转圈的
  // 等待」换成「不动的等待」——用户照样会说卡住。
  //
  // `onChanged` 走 ref：父组件每次重渲染都会换一个内联箭头（`() => refresh(...)`），
  // 放进依赖里会让 effect 每次渲染都拆了重建，轮询被一次次重置——重读的节奏跟着
  // 渲染节奏走，而不是跟着「每 2.5 秒」走。
  const onChangedRef = useRef(onChanged)
  useEffect(() => { onChangedRef.current = onChanged }, [onChanged])
  useEffect(() => {
    if (batchAction === undefined) return
    const timer = window.setInterval(() => { void onChangedRef.current?.() }, 2_500)
    return () => window.clearInterval(timer)
  }, [batchAction])

  // 上报本池保存的 in-flight 窗口（卸载时务必归零）。workbuddy 同款的
  // useEffect 上报模式。
  useEffect(() => {
    onBusyChange?.(saving)
    return () => { onBusyChange?.(false) }
  }, [onBusyChange, saving])

  const saved: PoolPreferences = {
    enabled: pool?.enabled ?? false,
    // 陈旧目标回退：保存的 id 已掉出目录时 `targetModelId` 为空而
    // `staleTargetModelId` 存着原值——select 必须显示那个原值（以一个禁用的
    // 「已失效」option 呈现），而不是退回「自动」让用户以为从没选过。
    targetModelId: pool?.targetModelId || pool?.staleTargetModelId || '',
    probeInputTokens: pool?.probeInputTokens ?? 0,
    memberAccountIds: pool?.memberAccountIds ?? [],
    orderAccountIds: pool?.orderAccountIds ?? [],
    // 缺席读作**关**：这个开关授权的是对用户账号的一次真实写入，所以「宿主答不上
    // 来」绝不能变成「开着」。
    autoCheckin: pool?.autoCheckin === true,
  }

  /**
   * 正在计费的那个账号，或 undefined（池里没有 `current` 行时）。
   *
   * 这个事实由宿主给出（取自该区域解析出的服务凭据），卡片只渲染、不推断。
   */
  const currentAccount = pool?.accounts.find(account => account.current === true)
  const active: PoolPreferences = draftPool !== null && draftRegion === region
    ? draftPool
    : saved
  /**
   * 「使用哪个账号」下拉框的当前值。
   *
   * 这个控件**只在池关闭时**渲染（见下面 `saved.enabled` 的判据），而那时
   * 选择即服务 —— `current` 就是用户保存的那个 id，没有第二个候选答案。
   * 所以这里照旧读 `current`：引入一个「保存的选择」字段只会多一份可能与
   * `current` 分叉的真值，而它可渲染的场景为零。池里无人可用时 `current`
   * 虽为空，但那时控件本来就不在（池开着）。
   */
  const currentAccountId = currentAccount?.accountId

  const listedIds = pool?.accounts.map(a => a.accountId) ?? []
  const listed = new Set(listedIds)
  /**
   * 账号列表的手动顺序（全部账号，不只成员）。
   *
   * 保存的顺序可能不全：新加的账号或旧版本按成员保存的顺序都不包含全部。
   * 未排过序的账号按池表原顺序接在尾部。非成员也进入这份显示顺序，因此池关闭
   * 或账号还没勾进池时同样可以排序；`rankPool` 只读取成员的相对位置。
   *
   * 名次仍只算成员：非成员不参与「先发谁」的排名。
   */
  const orderIds: string[] = (() => {
    const explicit = active.orderAccountIds.filter(id => listed.has(id))
    const rest = listedIds.filter(id => !explicit.includes(id))
    return [...explicit, ...rest]
  })()
  const memberOrderIds = orderIds.filter(id => active.memberAccountIds.includes(id))
  /** 用户排过序吗？没排过时名次不算数，界面必须这么说。 */
  const orderIsManual = active.orderAccountIds.some(id => listed.has(id))
  const effective = pool?.effectiveMemberAccountIds?.slice() ??
    effectiveMemberIds({
      savedEffective: pool?.effectiveMemberAccountIds ?? [],
      draftMembers: active.memberAccountIds,
      listedIds: listed,
      dirty,
    })
  const canEditPool = settingsScope !== undefined && canWrite && !siblingBusy
  /** 该区域是否提供每日签到（决定整列与批量按钮是否出现）。 */
  const checkinOn = pool?.checkinSupported === true

  /**
   * 幽灵成员自愈：名单里留有「凭据已被删除」的 id 时，静默把名单收敛为实际
   * 存在的成员并写回。
   *
   * 为什么不提示用户（用户实拍：「你应该直接就清理掉，而不是再给我这么一个
   * 提示」）：删掉 PAT 之后配置里的 `memberAccountIds` 不会自动收缩，残渣是
   * 插件的内部记账问题。原先的文案（「再保存一次即可移除它们」）把这件事推回
   * 给用户——他删完 PAT 还得回到池设置里再点一次保存，而他本来就不想要这些
   * 账号；更糟的是批量测试仍会遍历它们，白跑一轮。
   *
   * 只在不脏、不忙、可写时动手：正在编辑草稿时不能偷改（会覆盖用户的选择），
   * 只读权限下也不能写。ref 防重入——写回后 pool 以新快照回流，effect 再跑时
   * kept 已等于 savedIds，自然停下。
   */
  useEffect(() => {
    if (dirty || saving || settingsScope === undefined || !canEditPool) return
    const savedIds = pool?.memberAccountIds
    if (savedIds === undefined) return
    const kept = savedIds.filter(id => listed.has(id))
    if (kept.length === savedIds.length) return
    if (pruningRef.current) return
    pruningRef.current = true
    void writePoolPreferences(settingsScope, region, { ...saved, memberAccountIds: kept })
      .then(() => onChanged?.())
      .catch(() => { /* 自愈失败不弹错；下次快照回流再试 */ })
      .finally(() => { pruningRef.current = false })
  }, [dirty, saving, settingsScope, canEditPool, pool?.memberAccountIds, region, saved, listed, onChanged])
  // 现在就能服务的成员（workbuddy 的 usable）：有效成员 ∩ 未被排除。
  const usable = pool === undefined ? [] : usableMemberIds(pool.accounts, effective, active.memberAccountIds)
  // 目标模型来源一句话：「当前用的是谁、是不是你选的」先于「自动怎么工作」的
  // 静态说明出现（workbuddy 的 targetProvenance 同规）。
  const targetProvenance = pool === undefined ? null
    : pool.targetModelSource === 'preferred'
      ? t('row.poolTargetCurrentPreferred', { model: pool.targetModelId ?? '' })
      : pool.targetModelSource === 'free'
        ? t('row.poolTargetCurrentFree', { model: pool.targetModelId ?? '' })
        : pool.targetModelSource === 'stale'
          ? t('row.poolTargetStale', { model: pool.staleTargetModelId ?? '' })
          : pool.targetModelSource === 'none' ? t('row.poolTargetNone') : null

  const editDraft = useCallback((update: (prev: PoolPreferences) => PoolPreferences) => {
    setDraftPool(update(draftBaseFor<PoolPreferences>(draftPool, draftRegion, region, saved)))
    setDraftRegion(region)
    setDirty(true)
    setSaveError(undefined)
  }, [draftPool, draftRegion, region, saved])

  const toggleMember = (accountId: string, next: boolean) => {
    editDraft(prev => ({
      ...prev,
      memberAccountIds: next
        ? [...prev.memberAccountIds, accountId]
        : prev.memberAccountIds.filter(id => id !== accountId),
    }))
  }
  /**
   * 把某个账号在手动顺序里上移/下移一位。
   *
   * 基准是**当前显示的顺序**（`orderIds`），不是配置里那个可能不全的数组：
   * 用户看到的是哪一行在谁上面，拖动的结果就该跟着眼睛走。因此第一次拖动时
   * 会把当前可见顺序整个落下来——这也是「用户开始手动排序」的那个点，
   * 从此不再由积分策略自动决定。
   *
   * 全部账号都进入顺序；池关闭时也能先排好，开启账号池后立即按这份顺序工作。
   */
  const moveAccount = (accountId: string, delta: -1 | 1) => {
    const from = orderIds.indexOf(accountId)
    const to = from + delta
    if (from < 0 || to < 0 || to >= orderIds.length) return
    const next = orderIds.slice()
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved!)
    editDraft(prev => ({ ...prev, orderAccountIds: next }))
  }
  const selectAll = (on: boolean) => {
    editDraft(prev => ({ ...prev, memberAccountIds: on ? pool?.accounts.map(a => a.accountId) ?? [] : [] }))
  }
  // 三态必须看当前勾选（draft），不能看 effective——后者是宿主快照，点勾选框
  // 不会立刻变，用它会让表头复选框永远停在旧状态。
  const selectedCount = (pool?.accounts ?? []).filter(a => active.memberAccountIds.includes(a.accountId)).length
  const allSelected = (pool?.accounts.length ?? 0) > 0 && selectedCount === pool?.accounts.length
  const someSelected = selectedCount > 0 && !allSelected
  const headCheckRef = useRef<HTMLInputElement | null>(null)
  // indeterminate 不能写成 JSX 属性，挂载后同步一次。
  useEffect(() => {
    if (headCheckRef.current !== null) headCheckRef.current.indeterminate = someSelected
  }, [someSelected])

  const savePool = async (): Promise<void> => {
    if (settingsScope === undefined) return
    setSaving(true)
    setSaveError(undefined)
    try {
      await writePoolPreferences(settingsScope, region, active)
      setDraftPool(active)
      setDirty(false)
      try { await onChanged?.() } catch { /* reconciled on the next poll */ }
    } catch (error) {
      setSaveError(isFileContentionWriteError(error)
        ? `${t('row.poolSaveFailed', { message: String((error as Error)?.message ?? error) })}${t('row.saveContentionHint')}`
        : t('row.poolSaveFailed', { message: String((error as Error)?.message ?? error) }))
    } finally {
      if (mounted.current) setSaving(false)
    }
  }

  /**
   * 一键签到：对勾选的成员逐个领取当日 Credits。
   *
   * 与测试批次共用同一把锁（`batchAction`），两者不会交错。日志逐行写明每个
   * 账号的结果——`claimed`（领到，带数额）、`already`（今天已领）、`failed`
   * （失败原因）。「今天已领」是**正常**结果，不该显示成失败。
   */
  const runCheckinBatch = async (): Promise<void> => {
    setActionError(undefined)
    // 与测试同规：先开账本、当场写「开始」那一行，结果由进度轮询逐条补（签到
    // 也是串行的，一次一个账号、每两个之间还留了间隔；等整批回来才写，几行
    // 日志会共用同一秒的时间戳）。
    loggedBatchIds.current = new Set()
    appendLog({
      atMs: Date.now(),
      text: t('row.poolLogCheckinStart', { count: effective.length }),
      tone: 'info',
    })
    setBatchAction('checkin')
    try {
      const response = await fetch(withQoderRouteAction(QODER_POOL_PATH, region, 'checkin'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
      })
      let bodyUnreadable = false
      const raw = await response.json().catch(() => { bodyUnreadable = true; return {} }) as Record<string, unknown>
      if (!response.ok) {
        const reason = typeof raw['reason'] === 'string' ? raw['reason'] : undefined
        const error = typeof raw['error'] === 'string' ? raw['error'] : undefined
        throw new Error(poolFailureText(t, { status: response.status, reason, error, bodyUnreadable }))
      }
      if (raw['action'] === 'checkin' && Array.isArray(raw['rows'])) {
        const rows = (raw['rows'] as unknown[]).map(parseCheckinRow).filter(row => row !== undefined)
        // 逐行结果已由宿主写进落盘活动记录，这里只补一句「签到完成」。
        if (rows.length > 0) appendLog({ atMs: Date.now(), text: t('row.poolLogCheckinDone'), tone: 'info' })
      }
      try { await onChanged?.() } catch { /* reconciled on the next poll */ }
    } catch (error) {
      if (mounted.current) setActionError(String((error as Error)?.message ?? error))
    } finally {
      if (mounted.current) setBatchAction(undefined)
    }
  }

  const appendLog = useCallback((entry: PoolLogTextEntry) => {
    setLog(entries => [entry, ...entries].slice(0, LOG_LIMIT))
    void fetch(withQoderRouteAction(QODER_POOL_PATH, region, 'activity'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ op: 'append', entries: [entry] }),
    }).catch(() => {})
  }, [region])

  const clearLog = useCallback(() => {
    setLog([])
    void fetch(withQoderRouteAction(QODER_POOL_PATH, region, 'activity'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ op: 'clear' }),
    }).catch(() => {})
  }, [region])

  /**
   * 逐条落日志的账本：哪个账号的这一次结果已经写过了。
   *
   * 同一批结果有两条来路——在飞期间的进度轮询、以及最终的整批响应（后者带着
   * 完整结果，是权威答案）。两边都调 `*RowOnce`，由这里去重；每批开始时清空，
   * 因为同一个账号的两**批**结果该各留一行。
   */
  const loggedBatchIds = useRef<Set<string>>(new Set())

  const logTestRowOnce = useCallback((row: QoderWebPoolTestRow, atMs: number): void => {
    if (loggedBatchIds.current.has(row.accountId)) return
    loggedBatchIds.current.add(row.accountId)
    appendLog({
      atMs,
      // `probeLabelOf` 要的是「结论出在什么时刻」：读缓存里的旧测量与刚测出来
      // 的一次，同一句「可用」意思不同（后者才是这次的结果）。
      text: t('row.poolLogTestRow', { accountName: row.accountName, outcome: probeLabelOf(t, row.result, atMs) }),
      tone: row.result.outcome === 'ok' ? 'ok' : 'warn',
    })
  }, [appendLog, t])

  /**
   * 批量在飞期间逐秒读一次「哪几行已经处理完」，并把新行**逐条**写进活动日志。
   *
   * 为什么要有这条路：整批日志原是等响应回来一次性写的，六行于是共用落盘那一
   * 刻的时间戳（用户实拍：六条全是 05:44:54）。批量是分钟级的串行真实探针，
   * 日志在那几分钟里整段空着——用户分不清「还在跑」和「卡住了」，而这两者在
   * 界面上确实看不出区别。宿主每处理完一个账号就往进度槽位追加一行（带完成
   * 时刻），这里读出来照原样落行：时间是真的，行是一行一行出现的。
   *
   * 轮询只读宿主内存里的进度、不碰上游，所以每秒一次很便宜。（*重读 usage*
   * 那条路不一样：它每成员一次上游读数，所以它 2.5 秒一次、宿主侧还有 15 秒
   * 的复用窗口。）
   */
  useEffect(() => {
    const action = batchAction
    if (action === undefined) return
    let stopped = false
    if (action === 'checkin') {
      // 签到行由宿主在 applyCheckinRow 里逐条落进活动记录（手动与后台自动同路），
      // 这里只读那一份文件，不再从在飞进度槽另建一套日志。
      void loadLog(region)
      const timer = window.setInterval(() => { if (!stopped) void loadLog(region) }, 1_000)
      return () => { stopped = true; window.clearInterval(timer) }
    }
    const pull = async (): Promise<void> => {
      try {
        const response = await fetch(withQoderRegionAndAction(QODER_POOL_PATH, region, 'progress'), { credentials: 'same-origin' })
        if (!response.ok) return
        const raw = await response.json().catch(() => ({})) as Record<string, unknown>
        const batch = raw['batch']
        if (stopped || typeof batch !== 'object' || batch === null) return
        const entry = batch as Record<string, unknown>
        // 动作对不上就不认：上一批的残行、或另一个标签页在跑的别的动作，都不该
        // 混进这一批的日志。
        if (entry['action'] !== action || !Array.isArray(entry['done'])) return
        for (const value of entry['done'] as unknown[]) {
          if (typeof value !== 'object' || value === null) continue
          const done = value as Record<string, unknown>
          const atMs = typeof done['atMs'] === 'number' ? done['atMs'] : Date.now()
          const row = parseTestRow(done['row'])
          if (row !== undefined) logTestRowOnce(row, atMs)
        }
      } catch { /* 轮询失败不打扰用户：下一拍再试，整批响应仍是最终答案 */ }
    }
    void pull()
    const timer = window.setInterval(() => { void pull() }, 1_000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [batchAction, region, loadLog, logTestRowOnce])

  /**
   * 测试一个账号，或整批。
   *
   * 行级按钮**必须**传 `accountId`：此前它调的是整批，于是点一行「测试」会把
   * 池里每个成员都真跑一遍（每个都是一次真实探针、约 25k 输入 token），而且
   * 动的不一定是用户点的那一行。整批仍由工具栏按钮与「测试全部」使用。
   *
   * 两条路径的「在飞表达」相同（学 workbuddy 的 `runRowTest` 与 `runAction`
   * 之分）：**都不抬全屏遮罩**，只锁测试类按钮，在飞期间界面照常可用。
   * 行内只让那一行的按钮自变「测试中…」；整批在顶部挂一句「正在逐个账号执行…」，
   * 并且每 2.5 秒重读一次快照，让每一行的结果逐个落位——批量是几分钟级的串行
   * 真实探针，一次轻操作（乃至一次长操作）都不该把使用者锁在整个界面外面；
   * 用户把它当成「卡住」过，而那时遮罩挡着、表也不动，确实与卡死无异。
   * 两条路径仍是同一把锁：测试类按钮互斥，批量与单行交错会让两拨探针同时
   * 打向宿主，谁的结果是谁就说不清了。
   * 「正在逐个账号执行…」那句提示**只在批量时挂**（workbuddy 同规：它的 hint
   * 挂在批量态 `busy` 上）——只测一行时「逐个」是句假话，行内的轻提示就是那
   * 颗按钮自己的「测试中…」。
   */
  const runTestBatch = async (onlyAccountId?: string): Promise<void> => {
    const inline = onlyAccountId !== undefined
    // 连点保护：已有任何测试（行内或批量）在飞就不再叠第二拨探针。
    if (batchBusy || rowTestBusy) return
    setActionError(undefined)
    if (inline) setRowTestingId(onlyAccountId)
    else {
      // 整批：先开账本，再**当场**写「开始」这一行。
      //
      // 「开始」不能等响应回来才写——那时结果可能已经逐条落过，开始句会排在
      // 它们下面（日志是新的在上），读起来像「测完了才开始」。当场写，时间也
      // 是用户按下按钮的时间。
      loggedBatchIds.current = new Set()
      appendLog({
        atMs: Date.now(),
        // 计数用卡片手里的成员数：宿主会跳过「凭据已不在」的幽灵成员，所以它
        // 可能比实际被测的少几个——幽灵由上面那条自愈 effect 静默收敛，正常
        // 情况下两者相等。宁可报一个可能略保守的数，也不能等结果才知道几行。
        text: t('row.poolLogTestStart', { count: effective.length, model: pool?.targetModelId || t('row.modelUnknown') }),
        tone: 'info',
      })
      setBatchAction('test')
    }
    try {
      const url = inline
        ? withQoderRouteAccount(QODER_POOL_PATH, region, 'test', onlyAccountId)
        : withQoderRouteAction(QODER_POOL_PATH, region, 'test')
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
      })
      let bodyUnreadable = false
      const raw = await response.json().catch(() => { bodyUnreadable = true; return {} }) as Record<string, unknown>
      if (!response.ok) {
        const reason = typeof raw['reason'] === 'string' ? raw['reason'] : undefined
        const error = typeof raw['error'] === 'string' ? raw['error'] : undefined
        throw new Error(poolFailureText(t, { status: response.status, reason, error, bodyUnreadable }))
      }
      if (raw['action'] === 'test' && Array.isArray(raw['rows'])) {
        const rows = (raw['rows'] as unknown[]).map(parseTestRow).filter(row => row !== undefined)
        if (inline) {
          // 行内**不打批量话术**：「开始测试 N 个账号 × model」「测试完成，已重新
          // 计算候选账号」在只测一行时是噪声，第二句还在暗示一件没发生的事（整池
          // 重排）。一行只留一行结果，没返回结果就说没返回（workbuddy 同规）。
          if (rows.length === 0) {
            const target = pool?.accounts.find(account => account.accountId === onlyAccountId)
            appendLog({
              atMs: Date.now(),
              text: t('row.poolLogTestRowMalformed', { accountName: target?.accountName || target?.accountId || onlyAccountId || '' }),
              tone: 'warn',
            })
          } else {
            for (const row of rows) {
              appendLog({
                atMs: Date.now(),
                text: t('row.poolLogTestRow', { accountName: row.accountName, outcome: probeLabelOf(t, row.result, Date.now()) }),
                tone: row.result.outcome === 'ok' ? 'ok' : 'warn',
              })
            }
          }
        } else {
          // 「开始」那一行已经在按下按钮时写过了（见上面的注释）：这里只补结果，
          // 而且只补**轮询还没报过**的那些行——整批响应是权威答案，但重复的
          // 「Alpha ✓ 可用」写两遍会让日志看起来像跑了两轮。
          //
          // 空 `rows` 的措辞（issue #33）：它**不等于**「没有免费模型」。整批为空的
          // 真实原因有两种，过去被压成同一句「本区域没有免费模型」，用户于是去翻
          // 模型目录 —— 而实际最常见的是「勾选的账号都没有可用的 PAT」（幽灵 id
          // 在宿主侧被跳过，那一步不产出行）。有成员却一行都没有时如实说这一句；
          // 目标解不出来这种情形宿主已经回 409 走掉了（不进这个分支）。
          if (rows.length === 0) {
            appendLog({
              atMs: Date.now(),
              text: effective.length === 0
                ? t('row.poolLogBatchFailed', { message: t('row.poolTargetNone') })
                : t('row.poolLogTestNoneRan'),
              tone: 'warn',
            })
          } else {
            for (const row of rows) logTestRowOnce(row, Date.now())
          }
          appendLog({ atMs: Date.now(), text: t('row.poolLogTestDone'), tone: 'info' })
        }
      }
      try { await onChanged?.() } catch { /* reconciled on the next poll */ }
    } catch (error) {
      if (!mounted.current) return
      const message = String((error as Error)?.message ?? error)
      setActionError(message)
      // 失败也要在日志里留一行。批量时遮罩会消失、横幅会被下一次动作清掉，行内
      // 时连遮罩都没有，而探针烧掉的额度不会——活动日志是事后唯一能查「那次为
      // 什么没结果」的地方（workbuddy 同规：它的 runRowTest 在 catch 里既
      // setActionError 又 appendLog）。行内不套用 'Batch failed — nothing ran'
      // 那句：请求确实发起了、且只发起一条，说「批量没执行」是假话。
      if (inline) {
        const target = pool?.accounts.find(account => account.accountId === onlyAccountId)
        appendLog({
          atMs: Date.now(),
          // 沿用 `{accountName}：{outcome}` 这句式：outcome 这里就是失败原因，
          // 中英各自的分隔符由 locales 负责，不在代码里手工拼冒号。
          text: t('row.poolLogTestRow', {
            accountName: target?.accountName || target?.accountId || onlyAccountId || '',
            outcome: message,
          }),
          tone: 'error',
        })
      } else {
        appendLog({ atMs: Date.now(), text: t('row.poolLogBatchFailed', { message }), tone: 'error' })
      }
    } finally {
      if (!mounted.current) return
      if (inline) setRowTestingId(undefined)
      else setBatchAction(undefined)
    }
  }

  /**
   * 彻底删除一个账号（凭据 + 池成员 + 区域选择）。
   *
   * 这一支以前叫 `runRowRemove`，做的却只是「从池名单里剔掉」——也就是移出池。
   * 用户点它期望账号消失，PAT 却留在 vault 里，下一次「全选」又勾回来，看起来
   * 就是「删不掉」（用户实拍：「删除唯一的号，但是号并没有删除干净」）。
   * 现在两件事彻底分开：移出池 = 取消勾选并保存；删除 = 这里，且要二次确认。
   */
  const runDeleteAccount = async (accountId: string): Promise<void> => {
    setActionError(undefined)
    setRemovingId(accountId)
    setConfirmDeleteId(undefined)
    try {
      const url = `${withQoderRegionAndAction(QODER_POOL_PATH, region, 'remove')}&${QODER_POOL_ACCOUNT_PARAM}=${encodeURIComponent(accountId)}`
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
      })
      let bodyUnreadable = false
      const raw = await response.json().catch(() => { bodyUnreadable = true; return {} }) as Record<string, unknown>
      if (!response.ok) {
        const reason = typeof raw['reason'] === 'string' ? raw['reason'] : undefined
        const error = typeof raw['error'] === 'string' ? raw['error'] : undefined
        throw new Error(poolFailureText(t, { status: response.status, reason, error, bodyUnreadable }))
      }
      const accountName = pool?.accounts.find(a => a.accountId === accountId)?.accountName ?? t('row.accountUnnamed')
      appendLog({ atMs: Date.now(), text: t('row.poolRowRemoved', { accountName }), tone: 'ok' })
      // 硬删会连带把池名单与区域选择里的残骸收掉。草稿里若还留着这个 id，保存
      // 会把它写回去、复活成一个勾不上的幽灵——这里跟着一起摘掉。
      if (draftPool !== null && draftRegion === region) {
        setDraftPool({ ...draftPool, memberAccountIds: draftPool.memberAccountIds.filter(id => id !== accountId) })
        if (draftPool.memberAccountIds.includes(accountId)) setDirty(true)
      }
      try { await onChanged?.() } catch { /* reconciled on the next poll */ }
    } catch (error) {
      if (mounted.current) setActionError(String((error as Error)?.message ?? error))
    } finally {
      if (mounted.current) { setRemovingId(undefined); setConfirmDeleteId(undefined) }
    }
  }

  const targetMisses = pool?.targetModelSource === 'none' || pool?.targetModelSource === 'stale'

  /**
   * 自动签到今天的进度，或什么都不渲染。
   *
   * 读的是**保存着的**开关（`saved`），不是草稿：这一段描述的是运行器在做什么，
   * 而一个草稿状态下「打开」的开关还没启动任何东西 —— 给它显示进度等于宣称一个
   * 任务正在跑。
   *
   * 三态三句话：全做完了、做到一半、以及「还欠着重试」。最后一句是用户唯一能
   * 知道「它还在试」而不是「它悄悄卡住了」的地方。
   */
  const autoCheckinStatus = (() => {
    if (!saved.autoCheckin) return null
    // 「今日」按 UTC+8 日历日算：10:00 开窗前，今天还没有任何签到发生，
    // 不把昨天 10:00 那一窗的进度写成「今日已签 N / M」。
    if (nowMs < todayCheckinOpenMs(nowMs)) return null
    const today = pool?.autoCheckinToday
    if (today === undefined) return null
    const headline = today.pending === 0 && today.done === today.total
      ? t('row.poolAutoCheckinDone', { total: String(today.total) })
      : t('row.poolAutoCheckinToday', { done: String(today.done), total: String(today.total) })
      return (
        <span
          className="dsm-qoder-pool-auto-checkin-status"
          // 整段进度单行截断，全文进悬停（不另起一行）：空间紧时也能读到
          // 「今日已签 / 待重试 / 上次结果」的完整内容。
          title={[
            headline,
            today.pending === 0 ? '' : t('row.poolAutoCheckinPending', { count: String(today.pending) }),
            today.lastError === undefined
              ? undefined
              : t(today.lastError.includes(CHECKIN_NO_ACTIVITY_MESSAGE)
                ? 'row.poolAutoCheckinLastResult'
                : 'row.poolAutoCheckinFailed', { message: today.lastError }),
          ].filter(part => part !== '' && part !== undefined).join(' · ')}
        >
          <span className="dsm-qoder-pool-auto-checkin-line">{headline}</span>
        {today.pending === 0
          ? null
          : <span className="dsm-qoder-pool-auto-checkin-pending">{t('row.poolAutoCheckinPending', { count: String(today.pending) })}</span>}
        {today.lastError === undefined
          ? null
          : <span className="dsm-qoder-pool-auto-checkin-error" title={today.lastError}>
              {t(today.lastError.includes(CHECKIN_NO_ACTIVITY_MESSAGE)
                ? 'row.poolAutoCheckinLastResult'
                : 'row.poolAutoCheckinFailed', { message: today.lastError })}
            </span>}
      </span>
    )
  })()

  /** 把一条签到失败原文翻译成单元格的「无活动 / 签到失败」。 */
  const checkinFailureOf = (message: string | undefined) => {
    if (message === undefined) return undefined
    const noActivity = message.includes(CHECKIN_NO_ACTIVITY_MESSAGE)
    return {
      key: noActivity ? 'row.poolCheckinNoActivity' as const : 'row.poolCheckinFailed' as const,
      className: noActivity ? 'dsm-qoder-pool-checkin-no-activity' : 'dsm-qoder-pool-excluded',
      message,
    }
  }
  /** 没读到逐账号快照时，退到区域级上次结果（仅用于「未知」行，不套到别的行上）。 */
  const checkinUnknown = checkinFailureOf(pool?.autoCheckinToday?.lastError)

  /**
   * 运行中的模式（`saved.enabled`），**不是**草稿（`active.enabled`）。
   *
   * 开关显示的是「你正要改成什么」，旁边那枚脏标记说的是「还没保存」；所以
   * 模式芯片必须回答另一个问题——「池子此刻在做什么」。读草稿会让页面写着
   * 「自动挑号」，而保存着的池其实还关着、下面的手动选号仍在生效，正是这一节
   * 反复防的「显示 A、实际记 B」。
   */
  const poolRunning = saved.enabled
  // 同名计数只依赖账号列表，整块算一次即可（每次 map 里重算就是 O(n²)）。
  const accountCounts = nameCountsOf(pool?.accounts ?? [])
  /**
   * 「谁在服务」这一槽：池关着时是选号下拉，池开着时是「当前使用」芯片。
   *
   * 两者是同一个问题的两半，所以共用一个位置。此前下拉在设置区里独占一行，
   * 于是同一个账号名在一屏上出现三次（标题芯片、那一行、成员表），读起来像
   * 机器拼的而不是设计出来的。
   *
   * workbuddy 同构（94c339f）。qoder 的差异保留：下拉里有「自动」这个真实
   * 第三态（设置 → 环境变量 → 保险库三级回退），不能照抄 workbuddy 那个没有
   * 自动项的下拉。
   */
  // 「使用哪个账号」已去掉：改为直接点表格里的账号名选中（见下方 row click）。
  const manualPicker = null

  /**
   * 「在用」与「在池里」是正交的两件事。
   *
   * 同一行同时写「当前使用」和「未入池」会让人问「都在用了为什么不在池里」——
   * 不是 bug，但解释必须存在，且只在这个状态需要它时出现。放在模式条下面
   * 一行，不占成员表的地方。
   */
  const servingOutside = poolRunning
    && currentAccount !== undefined
    && !effective.includes(currentAccount.accountId)

  /**
   * 今日 10:00 开窗前，本区域「几点后可签」——取自上游活动行的 `endAt`（向上取整
   * 到分钟），不写死 10:00、也不再每 20 秒跳动倒计时。
   *
   * 区域级而不是账号级：活动窗对整个区域是同一批（所有成员领的是同一份每日
   * 额度），所以取第一条给了未来时刻的成员行即可；上游没给就不显示，绝不编时间。
   */
  const nextCheckinOpen = useMemo(() => {
    if (!checkinOn) return undefined
    const row = pool?.accounts.find(row => row.checkinRefreshAtMs !== undefined && row.checkinRefreshAtMs > nowMs)
    return nextCheckinTime(row?.checkinRefreshAtMs, nowMs)
  }, [checkinOn, pool?.accounts, nowMs])
  const todayCheckinOpen = todayCheckinOpenMs(nowMs)

  return (
    <section className="dsm-qoder-pool">
      {/* 遮罩只剩两件事：保存与删除。
          签到与测试（整批、单行）都已改成轻提示——它们都不改动行的归属，又都
          可能跑上几秒到几分钟，抬遮罩只是在拿界面当抵押。删除不同：它不可逆，
          且用户此刻只有一屏可看，值得挡住；保存是配置写入的收尾，同样留遮罩。 */}
      <BusyOverlay
        visible={saving || removingId !== undefined}
        message={t('row.poolSaving')}
      />

      <div className="dsm-qoder-pool-head">
        <h3 className="dsm-qoder-pool-title">{t('row.poolTitle')}</h3>
        {/* 积分开关**不在这里**：它已搬进设置区顶部那两行（形状照
            dsh-connect-trae 的「在输入框工具栏显示积分读数」）。标题行只剩
            标题与右端的状态芯片——一个是名字，一个是状态，各归各位。 */}
        {/* 「谁在服务」只有一处答案：池关着是选号下拉（名字由控件自己带着，
            再挂一枚芯片就是同一件事写两遍），池开着是「当前使用」芯片。
            workbuddy 同构（94c339f）。
            池里一个能用的都没有时，宿主把 `current` 全部置为 false 并给
            `servingUnavailable`——这时芯片改说「没有账号在服务」，而不是让
            它凭空消失：位置空了会让人以为卡片坏了。 */}
        {manualPicker !== null
          ? manualPicker
          : embedded
            ? null
            : currentAccount === undefined
            ? pool?.servingUnavailable === true
              ? (
                <span
                  className="dsm-qoder-pool-current-badge dsm-qoder-pool-current-badge-off"
                  title={t('row.poolCurrentHintUnavailable')}
                >
                  {t('row.poolCurrentHeaderUnavailable')}
                </span>
              )
              : null
            : (
              <span
                className="dsm-qoder-pool-current-badge"
                title={pool?.servingSource === 'failover'
                  ? t('row.poolCurrentHintFailover')
                  : t('row.poolCurrentHintSelected')}
              >
                {t(pool?.servingSource === 'failover' ? 'row.poolCurrentHeaderFailover' : 'row.poolCurrentHeader', { account: currentAccount.accountName || currentAccount.accountId })}
              </span>
            )}
        {/* 内嵌形态：标题栏右侧「+ 添加 PAT」常驻，导入/导出收进 ⋯ 下拉。 */}
        {embedded && accountTools !== undefined
          ? (
            <div className="dsm-qoder-pool-head-actions">
              {addAccountTool}
              <div className="dsm-qoder-pool-tools-menu" ref={toolsMenuRef}>
                <button
                  type="button"
                  className="dsm-qoder-pool-tools-trigger"
                  aria-label={t('row.poolAccountActions')}
                  title={t('row.poolAccountActions')}
                  aria-expanded={toolsMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => { setToolsMenuOpen(value => !value) }}
                >
                  ⋯
                </button>
                {toolsMenuOpen
                  ? <div className="dsm-qoder-pool-tools-pop" role="menu">{moreAccountTools ?? accountTools}</div>
                  : null}
              </div>
            </div>
          )
          : null}
      </div>

      {/* 池开着，正在计费的那个号却不在成员名单里：不加解释就是一屏自相矛盾
          （「当前使用」+「未入池」）。只在这个状态出现，一句话说清后果。 */}
      {servingOutside
        ? (
          <p className="dsm-qoder-pool-note dsm-qoder-pool-serving-note">
            {t('row.poolServingOutside', { account: currentAccount?.accountName || currentAccount?.accountId || '' })}
          </p>
        )
        : null}
      {/* 开着却没有可用成员时直说：失败会被直接报出来而不是被重试。
          但**一个账号都没有**时不能说这句 —— 那段文案在讲「成员要么限流、要么
          积分耗尽……」，而这里根本还没有成员，读起来像账号出了问题而不是还没添加。
          那种情况由下面的空状态负责。 */}
      {pool?.enabled === true && usable.length === 0 && (pool?.accounts.length ?? 0) > 0
        ? h('p', { className: 'dsm-qoder-pool-warn', role: 'status' },
            `${t('row.poolNoCandidate')} ${t('row.poolNoCandidateHint')}`)
        : null}
      {/* 空状态：这一区一个账号都没有。账号池是**添加 PAT / 导入账号**的唯一入口，
          所以这里必须把话说清楚，而不是留一张没有行的表格让人猜去哪加。 */}
      {(pool?.accounts.length ?? 0) === 0
        ? h('p', { className: 'dsm-qoder-pool-empty', role: 'status' }, t('row.poolEmptyHint'))
        : null}

      {/* 成员选择就在这张表里完成：复选框即成员资格（workbuddy 的单表同构）。
          表头是第一行，签到/测试与全选/全不选那一行移到账号行下方——用户实拍
          「按钮应该在账号下面，让表头作为第一行」，这样标题那一格不再先于数据。 */}
        <div ref={membersRef} className="dsm-qoder-pool-members">
        {/* 签到列只在区域真的支持签到时出现——空列会暗示「这个状态存在，只是
            未知」（workbuddy 同规）。

            一个账号都没有时**整张表不渲染**：表头唯一的作用是给下面那些行命名，
            没有行可命名时它是一条悬空的标签，读起来像表格加载失败。空状态那句
            （卡片上方）已经把「去哪加账号」说清楚了，这里再留一条没内容的表头
            只是同一个空白被展示两次。 */}
        {(pool?.accounts.length ?? 0) === 0
          ? null
          : <table className={`dsm-qoder-pool-table${checkinOn ? ' dsm-qoder-pool-table-checkin' : ''}${narrowTable ? ' dsm-qoder-pool-table-narrow' : ''}`}>
          {/* 列宽只在这里声明一次：勾选/账号/积分/签到/操作固定，状态列吃掉剩余。
               账号列内容只有勾选框+名字+名次，240px 足够；此前两列平分剩余让它
               撑到 400px+，大片空白（用户实拍「账号列需要这么宽吗」）。 */}
          {/* 内嵌详情页不指定固定列宽：真表格按表头与单元格内容的自然宽度自动
              分配，随分辨率/侧栏宽度连续缩放；其它形态保留已验收的定点列宽。 */}
          {embedded ? null : (
              <colgroup>
                <col style={{ width: narrowTable ? 22 : 24 }} />
                <col style={{ width: narrowTable ? 120 : 180 }} />
                <col style={{ width: narrowTable ? 52 : 72 }} />
                <col />
                {checkinOn ? <col style={{ width: narrowTable ? 132 : 140 }} /> : null}
                <col style={{ width: narrowTable ? 152 : 190 }} />
              </colgroup>
            )}
          <thead><tr className="dsm-qoder-pool-row dsm-qoder-pool-row-head">
            {/* 勾选列的表头复选框：全勾=勾上、部分勾=半选、没勾=空。点一下
                全选、再点全不选，替代原来下面那行的两个按钮。 */}
              <th className="dsm-qoder-pool-head-check">
              <input
                ref={headCheckRef}
                type="checkbox"
                checked={allSelected}
                disabled={!canEditPool || (pool?.accounts.length ?? 0) === 0}
                aria-label={t('row.poolSelectAll')}
                title={t('row.poolSelectAll')}
                onChange={(e) => selectAll(e.target.checked)}
              />
              </th>
              <th>{t('row.poolColumnAccount')}</th>
              <th>{t('row.poolColumnCredits')}</th>
              <th>{t('row.poolColumnProbe')}</th>
              {checkinOn ? <th>{t('row.poolColumnCheckin')}</th> : null}
              <th>{t('row.poolColumnActions')}</th>
          </tr></thead>
          <tbody>
          {/* 行序 = 当前生效的优先级（`orderIds`），不是宿主下发的原顺序。
              这是排序能「即时」的前提：点 ↑/↓ 之后必须**当场**换行，而不是
              等保存、等宿主重算快照。未排过序时 `orderIds` 由成员勾选顺序
              推出，行序与宿主给的顺序一致。 */}
          {sortAccountsByOrder(pool?.accounts ?? [], orderIds, pool?.enabled === true).map(account => {
            const name = account.accountName === '' ? t('row.accountUnnamed') : account.accountName
            const excluded = exclusionText(t, account.excludedBy, account.probe?.retryAtMs, nowMs, account.probe?.retrySource)
            const inPool = active.memberAccountIds.includes(account.accountId)
            const rowFailure = checkinFailureOf(account.checkinMessage)
            return (
              <tr
                key={account.accountId}
                className={`dsm-qoder-pool-row${account.current ? ' dsm-qoder-pool-row-current' : ''}`}
              >
                <td className="dsm-qoder-pool-check-cell">
                  <label className="dsm-qoder-pool-check">
                    <input
                      type="checkbox"
                      checked={inPool}
                      disabled={!canEditPool}
                      aria-label={t('row.poolSelectAria', { accountName: name })}
                      onChange={(e) => toggleMember(account.accountId, e.target.checked)}
                    />
                  </label>
                </td>
                <td className="dsm-qoder-pool-account">
                  <div className="dsm-qoder-pool-cell-flex">
                  {/* 点账号名那一格就把这个号设为「当前在用」：请求第一发永远
                      打给选中的号，这是最直接的切换入口。复选框仍管成员资格，
                      ↑↓ 管失败后的候补顺序，互不干扰。 */}
                  <button
                    type="button"
                    className="dsm-qoder-pool-account-name"
                    disabled={!canEditPool || onSelectAccount === undefined}
                    title={account.current ? t('row.poolCurrentHintSelected') : t('row.poolSelectAsCurrentHint', { accountName: name })}
                    aria-label={t('row.poolSelectAsCurrentHint', { accountName: name })}
                    onClick={() => { onSelectAccount?.(account.accountId) }}
                  >
                    {/* 第一行只有名字与身份：名次、当前使用、上下移都在**名字右侧的
                        同一行**。此前它们各自占一行（名次一行、箭头一行、徽章一行、
                        测试于一行），第一列因此堆到 5 行 —— 而行里其余四列
                        （积分 / 状态 / 签到 / 操作）都是单行，整行高度被这一列
                        撑到 90px 以上，横向还留出大片空白。 */}
                    <span className="dsm-qoder-pool-account-line">
                      <b>{name}</b>
                      {embedded && account.current
                        ? <span className="dsm-qoder-pool-current-tag">
                            {t(pool?.servingSource === 'failover' ? 'row.poolCurrentBadgeFailover' : 'row.poolCurrentBadge')}
                          </span>
                        : null}
                      {/* 优先级名次。用户拖过就以「第 N 位」呈现真实生效顺序；
                          没拖过则明说「自动排序」，绝不伪造一个名次——否则用户
                          会以为顺序已由自己掌控，而其实每次选中都在变。
                          名次只对成员有意义（非成员不参与排名）。 */}
                      {!inPool ? null : (
                        <span
                          className={orderIsManual ? 'dsm-qoder-pool-rank' : 'dsm-qoder-pool-rank-auto'}
                          title={t(
                            !orderIsManual ? 'row.poolRankAutoHint'
                              // 被排除的号仍有编好的名次，但这一轮轮不到它 —— 说出来，
                              // 否则「第 1 位」配着「✗ 用量已达上限」又是一处自相矛盾。
                              : account.excludedBy === undefined ? 'row.poolRankHint' : 'row.poolRankExcludedHint',
                          )}
                        >
                          {!orderIsManual
                            ? t('row.poolRankAuto')
                            // 出池的号显示「第 N 位 · 暂不参与」，而不是把一个用不了的
                            // 号报成当前优先。
                            : account.excludedBy === undefined
                              ? t('row.poolRank', { rank: String(memberOrderIds.indexOf(account.accountId) + 1) })
                              : t('row.poolRankExcluded', { rank: String(memberOrderIds.indexOf(account.accountId) + 1) })}
                        </span>
                      )}
                      {/* 成员资格只给**不在池里**的行写一句话（workbuddy 同构）：
                          勾选框已勾上、行底色也已标出的行，再写一次「已在池中」
                          是同一件事说第三遍。 */}
                      {inPool
                        ? null
                        : <span className="dsm-qoder-pool-not-member">{t('row.poolNotMember')}</span>}
                    </span>
                    {/* 第二行只回答一个问题：**这个号为什么现在不能用**。
                        没有话说时这一行不渲染（不占高度）。

                        「测试于 HH:MM」这一句已删：状态格悬停就能看到「几分钟前手动测试」，
                        同一件事在一行里出现两遍，换来的是每个账号多一行 17px。 */}
                    {excluded === undefined
                      ? null
                      : <span className="dsm-qoder-pool-excluded">{excluded}</span>}
                  </button>
                  </div>
                </td>
                <td className="dsm-qoder-pool-credits">
                  <div className="dsm-qoder-pool-cell-flex">
                  {/* **一行只留数字**。到期那两句（「最早一批签到积分约…到期」/
                      「套餐…到期」）曾经并排在这里，占掉整整一个视觉行 —— 用户
                      实拍三行布局时的第二行就是它们，明确要求「第二行的信息不要了」。
                      按同一次决定，它们**彻底不渲染**，也不进 title 悬停提示：
                      界面上不再提供到期时刻。 */}
                  {account.credits === undefined
                    ? <span className="dsm-qoder-pool-unknown">{'—'}</span>
                    : account.dedicated !== undefined && account.dedicated.length > 0
                      ? (
                        <button
                          type="button"
                          className="dsm-qoder-pool-credits-btn"
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            creditsAnchorRef.current = event.currentTarget
                            setCreditsAccountId(account.accountId)
                          }}
                        >
                          {String(account.credits)}
                        </button>
                      )
                      : <b>{String(account.credits)}</b>}
                  </div>
                </td>
                <td
                  className="dsm-qoder-pool-probe"
                  title={account.probe === undefined
                    ? ''
                    : [
                        t('row.poolProbeTooltip', {
                          age: probeAgeText(t, account.probe.atMs, nowMs),
                          source: probeSourceText(t, account.probe.source) ?? t('row.poolProbeSourceUnknown'),
                        }),
                        account.probe.message === undefined
                          ? undefined
                          : t('row.poolProbeReason', { message: account.probe.message }),
                      ].filter(part => part !== undefined && part !== '').join('\n')}
                >
                  {/* 状态点 + 结论（如绿色圆点 + 可用），与错误/禁用状态同一套色语义；
                       多久以前与怎么测的移到 title 悬停。 */}
                  <span className={`dsm-qoder-pool-probe-main${account.probe === undefined ? '' : ` dsm-qoder-pool-probe-${probeResultView(account.probe, t, nowMs).tone}`}`}>
                    {account.probe === undefined ? null : <span className="dsm-qoder-pool-status-dot" aria-hidden="true" />}
                    {[
                      probeLabelOf(t, account.probe, nowMs).replace(/^✓\s*/u, ''),
                      // 作用域仍要说：测的是别的模型时，「可用」不能读成对当前模型可用。
                      account.probe === undefined || account.probe.modelId === undefined
                        || account.probe.modelId === '' || account.probe.modelId === saved.targetModelId
                        ? undefined
                        : t('row.poolProbeOtherModel', { model: account.probe.modelId }),
                    ]
                      .filter(part => part !== undefined && part !== '')
                      .join(' · ')}
                  </span>
                </td>

                {/* 签到单元格（仅在有签到列时渲染）。**一格只说一句话**：
                    · 逐账号失败原因（如「无活动」）优先，悬停带上游原文
                    · 没读到 → 「—」，退到区域级上次结果
                    · 今日窗已开且本窗已领 → 「今日已签」
                    · 今日窗未开 → 「HH:mm 后可签」（上游 `endAt` 取整，不跳动倒计时）
                    · 今日窗已开且本窗未领 → 「可签到」
                    上游没给开窗时刻时退回「已签到 / 未签到」，绝不编一个本地时间。 */}
                {checkinOn
                  ? <td className="dsm-qoder-pool-checkin">
                      {account.checkedInToday === undefined
                        ? (() => {
                            const unknown = rowFailure ?? checkinUnknown
                            return <span className={unknown?.className ?? 'dsm-qoder-pool-unknown'} title={unknown?.message ?? t('row.poolNeverTested')}>
                              {t(unknown?.key ?? 'row.poolCheckinUnknown')}
                            </span>
                          })()
                        : account.checkedInToday !== true && rowFailure !== undefined
                          ? <span className={rowFailure.className} title={rowFailure.message}>{t(rowFailure.key)}</span>
                        : account.checkedInToday && nowMs >= todayCheckinOpen
                          ? <span className="dsm-qoder-pool-checked">{t('row.poolCheckedInToday')}</span>
                          : nowMs < todayCheckinOpen && nextCheckinOpen !== undefined
                            ? <span className="dsm-qoder-pool-checkin-next" title={t('row.poolCheckinNextHint')}>
                                {t('row.poolCheckinNext', { time: nextCheckinOpen })}
                              </span>
                            : account.checkedInToday
                              ? <span className="dsm-qoder-pool-checked">{t('row.poolCheckedIn')}</span>
                              : nowMs >= todayCheckinOpen
                                ? <span className="dsm-qoder-pool-checkin-due">{t('row.poolCheckinAvailable')}</span>
                                : t('row.poolNotCheckedIn')}
                    </td>
                  : null}
                <td className="dsm-qoder-pool-row-actions">
                  <div className="dsm-qoder-pool-cell-flex">
                  {/* 整表排序与展开都收在最后一格的操作组里：账号格只留身份
                      信息，操作格 = 排序 ↑↓ → 展开 → 测试 → 删除。 */}
                  {canEditPool ? (
                    <span className="dsm-qoder-pool-move" role="group" aria-label={t('row.poolMoveAria', { accountName: name })}>
                      <button
                        type="button"
                        className="dsm-qoder-pool-move-btn"
                        title={t('row.poolMoveUp')}
                        aria-label={t('row.poolMoveUp')}
                        disabled={orderIds.indexOf(account.accountId) <= 0}
                        onClick={() => { moveAccount(account.accountId, -1) }}
                      >↑</button>
                      <button
                        type="button"
                        className="dsm-qoder-pool-move-btn"
                        title={t('row.poolMoveDown')}
                        aria-label={t('row.poolMoveDown')}
                        disabled={orderIds.indexOf(account.accountId) >= orderIds.length - 1}
                        onClick={() => { moveAccount(account.accountId, 1) }}
                      >↓</button>
                    </span>
                  ) : null}
                  {/* 行内测试：在飞时**只**改这一行的按钮文字并锁住同类按钮，
                      不抬遮罩（workbuddy 同规：测试「keeps no veil」）。按钮自变
                      「测试中…」+ 禁用，就是这一行的轻提示——与删除按钮在飞的
                      「正在删除账号…」是同一套语言。测试类按钮全表互斥（任一行
                      在飞则其他行禁用），其余控件（勾选、下拉、保存、删除入口）
                      不受影响。 */}
                  <button
                    type="button"
                    className="dsm-btn dsm-btn-outline dsm-qoder-pool-small-btn dsm-qoder-pool-row-test"
                    title={rowTestingId === account.accountId ? t('row.poolTesting') : t('row.poolRowTest')}
                    aria-label={rowTestingId === account.accountId ? t('row.poolTesting') : t('row.poolRowTest')}
                    disabled={!canEditPool || batchBusy || rowTestBusy || targetMisses}
                    onClick={() => { void runTestBatch(account.accountId) }}
                  >
                    {rowTestingId === account.accountId ? t('row.poolTesting') : t('row.poolRowTest')}
                  </button>
                  {/* 移出池**不用按钮**：这一行的勾选框已经表达「是不是成员」，再给
                      一个只改同一件事的按钮，两处迟早会不一致（这正是此前「移除了
                      账号却还在」的由来）。取消勾选 + 保存 = 移出池，凭据留着。
                      这一列是**彻底删除**——另一个动作、另一种后果，所以要有
                      二次确认。 */}
                  {account.source !== 'vault'
                    ? null
                    : !embedded && confirmDeleteId === account.accountId
                      ? (
                        <span className="dsm-qoder-pool-confirm" role="group" aria-label={t('row.poolDeleteConfirmAria', { accountName: name })}>
                          <span className="dsm-qoder-pool-confirm-text">{t('row.poolDeleteConfirm', { accountName: name })}</span>
                          <button
                            type="button"
                            className="dsm-btn dsm-btn-danger dsm-qoder-pool-small-btn"
                            disabled={removingId !== undefined}
                            onClick={() => { void runDeleteAccount(account.accountId) }}
                          >
                            {t('row.poolDeleteConfirmYes')}
                          </button>
                          <button
                            type="button"
                            className="dsm-btn dsm-btn-outline dsm-qoder-pool-small-btn"
                            disabled={removingId !== undefined}
                            onClick={() => setConfirmDeleteId(undefined)}
                          >
                            {t('row.poolDeleteCancel')}
                          </button>
                        </span>
                      )
                      : (
                        <button
                          type="button"
                          className="dsm-btn dsm-btn-outline dsm-qoder-pool-small-btn dsm-qoder-pool-delete-btn"
                          title={t('row.poolRowDeleteHint')}
                          aria-label={t('row.poolRowDeleteAria', { accountName: name })}
                          disabled={!canEditPool || removingId !== undefined}
                          onClick={(event) => {
                            if (embedded) {
                              const rect = event.currentTarget.getBoundingClientRect()
                              setConfirmAnchor({ top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right), name })
                            }
                            setConfirmDeleteId(account.accountId)
                          }}
                        >
                          {removingId === account.accountId ? t('row.poolRowDeleting') : t('row.poolRowDelete')}
                        </button>
                      )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody></table>}
          <div className="dsm-qoder-pool-members-head">
            {/* 两个旧行合并成一行：标题「本池包含的账号」删掉（用户实拍占地方），
                左侧是签到/测试，右侧是已选 N / M 与全选/全不选。两组按钮都只
                作用于这张表里的勾选，紧贴被它们计数的复选框，不再隔一行。 */}
            <div className="dsm-qoder-pool-actions">
              <div className="dsm-qoder-pool-actions-group">
            {/* 签到是这一行里唯一会**带来收益**的动作，所以用 primary 并且在最左
                （workbuddy 同规：签到按钮在前、测试在后）。区域不支持签到时整个
                按钮不渲染——空按钮会暗示「这里能签到，只是现在不行」。 */}
            {pool?.checkinSupported !== true
              ? null
              : <button
                  type="button"
                  className="dsm-btn dsm-btn-primary"
                  disabled={!canEditPool || effective.length === 0 || batchBusy || rowTestBusy}
                  onClick={() => { void runCheckinBatch() }}
                >
                  {batchAction === 'checkin' ? t('row.poolCheckingIn') : t('row.poolCheckinAll')}
                </button>}
            <button
              type="button"
              className="dsm-btn dsm-btn-outline"
              disabled={!canEditPool || effective.length === 0 || batchBusy || rowTestBusy || targetMisses}
              title={pool?.targetModelSource === 'none'
                ? t('row.poolTargetNone')
                : pool?.targetModelSource === 'stale' ? t('row.poolTargetStale', { model: pool.staleTargetModelId ?? '' }) : undefined}
              onClick={() => { void runTestBatch() }}
            >
              {batchAction === 'test' ? t('row.poolTesting') : t('row.poolTestAll')}
            </button>
            {/* 批量测试期间说明「正在逐个处理」并逐行落位进度：宿主每测完一个
                账号就把那条测量写进快照，卡片在飞期间每 2.5 秒重读一次（见上方
                那个 effect），所以这句话是真的——并不是「一次性等到最后」。
                行内测试**不挂这句**：它只测一个账号，「正在逐个账号执行」在只跑
                一行时是一句假话；行内自己的「测试中…」按钮就是那句轻提示。 */}
            {batchAction === undefined
              ? null
              : <span className="dsm-qoder-pool-hint">{t('row.poolBusyHint')}</span>}
            {/* 两颗按钮为什么都不能点，就写在它们旁边。这句话原来是一块琥珀色
                横幅挂在成员表下方——离它解释的按钮整整一屏，而且让页面上唯一
                有颜色的东西成了一句话脚注，而不是一个错误。 */}
            {batchAction === undefined && effective.length === 0
              ? <span className="dsm-qoder-pool-hint">{t('row.poolNoneSelectedHint')}</span>
              : null}
              </div>
            </div>
            <div className="dsm-qoder-pool-members-actions">
              <span className="dsm-qoder-pool-hint">
                {t('row.poolSelectedCount', { count: effective.length, total: pool?.accounts.length ?? 0 })}
              </span>
            </div>
          </div>
      </div>

      {/* 自动运行：把「启用账号池 / 自动换号」与「每天自动签到」移到批量按钮下方，
          表格与批量操作先出现（用户实拍「整体排版别扭」）。两枚开关仍沿用
          `dsm-qoder-pool-settings dsm-qoder-pool-modebar` 以便现有样式/测试定位，
          说明文字收进各行的悬停提示，不再常驻占高。 */}
      <div className="dsm-qoder-pool-autorun">
        <h3 className="dsm-qoder-pool-title">{t('row.poolAutoRunTitle')}</h3>
        <div className="dsm-qoder-pool-settings dsm-qoder-pool-modebar">
          <div className="dsm-qoder-pool-modebar-row" title={t('row.poolEnabledHint')}>
            <label className="sw">
              <input
                type="checkbox"
                checked={active.enabled}
                disabled={!canEditPool}
                onChange={(e) => editDraft(prev => ({ ...prev, enabled: e.target.checked }))}
              />
              <span className="sw-track" />
            </label>
            <b className="dsm-qoder-pool-modebar-label">{t('row.poolEnabled')}</b>
            {/* 运行中的模式，不是草稿：开关显示待提交的编辑、脏标记说它待提交，
                这枚芯片才有空回答「此刻池子在做什么」。 */}
            <span className={`dsm-qoder-pool-modebar-state${poolRunning ? ' dsm-qoder-pool-modebar-state-on' : ''}`}>
              {t(poolRunning ? 'row.poolModeAuto' : 'row.poolModeManual')}
            </span>
            {dirty ? <span className="dsm-qoder-pool-dirty">{t('row.poolDirty')}</span> : null}
          </div>
          {/* 区域不支持签到时整行不渲染（与签到列、签到按钮同一条判据）。 */}
          {checkinOn
            ? (
              <div className="dsm-qoder-pool-modebar-row dsm-qoder-pool-auto-checkin" title={t('row.poolAutoCheckinHint')}>
                <label className="sw">
                  <input
                    type="checkbox"
                    checked={active.autoCheckin}
                    disabled={!canEditPool}
                    onChange={(e) => editDraft(prev => ({ ...prev, autoCheckin: e.target.checked }))}
                  />
                  <span className="sw-track" />
                </label>
                <b className="dsm-qoder-pool-modebar-label">{t('row.poolAutoCheckin')}</b>
                {/* 进度读的是保存着的开关，不是草稿：草稿说开但还没保存时，
                    运行器并未启动，不能显示进度。 */}
                {autoCheckinStatus}
              </div>
            )
            : null}
        </div>
      </div>

      {/* 空池的琥珀横幅**已删**：同一个事实就写在两颗被禁用的按钮旁边，
          那才是用户撞上它的地方。300px 之下再来一份更响的副本，只会让页面
          看起来在两处坏掉。（workbuddy 同构，94c339f。） */}
      {/* 幽灵成员没有提示行：上面那个 effect 静默收敛名单（用户实拍：
          「你应该直接就清理掉，而不是再给我这么一个提示」）。 */}
      {dirty && !sameIds(active.memberAccountIds, saved.memberAccountIds)
        ? h('p', { className: 'dsm-qoder-pool-dirty' }, t('row.poolUnsavedMembers'))
        : null}

      {pool?.targetModelSource === 'none'
        ? h('p', { className: 'dsm-qoder-pool-warn', role: 'status' },
            `${t('row.poolTargetNone')} ${t('row.poolTargetNoneHint')}`)
        : null}
      {pool?.targetModelSource === 'stale' ? (
        <div className="dsm-qoder-pool-conflict">
          <span className="dsm-qoder-pool-conflict-main">
            <b>{t('row.poolTargetStale', { model: pool.staleTargetModelId ?? '' })}</b>
            <span>{t('row.poolTargetStaleHint')}</span>
          </span>
          <button
            type="button"
            className="dsm-btn dsm-btn-outline"
            disabled={!canEditPool}
            onClick={() => { editDraft(current => ({ ...current, targetModelId: '' })) }}
          >
            {t('row.poolTargetStaleClear')}
          </button>
        </div>
      ) : null}

      {actionError === undefined ? null
        : h('p', { className: 'dsm-qoder-pool-error', role: 'alert' }, actionError)}

      {/* Preferences（外壳与保存行由 RenderSettings 自己渲染，与 workbuddy 同构） */}
      <RenderSettings
        t={t}
        active={active}
        dirty={dirty}
        saving={saving}
        canEditPool={canEditPool}
        saveError={saveError}
        catalog={pool?.catalog}
        targetProvenance={targetProvenance}
        accountTools={embedded ? undefined : accountTools}
        advancedOpen={advancedOpen}
        onToggleAdvanced={() => { setAdvancedOpen(value => !value) }}
        onEdit={editDraft}
        onSave={() => { void savePool() }}
        onDiscard={() => { setDraftPool(saved); setDraftRegion(region); setDirty(false); setSaveError(undefined) }}
      />

      {/* 这里**不再**重复「国内版与国际版互相独立」那句话（用户实拍：「都重复
          了」）：tab 栏下方已经有一行 `row.tabHint` 说明每个 tab 是独立供应商、
          一侧的改动不影响另一侧，而这一行只是把它换了个说法再说一遍。 */}

      {/* Activity log */}
      <div className={`dsm-qoder-pool-log${logOpen ? ' dsm-qoder-pool-log-open' : ''}`}>
        <div className="dsm-qoder-pool-log-head">
          <button
            type="button"
            className="dsm-qoder-pool-log-toggle"
            aria-expanded={logOpen}
            aria-label={`${t(logOpen ? 'row.collapse' : 'row.expand')}: ${t('row.poolLogTitle')}`}
            onClick={() => { setLogOpen(value => !value) }}
          >
            <span>{t('row.poolLogTitle')}</span>
            {log.length === 0 ? null : (
              <span className="dsm-qoder-pool-log-count">{t('row.poolLogCount', { count: String(log.length) })}</span>
            )}
            <span className="dsm-qoder-chevron" aria-hidden="true" />
          </button>
          <button type="button" className="dsm-btn dsm-btn-outline dsm-qoder-pool-log-clear" onClick={() => { clearLog() }}>{t('row.poolLogClear')}</button>
        </div>
        <div className="dsm-qoder-pool-log-body" hidden={!logOpen}>
          {log.length === 0
            ? <div className="dsm-qoder-pool-log-empty">{t('row.poolLogEmpty')}</div>
            : [...log].map((entry, index) => (
              <div key={`${entry.atMs}-${index}`} className="dsm-qoder-pool-log-row">
                <span className="dsm-qoder-pool-log-time">{formatClock(entry.atMs)}</span>
                <span className={`dsm-qoder-pool-log-text dsm-qoder-pool-log-${logToneOf(entry)}`}>{logTextOf(t, entry)}</span>
              </div>
            ))}
        </div>
      </div>
      {/* 内嵌形态：删除确认浮层锚在按钮下方，行内「删除」按钮不替换、不变宽 */}
      {embedded && confirmDeleteId !== undefined && confirmAnchor !== undefined
        ? createPortal(
          <div
            ref={confirmPopRef}
            className="dsm-qoder-delete-confirm"
            role="dialog"
            aria-label={t('row.poolDeleteConfirmAria', { accountName: confirmAnchor.name })}
            style={{ top: confirmAnchor.top, right: confirmAnchor.right }}
          >
            <p className="dsm-qoder-delete-confirm-text">
              {t('row.poolDeleteConfirm', { accountName: confirmAnchor.name })}
            </p>
            <div className="dsm-qoder-delete-confirm-actions">
              <button
                type="button"
                className="dsm-btn dsm-btn-outline dsm-qoder-delete-confirm-cancel"
                disabled={removingId !== undefined}
                onClick={() => setConfirmDeleteId(undefined)}
              >
                {t('row.poolDeleteCancel')}
              </button>
              <button
                type="button"
                className="dsm-btn dsm-btn-danger"
                disabled={removingId !== undefined}
                onClick={() => {
                  setConfirmDeleteId(undefined)
                  void runDeleteAccount(confirmDeleteId)
                }}
              >
                {t('row.poolDeleteConfirmYes')}
              </button>
            </div>
          </div>,
          document.body,
        )
        : null}
      {creditsAccount !== undefined && creditsAccount.credits !== undefined
        && creditsAccount.dedicated !== undefined && creditsAccount.dedicated.length > 0
        ? <CreditsPopover
            t={t}
            accountName={creditsAccount.accountName === '' ? t('row.accountUnnamed') : creditsAccount.accountName}
            credits={creditsAccount.credits}
            packages={creditsAccount.dedicated}
            anchorRef={creditsAnchorRef}
            onClose={() => setCreditsAccountId(undefined)}
          />
        : null}
    </section>
  )
}

function RenderSettings(props: {
  t: Translate
  active: PoolPreferences
  /** 有未保存改动才让「保存/放弃」可点——它们本身就是提交这一支的收尾。 */
  dirty: boolean
  saving: boolean
  canEditPool: boolean
  saveError?: string | undefined
  /**
   * The region's pickable models, as objects rather than ids: the option label
   * carries the display name and the credit multiplier, so a manual choice is
   * both recognisable and priced before it is made.
   */
  catalog?: readonly QoderWebPoolModel[] | undefined
  /** 目标模型的来源一句话（「当前：xx（你指定）」），null 表示无话可说。 */
  targetProvenance: string | null
  /**
   * 账号工具（添加 PAT / 导出导入）：虚线框在「更多设置」标题**之上**——
   * 它们立即生效，而标题之下的行都要保存。判据与文案同 workbuddy 94c339f。
   */
  accountTools?: ReactNode | undefined
  advancedOpen: boolean
  onToggleAdvanced: () => void
  onEdit: (update: (prev: PoolPreferences) => PoolPreferences) => void
  onSave: () => void
  onDiscard: () => void
}): ReactNode {
  const { t, active, dirty, saving, canEditPool, saveError, catalog, targetProvenance, accountTools, advancedOpen, onToggleAdvanced, onEdit, onSave, onDiscard } = props
  return (
    <div className="dsm-qoder-pool-settings-wrap">
      {/* 账号工具在「更多设置」标题**之上**（workbuddy 同构，94c339f）：它们
          点一下立刻生效，而标题之下的一切都是要按保存的草稿（标题下面那句
          说明正写着）。立即生效的控件不能住在承诺「点保存才生效」的区块里——
          先读说明的人会等一个根本不需要的按钮，先动手的人则会惊讶表格自己变了。
          虚线边框与「这里没有保存按钮」的对比就是真话：上面是动作，下面是偏好。 */}
      {accountTools === undefined ? null : <div className="dsm-qoder-pool-tools">{accountTools}</div>}
      {/* 「更多设置」这个标题与它下面那句偏好说明**已删除**（1.20.0，用户实拍）。
          两条理由：
            1. 下面每一行自己就写着是做什么的（「测试用模型（全池统一）」「测试
               请求体积」都是行内标题）——再加一个总标题等于给同一件事命名两次；
            2. 那句说明解释的是「点保存才生效」，而保存行就长在下面那一条里，
               读的人到那里自然会看见。
          立即生效的账号工具仍在上面（虚线框），那条对比现在靠**位置**表达：
          框里是动作，框外是偏好。 */}
      <button
        type="button"
        className="dsm-qoder-pool-advanced-toggle"
        aria-expanded={advancedOpen}
        aria-label={`${t(advancedOpen ? 'row.collapse' : 'row.expand')}: ${t('row.poolAdvancedTitle')}`}
        onClick={onToggleAdvanced}
      >
        <span className="dsm-qoder-pool-advanced-copy">
          <b>{t('row.poolAdvancedTitle')}</b>
          <span>{t('row.poolAdvancedSummary')}</span>
        </span>
        <span className="dsm-qoder-chevron" aria-hidden="true" />
      </button>
      <div className={`dsm-qoder-pool-settings${advancedOpen ? ' dsm-qoder-pool-settings-open' : ''}`}>
      {/* 「使用哪个账号」**不在这里**：它搬进了标题行，与「当前使用」芯片共用
          一个槽位（见本文件顶部的 `manualPicker`）。同一屏上第三次复述同一个
          账号名，正是让页面读起来像机器拼的那处重复。
          「启用账号池」**也不在这里**：它是整页的模式选择器，现在站在标题正下方
          （模式条）。这里剩下的是手动**测试**需要的两个设置，所以池关着时它们
          仍然够得着。 */}
      {/* 「使用哪个账号」已经搬进标题行（`manualPicker`），判据不变：只在池
          **确实**关闭时出现，用 `saved.enabled` 而不是草稿。 */}
      <div className="dsm-qoder-pool-set">
        <div className="dsm-qoder-pool-set-copy">
          <b>{t('row.poolTargetLabel')}</b>
          {/* 来源先行：先回答「当前是谁、是不是我选的」，再解释自动怎么工作
              （workbuddy 同规）。 */}
          <span>{targetProvenance === null ? null : `${targetProvenance} `}{t('row.poolTargetHint')}</span>
        </div>
        <div className="dsm-qoder-pool-set-ctl">
          <select className="dsm-qoder-pool-select" value={active.targetModelId} disabled={!canEditPool} onChange={(e) => onEdit(prev => ({ ...prev, targetModelId: e.target.value }))}>
            <option value="">{t('row.poolTargetAutoOption')}</option>
            {/* 已保存但已不在目录里的 id 需要它**自己**的一个 option：否则这个受控
                select 找不到匹配项，浏览器会退回显示第一项（「自动」），而存的值仍是
                旧 id——显示与取值就此分叉，下一次保存又把旧 id 写回去。设为 disabled
                使其不可能被重新选中，同时让用户看见到底存的是什么。 */}
            {active.targetModelId !== '' && !(catalog ?? []).some(m => m.id === active.targetModelId)
              ? <option value={active.targetModelId} disabled>{t('row.poolTargetStaleOption', { model: active.targetModelId })}</option>
              : null}
            {/* 显示名 + 倍率，与 workbuddy 同构（`名字 (x0.79)`）：选项文本此前
                直接渲染模型 id（`qmodel_latest`），既不是用户认得的名字，也让
                「这次测试花不花积分」无从判断——而那正是选目标的全部意义。
                issue #41：活动期用活动实际价（如限时免费 x0.00），与 Qoder 官方
                菜单一致；creditMultiplier 仍是基准价，只用于「免费即 0」判据。 */}
            {(catalog ?? []).map(model => (
              <option key={model.id} value={model.id}>
                {model.creditMultiplier === undefined
                  ? model.name
                  : `${model.name} (x${displayMultiplierOf(
                      { priceFactor: model.creditMultiplier, promotion: model.promotion },
                      new Date(),
                    ).toFixed(2)})`}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="dsm-qoder-pool-set">
        <div className="dsm-qoder-pool-set-copy">
          <b>{t('row.poolProbeSizeLabel')}</b>
          <span>{t('row.poolProbeSizeHint')}</span>
        </div>
        <div className="dsm-qoder-pool-set-ctl">
          <select className="dsm-qoder-pool-select" value={String(active.probeInputTokens)} disabled={!canEditPool} onChange={(e) => onEdit(prev => ({ ...prev, probeInputTokens: Number(e.target.value) }))}>
            <option value="0">{t('row.poolProbeSizeDefault')}</option>
            {PROBE_INPUT_TOKEN_CHOICES.map(tokens => (
              <option key={String(tokens)} value={String(tokens)}>{t('row.poolProbeSizeOption', { tokens: String(Math.round(tokens / 1000)) })}</option>
            ))}
          </select>
        </div>
      </div>
      </div>
      {/* 保存行是那张带边框的设置卡片的**兄弟**，不在它里面（workbuddy 同构）：
          放进卡片就落进 `overflow:hidden` 的圆角边框内，左端的仓库链接会紧贴
          边框，而上方的「启用账号池」内缩 14px——同一条左对齐线断成两截（用户
          实拍：「还是不对」）。它自带的 border-top 也正是这一行与卡片之间的分隔。 */}
      <div className="dsm-qoder-pool-save-bar" data-dirty={dirty ? 'true' : 'false'}>
        {/* 仓库链接在保存行左端（workbuddy 同构）：与模型保存行同一个位置，
            不给它单独一行。 */}
        <a
          className="dsm-qoder-usage-cheer"
          href={QODER_GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('row.cheer')}
          <span className="dsm-qoder-usage-cheer-star" aria-hidden="true">★</span>
        </a>
        <div className="dsm-qoder-pool-save-buttons">
          {saveError === undefined ? null : <span className="dsm-qoder-pool-pending">{saveError}</span>}
          {/* 「放弃修改」恒在（未改动时禁用），与模型保存行一致——条件渲染会让
              这一行在改动/还原之间左右跳动。 */}
          <button type="button" className="dsm-btn dsm-btn-outline" disabled={!canEditPool || saving || !dirty} onClick={onDiscard}>{t('row.poolDiscard')}</button>
          <button type="button" className="dsm-btn dsm-btn-primary" disabled={!canEditPool || saving || !dirty} onClick={onSave}>
            {saving ? t('row.poolSaving') : t('row.poolSaved')}
          </button>
        </div>
      </div>
    </div>
  )
}

function parseTestRow(value: unknown): QoderWebPoolTestRow | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const row = value as Record<string, unknown>
  const accountId = typeof row['accountId'] === 'string' ? row['accountId'] : undefined
  const accountName = typeof row['accountName'] === 'string' ? row['accountName'] : undefined
  const result = row['result']
  if (accountId === undefined || accountName === undefined || typeof result !== 'object' || result === null) return undefined
  return { accountId, accountName, result: result as QoderWebProbeResult }
}

function parseCheckinRow(value: unknown): QoderWebPoolCheckinRow | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const row = value as Record<string, unknown>
  const accountId = typeof row['accountId'] === 'string' ? row['accountId'] : undefined
  const accountName = typeof row['accountName'] === 'string' ? row['accountName'] : undefined
  const status = row['status']
  if (accountId === undefined || accountName === undefined) return undefined
  if (status !== 'claimed' && status !== 'already' && status !== 'failed') return undefined
  return {
    accountId,
    accountName,
    status,
    ...(typeof row['credit'] === 'number' ? { credit: row['credit'] } : {}),
    ...(typeof row['validityDays'] === 'number' ? { validityDays: row['validityDays'] } : {}),
    ...(typeof row['message'] === 'string' ? { message: row['message'] } : {}),
  }
}

/** 文本行或宿主结构化签到事实的语气。 */
function logToneOf(entry: PoolLogEntry): PoolLogTextEntry['tone'] {
  if (!isCheckinEntry(entry)) return entry.tone
  return entry.status === 'failed' ? 'warn' : 'ok'
}

/** 一行签到日志的文案（三态各说各的，`already` 不能写成失败）。 */
function logTextOf(t: Translate, entry: PoolLogEntry): string {
  if (!isCheckinEntry(entry)) return entry.text
  if (entry.status === 'claimed') {
    return entry.credit === undefined
      ? t('row.poolLogCheckinClaimed', { accountName: entry.accountName })
      : t('row.poolLogCheckinClaimedAmount', { accountName: entry.accountName, credit: String(entry.credit) })
  }
  if (entry.status === 'already') {
    return t('row.poolLogCheckinAlready', { accountName: entry.accountName })
  }
  // 失败原因理论上总有（上游错误消息）；万一没有就退回「未知」这个通用词，
  // 而不是让整行显示成 `{message}`。
  return t('row.poolLogCheckinFailed', {
    accountName: entry.accountName,
    message: entry.message ?? t('row.poolCheckinUnknown'),
  })
}

function isCheckinEntry(entry: PoolLogEntry): entry is QoderActivityCheckinEntry {
  return 'kind' in entry && entry.kind === 'checkin'
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(b)
  return a.every(id => set.has(id))
}

/**
 * 按优先级重排账号行。
 *
 * **可用性压过用户顺序**，与宿主 `rankPool` 的第 1 层用的是同一条规则
 * （`excludedBy === undefined`）。这条不能只在宿主生效而表格不管：
 * 用户实拍（2026-10-18）——`account-a` 用量已达上限却被排在第 1 位，
 * 而第 2 位的 `account-b` 写着「✓ 可用」。请求实际发给的是
 * 第 2 位，表格却宣称第 1 位优先。**名次表撒谎比没有名次表更糟**。
 *
 * 用户仍能决定「能用的号之间谁先」，出池的号只是沉到末尾 —— 它们在池里
 * 也仍然显示名次，只是不参与优先。
 *
 * 名单外的账号（非成员、或还没排过序的）保持宿主给的相对顺序接在末尾：
 * 稳定排序保证同样的输入永远得到同样的行序，否则表格会在每次快照回流时
 * 无声地抖动 —— 那种「自己会跳」的表比排错更让人不敢用。
 */
function sortAccountsByOrder(
  accounts: readonly QoderWebPoolAccount[],
  orderIds: readonly string[],
  usableFirst: boolean,
): readonly QoderWebPoolAccount[] {
  if (orderIds.length === 0) return accounts
  const rank = new Map<string, number>()
  for (const [index, id] of orderIds.entries()) if (!rank.has(id)) rank.set(id, index)
  const fallback = orderIds.length
  return accounts
    .map((account, index) => ({
      account,
      index,
      // 被排除的一律排到可用账号之后（同组内仍按用户顺序）。
      usable: account.excludedBy === undefined,
      rank: rank.get(account.accountId) ?? fallback,
    }))
    .sort((left, right) => {
      // 池开启时行序要与宿主发号一致：可用性优先，出池的沉到末尾。
      // 池关闭时没有「先发谁」，显示纯手动顺序，用户把任一账号上移都看得见结果。
      if (usableFirst && left.usable !== right.usable) return left.usable ? -1 : 1
      return left.rank - right.rank || left.index - right.index
    })
    .map(entry => entry.account)
}

/** 统计同名字号出现次数（`accountName` 为空串也算一组，显示名会是「未命名」）。 */
function nameCountsOf(accounts: readonly QoderWebPoolAccount[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const account of accounts) {
    counts.set(account.accountName, (counts.get(account.accountName) ?? 0) + 1)
  }
  return counts
}

/**
 * 「使用哪个账号」下拉里一个账号显示成什么。
 *
 * 同名账号必须还能分辨：同一个邮箱重新签发 PAT 会得到**两条**记录（id 由 PAT
 * 推导，是不同的），两条显示名一模一样。只显示名字的话，「我当前在用哪一条」
 * 这个问题的答案是「看不出」——用户实拍的就是这种两条同名、一条已过期的情况。
 * 重名时补 id 尾号（id 形如 `pat-0123456789abcdef`，末 4 位足够区分）。
 *
 * 这里**不**再加「使用中」后缀：下拉的选中值本身就是当前在服务的账号，头部还
 * 有一枚 `row.poolCurrentHeader` 标签，同一个事实说三遍反而是噪音。
 */
function poolAccountLabel(
  t: Translate,
  account: QoderWebPoolAccount,
  counts: ReadonlyMap<string, number>,
): string {
  const base = account.accountName === '' ? t('row.accountUnnamed') : account.accountName
  return (counts.get(account.accountName) ?? 0) > 1
    ? `${base} · ${account.accountId.slice(-4)}`
    : base
}
