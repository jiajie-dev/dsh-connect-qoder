/**
 * 每日签到的「下一窗倒计时」。
 *
 * 关键事实（实测只读拉取 cn 的 campaigns 原文）：每日活动窗是
 * `startAt` 当天 10:00:00 → `endAt` 次日 09:59:00（UTC+8），与官方活动文案
 * 「每日 10:00（UTC+8）刷新」一致。用户实拍里上游那个 `09:22:23`
 * 就是 `endAt − 当前时间`；界面只显示到分钟（`09:23`），因为状态时钟每 20 秒
 * 才走一次，秒位会一次跳 20 秒、没有意义。
 *
 * 两条不能破的规则：
 * 1. 倒计时只来自上游的 `endAt`，**绝不**用本地零点或「上次 +24h」编一个；
 * 2. 「已领取」**不是**「今天到此为止」——所以这一格必须给出还剩多久。
 *    （0.4.1 补：给法是**一格只说一句话** —— 倒计时那格不再并排「已签到」，
 *    因为「已签到」说的是上一窗、数字说的是下一窗什么时候开，两句并排自相
 *    矛盾。文案本身改由 `tests/locales.spec.ts` 用真实 locale 表钉住。）
 */
import { describe, expect, it } from 'vitest'
import { countdownText, remainingText, todayCheckinOpenMs, nextCheckinTime } from '../src/client/remaining.ts'

const t: any = (key: string, params?: Record<string, unknown>): string =>
  params === undefined ? key : [key, ...Object.entries(params).map(([k, v]) => `${k}=${String(v)}`)].join('|')

// 实测值：endAt = 1791856740（秒）→ 1791856740000 ms
const END_AT_MS = 1791856740 * 1000

describe('今日 10:00（UTC+8）边界与静态开窗时刻', () => {
  // 2026-12-30 09:48 UTC+8 = 2026-12-30 01:48 UTC
  const beforeTen = Date.parse('2026-12-30T01:48:00Z')
  // 2026-12-30 10:01 UTC+8 = 2026-12-30 02:01 UTC
  const afterTen = Date.parse('2026-12-30T02:01:00Z')
  const openMs = Date.parse('2026-12-30T02:00:00Z')

  it('「今日」按 UTC+8 日历日 10:00 翻页，不按本地零点', () => {
    expect(todayCheckinOpenMs(beforeTen)).toBe(openMs)
    expect(todayCheckinOpenMs(afterTen)).toBe(openMs)
    // 09:59:59 仍属 12-30 这一日历日，不会在 10:00 前偷翻页；
    // 真正翻页是在本地次日零点（2026-12-29 23:59:59 UTC+8 属 12-29）。
    expect(todayCheckinOpenMs(openMs - 1000)).toBe(openMs)
    expect(todayCheckinOpenMs(Date.parse('2026-12-29T15:59:59Z')))
      .toBe(Date.parse('2026-12-29T02:00:00Z'))
  })

  it('上游 endAt 向上取整到分钟：09:59:xx → 10:00，且不随心跳变化', () => {
    const endAt = openMs - 37_000 // 09:59:23 UTC+8
    expect(nextCheckinTime(endAt, beforeTen)).toBe('10:00')
    expect(nextCheckinTime(endAt, beforeTen + 5 * 60_000)).toBe('10:00')
  })

  it('上游没给或已过时返回 undefined，绝不编一个时间', () => {
    expect(nextCheckinTime(undefined, beforeTen)).toBeUndefined()
    expect(nextCheckinTime(openMs, afterTen)).toBeUndefined()
  })
})

describe('countdownText（每日签到下一窗）', () => {
  it('renders the upstream countdown as HH:MM, rounding up to the minute', () => {
    // 用户实拍里的形状：距刷新 9 小时 22 分 23 秒 → 09:23。
    const now = END_AT_MS - ((9 * 3600 + 22 * 60 + 23) * 1000)
    expect(countdownText(END_AT_MS, now)).toBe('09:23')
  })

  it('pads every field and does not cap the hours', () => {
    expect(countdownText(END_AT_MS, END_AT_MS - (1000))).toBe('00:01')
    expect(countdownText(END_AT_MS, END_AT_MS - (61 * 1000))).toBe('00:02')
    expect(countdownText(END_AT_MS, END_AT_MS - ((101 * 3600 + 23 * 60 + 45) * 1000))).toBe('101:24')
  })

  it('rounds UP, so the last minute reads 00:01 rather than 00:00', () => {
    // 只要还没到点就至少显示 1 分钟：`00:00` 读起来像「已经到刷新点了」。
    expect(countdownText(END_AT_MS, END_AT_MS - 1200)).toBe('00:01')
    expect(countdownText(END_AT_MS, END_AT_MS - (60.1 * 1000))).toBe('00:02')
  })

  it('is empty once the window has arrived — 「可以领了」与「没有倒计时」是两件事', () => {
    expect(countdownText(END_AT_MS, END_AT_MS)).toBe('')
    expect(countdownText(END_AT_MS, END_AT_MS + 5000)).toBe('')
  })

  it('is empty when the upstream stated no time — 绝不编一个本地猜测', () => {
    expect(countdownText(undefined, Date.now())).toBe('')
  })

  it('ticks as the clock moves, without ever going backwards', () => {
    const start = END_AT_MS - (2 * 3600 * 1000 + 90 * 1000)
    const seen: string[] = []
    for (let i = 0; i < 4; i++) seen.push(countdownText(END_AT_MS, start + i * 30 * 1000))
    expect(seen).toEqual(['02:02', '02:01', '02:01', '02:00'])
  })

  it('stays distinct from the coarse remainingText (minutes, for cooldowns)', () => {
    const now = END_AT_MS - (3 * 3600 * 1000)
    // remainingText 回答「还要等多久」（冷却回池用），countdownText 回答 HH:MM。
    expect(remainingText(t, END_AT_MS, now)).toBe('row.remainingHours|count=3')
    expect(countdownText(END_AT_MS, now)).toBe('03:00')
  })
})
