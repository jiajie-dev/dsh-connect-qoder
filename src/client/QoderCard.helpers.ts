/**
 * QoderCard 的纯 helper 与数据类型（不依赖 React 组件状态）。
 *
 * 从 QoderCard.tsx 拆出：这些函数只吃参数、不闭包组件 state，留在 2000 行的
 * 组件文件尾部只会让「保存契约」与「渲染逻辑」互相淹没。
 *
 * @module dsh-connect-qoder/client/QoderCard.helpers
 */

import { toPersistedCatalogEntry } from '../status-paths.ts'
import type {
  QoderCreditPosition,
  QoderPersistedModel,
  QoderWebModel,
  QoderWebQuotaExhaustion,
  QoderWebRegion,
  QoderWebUsage,
} from '../status-paths.ts'
import type { QoderAccountScope } from './account-selection.ts'
import type { QoderSettingsKey, Translate } from './locales.ts'
import { modalityKeyOf, nativeModalityOf } from '../native-modality.ts'

export type QoderPanel = 'accounts' | 'models' | 'diag' | 'capabilities'

/**
 * 每个分栏的标签文案键。
 *
 * 查表而不是嵌套三元：三元在加第四项时必然退化成「其它情况都是诊断」——那一版的
 * 第四栏会顶着「诊断」两个字。表的类型是 `Record<QoderPanel, ...>`，所以以后再加
 * 一栏、忘了配文案，编译就会红。
 */
export const PANEL_TAB_LABELS: Record<QoderPanel, QoderSettingsKey> = {
  accounts: 'row.panelAccounts',
  models: 'row.panelModels',
  diag: 'row.panelDiag',
  capabilities: 'row.panelCapabilities',
}

/** One region's unsaved model edits; switching tabs never drops these. */
export interface QoderDraft {
  enabledModelKeys: Set<string>
  offModelKeys: Set<string>
  supportsImages: Set<string>
  contextBudgets: Record<string, number>
  /**
   * 逐模型保存的思考强度（模型 key → 档位名）。这是一项**设置**：选好之后
   * 每个请求都会带上它，与 Qoder 客户端的 `reasoning-effort-changed` 同形态。
   * 缺席表示用模型自己声明的默认档。
   */
  thinkingEfforts: Record<string, string>
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value)
}

/**
 * 区域圆点先服从「是否启用」再谈凭据状态：未启用的区域即使 Host 仍读到
 * signed-in 凭据，也不能画绿点（用户实拍：国际版关着、圆点却和国内版一样绿，
 * 与「未启用，模型不再提供」自相矛盾）。停用时与 signed-out 同档灰。
 */
export function dotStyle(status: QoderWebUsage['status'], enabled: boolean): Record<string, string> {
  const color = !enabled
    // 未启用是中性浅灰（主文字色），不再用 dimmed 灰：选中 pill 是抬升后的
    // 冷灰底，dimmed 圆点在其中几乎看不见（用户实拍「对比度太低」）。
    ? 'var(--dsw-alias-label-primary, #e6e6e6)'
    : status === 'signed-in'
    ? 'var(--dsw-alias-state-success-primary, #22a06b)'
    : status === 'error'
      ? 'var(--dsw-alias-state-error-primary, #d92d20)'
      : 'var(--dsw-alias-label-dimmed, #9aa0a6)'
  return { background: color }
}

/**
 * 某个模型图片开关的说明文字。
 *
 * 复选框只对**核对表确认 multimodal** 的模型默认勾选，所以另外两种结果必须
 * 说清「为什么没勾」——否则一个确认纯文本的模型和一个未核实的模型，在已经
 * 勾选的兄弟旁边看起来是一样地「坏了」。三种状态各给一句不同的 tooltip。
 *
 * 查表要同时看 `key`（短 id）与 `name`（厂商名）：表的主键是短 id，但别名键
 * 是厂商名，两处都可能命中。只传 `key` 会让每一条都落进 `unknown`，于是每个
 * 开关都写着「未经核实」——那正是 issue #22 的表征之一。
 */
export function imageCheckboxHint(modelKey: string, modelName: string, t: Translate): string {
  switch (nativeModalityOf(modalityKeyOf(modelKey, modelName))) {
    case 'multimodal': return t('row.modelImage')
    case 'text': return t('row.modelImageText')
    default: return t('row.modelImageUnverified')
  }
}

// ------------------------------- local helpers -------------------------------

/** Whether the injected scope permits edits. */
export function canWrite(scope: QoderAccountScope | undefined): boolean {
  return scope !== undefined
}

/** Build the region slot for a write (merge into the current slot). */
export function slotWith(scope: QoderAccountScope, region: QoderWebRegion, patch: Record<string, unknown>): Record<string, unknown> {
  const root = scope.getSnapshot().value
  const regions = typeof root === 'object' && root !== null && !Array.isArray(root)
    ? (root as Record<string, unknown>)['regions']
    : undefined
  const map = typeof regions === 'object' && regions !== null && !Array.isArray(regions)
    ? regions as Record<string, unknown>
    : {}
  const prior = typeof map[region] === 'object' && map[region] !== null && !Array.isArray(map[region])
    ? map[region] as Record<string, unknown>
    : {}
  return { ...prior, ...patch }
}

/** Whether a usage doc's region is switched on (opt-out). */
export function regionEnabledOfUsage(usage: QoderWebUsage | undefined): boolean {
  if (usage === undefined) return true
  if (usage.status === 'signed-out') return usage.enabled !== false
  if (usage.status === 'signed-in') return usage.enabled !== false
  return true
}

export function regionOnOf(usage: QoderWebUsage | undefined): boolean {
  return regionEnabledOfUsage(usage)
}

/**
 * Whether this region's campaign feed is shown.
 *
 * Read from the HOST's answer (`usage.showCampaigns`) rather than the browser
 * settings mirror, for the same measured reason as `creditsShownOf`: on
 * affected deployments that mirror never picks up writes made through the Host
 * save endpoint. Absent (older Host, or an error document) reads as SHOWN —
 * the feed was there before this switch existed.
 */
export function campaignsShownOf(usage: QoderWebUsage | undefined): boolean {
  if (usage === undefined) return true
  if (usage.status === 'error') return true
  return usage.showCampaigns !== false
}

export function creditsShownOf(usage: QoderWebUsage | undefined): boolean {
  if (usage === undefined) return true
  if (usage.status === 'signed-out') return usage.showCreditsInMainUi !== false
  if (usage.status === 'signed-in') return usage.showCreditsInMainUi !== false
  return true
}

/**
 * Which seat this region's readout uses, read from the HOST's answer.
 *
 * Read from the usage document rather than the browser settings mirror, for the
 * same measured reason as the switch above: on affected deployments that mirror
 * never picks up writes made through the Host save endpoint, so a control
 * reading it would keep showing the old seat.
 */
export function creditsPositionOf(usage: QoderWebUsage | undefined): QoderCreditPosition {
  if (usage === undefined) return 'composer'
  if (usage.status === 'error') return 'composer'
  return usage.creditPosition === 'stats' ? 'stats' : 'composer'
}

/** The region's last upstream-asserted quota exhaustion, on either variant. */
export function lastQuotaExhaustionOf(usage: QoderWebUsage | undefined): QoderWebQuotaExhaustion | undefined {
  if (usage === undefined) return undefined
  if (usage.status === 'error') return undefined
  return usage.lastQuotaExhaustion
}

export function cloneDraft(draft: QoderDraft): QoderDraft {
  return {
    enabledModelKeys: new Set(draft.enabledModelKeys),
    offModelKeys: new Set(draft.offModelKeys),
    supportsImages: new Set(draft.supportsImages),
    contextBudgets: { ...draft.contextBudgets },
    thinkingEfforts: { ...draft.thinkingEfforts },
  }
}

/**
 * 合并后的思考下拉取值如何落到草稿的两项设置上。导出以便单元测试直接钉住三档
 * 行为，不必通过整卡交互去猜底层集合。
 *
 * - `off`：提供 off 档 + 清掉显式档位（`defaultEffortFor` 会据此默认关）；
 * - 具体档位：记下显式档位，offModelKeys 不动（off 档仍可用，只是不默认用）；
 * - 空（跟随上游默认）：两者都清掉。只清 thinkingEfforts 不够 ——
 *   `canDisableThinking` 仍会让默认值落到 off，与「跟随上游默认」矛盾。
 */
export function applyThinkingMode(draft: QoderDraft, key: string, value: string): QoderDraft {
  const d = cloneDraft(draft)
  if (value === 'off') {
    d.offModelKeys.add(key)
    delete d.thinkingEfforts[key]
  } else if (value === '') {
    d.offModelKeys.delete(key)
    delete d.thinkingEfforts[key]
  } else {
    d.thinkingEfforts[key] = value
  }
  return d
}

/** Build the `lastCatalog` array + enabled/off/image selections for the save. */
export function buildModelsPayload(draft: QoderDraft, models: readonly QoderWebModel[]): { lastCatalog: readonly QoderPersistedModel[] } & Record<string, unknown> {
  // 逐字段投影走 `toPersistedCatalogEntry`（**spread 写法**，照
  // dsh-connect-workbuddy 的 `toPersistedWorkBuddyModel`），**不在这里手写映射**。
  //
  // 这里是同一处缺陷的第二次出诊：workbuddy 的注释写着「omitting it made one
  // Save silently strip the declaration from every model」—— 手写映射只要漏一个
  // 字段，那次保存就把该字段从每个模型上抹掉，而且**没有任何东西会报错**。
  // 本仓库正是这样丢掉 `thinkingEfforts` / `defaultThinkingEffort` 的（用户实拍
  // 「每次保存都会思考强度不见了」）：读取端 `modelFromStored` 的判据是
  // `length > 0`，而缺席的声明会被 schema 补成 `[]`，档位选择器整个消失。
  // 保存的落地校验只比对 `key` 列表（见 `writeRegionModels`），所以字段丢了
  // 永远不会让保存失败 —— 这正是它长期潜伏的原因。
  //
  // 还有一处**看不见的**漂移同轮修掉：旧代码写 `maxTokens`，
  // 而读取端读的是 `maxOutputTokens` —— 名字对不上，永远读不回、静默回落 32768。
  // 三对重命名（name/displayName、maxTokens/maxOutputTokens、
  // creditMultiplier/priceFactor）现在只在投影函数里出现一次，并与读取端逐字对齐。
  // 投影与 schema 一起被测（tests/persisted-catalog.spec.tsx），漂移即变红。
  const lastCatalog = models.map(model => toPersistedCatalogEntry(model, {
    // 图片勾选以**草稿**为准：`supportsImages` 是待保存的用户编辑，而 model
    // 上带的是上一次保存过的值——用后者会让刚勾的那一下在本次保存中被抹掉。
    supportsImages: draft.supportsImages.has(model.key),
  }))
  return {
    lastCatalog,
    enabledModelKeys: [...draft.enabledModelKeys],
    // 图片勾选以**独立集合**持久化（workbuddy 的 `imageModelIds` 语义）：它不随
    // lastCatalog 一起被重写，运行时也只从它派生图像能力，不从上游 `is_vl`。
    imageModelKeys: [...draft.supportsImages],
    // 这一次保存本身就是「用户选过了」的证据——与集合是否为空无关。没有这个
    // 标记，取消全部勾选后一刷新就会被核对表种子重新打开（issue #22 的次因）。
    imageSelectionSaved: true,
    offModelKeys: [...draft.offModelKeys],
    contextBudgets: draft.contextBudgets,
    thinkingEfforts: draft.thinkingEfforts,
  }
}

export function isContention(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /\b(?:EPERM|EBUSY|EACCES)\b/u.test(message)
}

export function formatCapacity(value: number | undefined, unknown = '—'): string {
  if (value === undefined) return unknown
  if (value >= 1_000_000 && value % 1_000_000 === 0) return `${value / 1_000_000}M`
  if (value >= 1_000 && value % 1_000 === 0) return `${value / 1_000}K`
  return formatNumber(value)
}
