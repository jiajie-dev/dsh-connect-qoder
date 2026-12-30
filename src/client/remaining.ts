/**
 * How long until a stated recovery time, in the reader's own words.
 *
 * 参考：dingminhua/dsh-connect-workbuddy（MIT，Copyright (c) 2026 LaoDing）
 *
 * The card has always shown the ABSOLUTE instant the upstream named
 * (`05:23:27`). That answers "when", but it forces the reader to subtract it from
 * the clock in their head — the one mental step that makes a cooldown hard to act
 * on. "约 1 小时后" is the answer to "how long do I wait", and it is derived from
 * the SAME instant, so the two can never disagree.
 *
 * Only ever applied to a time the UPSTREAM stated. Inventing a countdown for an
 * outcome that named none is still forbidden; this module adds no new source of
 * truth, it only reformats one that already exists.
 *
 * @module dsh-connect-qoder/client/remaining
 */

import type { Translate } from './locales.ts'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/**
 * How far out hours stop being the useful unit.
 *
 * Below this, hours; at or above it, days. The cut is at TWO days rather than
 * one so that 30 hours reads as "约 30 小时后" instead of rounding to "约 1 天后",
 * which would understate it by six hours.
 */
const DAYS_AT_MS = 2 * DAY_MS

/**
 * A short "约 N 分钟后 / 约 N 小时后 / 约 N 天后", or `''` once the moment passed.
 *
 * The empty string is the contract callers depend on: an elapsed cooldown means
 * the account is already back, so appending "in 0 minutes" would assert the
 * opposite of the state the card is showing. Callers append this only when it is
 * non-empty.
 */
export function remainingText(t: Translate, untilMs: number, nowMs: number): string {
  const left = untilMs - nowMs
  if (left <= 0) return ''
  if (left < MINUTE_MS) return t('row.remainingImminent')
  if (left < HOUR_MS) return t('row.remainingMinutes', { count: Math.round(left / MINUTE_MS) })
  if (left < DAYS_AT_MS) return t('row.remainingHours', { count: Math.round(left / HOUR_MS) })
  return t('row.remainingDays', { count: Math.round(left / DAY_MS) })
}

/**
 * An `HH:MM` countdown to a stated instant, or `''` once it has passed.
 *
 * 与 {@link remainingText} 的分工：那个回答「还要等多久」（约 N 小时后，适合冷却
 * 回池这类不需要盯着看的场景），这个回答「还差几小时几分钟」（适合每日签到刷新 ——
 * 用户要知道自己得等多久才能点下一次，看到「约 1 天后」没有用）。
 *
 * **只到分钟，不显示秒**：页面时钟每 20 秒才走一次，秒位会一次跳 20 秒、还可能
 * 停在已经过期的读数上，给用户一个假精确的印象。分钟向上取整：剩 18 分 37 秒
 * 显示 `00:19`，剩 1 秒仍显示 `00:01`（`00:00` 读起来像「已经到时间了」）。
 *
 * **同样只用于上游给出的时刻**：每日签到的这一窗什么时候开是上游活动行的 `endAt`
 * （实测当天 10:00 → 次日 09:59 UTC+8），这里只换一种写法，不发明新的时间来源。
 * 上游没给（`untilMs === undefined`）就没有倒计时，调用方也不许自己补一个。
 */
export function countdownText(untilMs: number | undefined, nowMs: number): string {
  if (untilMs === undefined) return ''
  const left = Math.ceil((untilMs - nowMs) / 1000)
  if (left <= 0) return ''
  const totalMinutes = Math.ceil(left / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  // 小时不封顶：活动窗理论上不会超过一天，但万一上游给了更远的时刻，
  // `101:24` 仍然比把它截成 `01:24` 诚实（后者会说错刷新时间）。
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(hours)}:${pad(minutes)}`
}

const UTC8_MS = 8 * HOUR_MS
const CHECKIN_OPEN_HOUR_UTC8 = 10

/**
 * 本日历日（UTC+8）10:00 对应的时刻 ——「今日」是否已经开始的分界线。
 *
 * 与宿主 `qoderWindowDay` 的边界同源：签到窗固定 10:00 开、次日 09:59 关，
 * 与用户所在时区无关。09:48 看到的「已签到」其实属于昨天 10:00 那一窗，
 * 按日历日说「今日已签」是错的（用户实拍指出的语义问题）。
 */
export function todayCheckinOpenMs(nowMs: number): number {
  const local = new Date(nowMs + UTC8_MS)
  return Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
    CHECKIN_OPEN_HOUR_UTC8,
  ) - UTC8_MS
}

/**
 * 上游给的下一窗开门时刻，格式化成 `HH:mm`（UTC+8），不随心跳跳动。
 *
 * 分钟向上取整：上游 `endAt` 实测为次日 09:59:xx，取整后正好是官网写的 `10:00`。
 * 上游没给或已经过去时返回 `undefined` —— 绝不自己编一个时间。
 */
export function nextCheckinTime(refreshAtMs: number | undefined, nowMs: number): string | undefined {
  if (refreshAtMs === undefined || !Number.isFinite(refreshAtMs) || refreshAtMs <= nowMs) return undefined
  const rounded = Math.ceil(refreshAtMs / MINUTE_MS) * MINUTE_MS
  const local = new Date(rounded + UTC8_MS)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`
}
