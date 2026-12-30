/**
 * 专属积分包的共享格式化：日期与上游双语文案（issue #38）。
 *
 * ComposerCredits 与账号池明细弹窗必须用同一套口径，否则同一个包在两处
 * 会显示成不同日期或不同语言。语言信号只看宿主绑定的 `t`（见 `promo-badge.ts`）。
 *
 * @module dsh-connect-qoder/client/credit-package
 */
import type { Translate } from './locales.ts'
import { hostLanguage } from './promo-badge.ts'

/** 包到期日：带年份的本地日期（不跟着时钟显示成「今晚」）。 */
export function formatDay(value: number): string {
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' })
}

/** 上游给的双语文案按界面语言挑一侧；只在缺失时退回另一侧。 */
export function localizedLabel(
  label: { zh?: string, en?: string } | undefined,
  english: boolean,
): string | undefined {
  if (label === undefined) return undefined
  return english ? (label.en ?? label.zh) : (label.zh ?? label.en)
}

/** 从宿主 `t` 推语言并挑出上游文案。 */
export function packageLabel(label: { zh?: string, en?: string } | undefined, t: Translate): string | undefined {
  return localizedLabel(label, hostLanguage(t).toLowerCase().startsWith('en'))
}
