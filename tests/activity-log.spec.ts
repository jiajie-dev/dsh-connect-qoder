/**
 * 活动记录的落盘语义：跨重载保留、上限 50、形状校验、清空。
 *
 * 此前这份日志只在客户端模块级 Map 里，插件重载即清空；后台自动签到的结果
 * 又只进在飞进度槽，客户端根本不采集。现在统一落在
 * `$DSH_HOME/.qoder-activity.<region>.json`（每测试文件独立 DSH_HOME）。
 */
import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import {
  ACTIVITY_LOG_LIMIT,
  appendActivityEntries,
  clearActivityLog,
  parseActivityEntry,
  qoderActivityLogPath,
  readActivityLog,
} from '../src/activity-log.ts'

const checkin = (atMs: number, status: 'claimed' | 'already' | 'failed', accountName = 'acct-demo') =>
  ({ atMs, kind: 'checkin' as const, status, accountName })

const text = (atMs: number, body: string) =>
  ({ atMs, text: body, tone: 'info' as const })

describe('活动记录落盘', () => {
  it('追加后可读回，最新在前，且跨“重载”（重新读文件）保留', async () => {
    await appendActivityEntries('cn', [checkin(2000, 'claimed'), checkin(1000, 'failed')])
    expect(await readActivityLog('cn')).toEqual([
      checkin(2000, 'claimed'),
      checkin(1000, 'failed'),
    ])
    await appendActivityEntries('cn', [text(3000, '开始为 2 个账号签到')])
    expect(await readActivityLog('cn')).toEqual([
      text(3000, '开始为 2 个账号签到'),
      checkin(2000, 'claimed'),
      checkin(1000, 'failed'),
    ])
  })

  it('两个区域互不串写', async () => {
    await appendActivityEntries('cn', [checkin(1000, 'already', 'acct-cn')])
    await appendActivityEntries('global', [checkin(1000, 'failed', 'acct-global')])
    expect((await readActivityLog('cn'))[0]).toEqual(checkin(1000, 'already', 'acct-cn'))
    expect((await readActivityLog('global'))[0]).toEqual(checkin(1000, 'failed', 'acct-global'))
  })

  it('超过上限时裁掉最旧的，只留 50 条', async () => {
    const entries = Array.from({ length: ACTIVITY_LOG_LIMIT + 7 }, (_, i) => text(i + 1, `line-${i + 1}`))
    await appendActivityEntries('cn', [...entries].reverse())
    const stored = await readActivityLog('cn')
    expect(stored).toHaveLength(ACTIVITY_LOG_LIMIT)
    expect(stored[0]).toEqual(text(ACTIVITY_LOG_LIMIT + 7, `line-${ACTIVITY_LOG_LIMIT + 7}`))
    expect(stored[ACTIVITY_LOG_LIMIT - 1]).toEqual(text(8, 'line-8'))
  })

  it('清空后文件是空数组，再追加照常工作', async () => {
    await appendActivityEntries('cn', [checkin(1000, 'claimed')])
    await clearActivityLog('cn')
    expect(await readActivityLog('cn')).toEqual([])
    await appendActivityEntries('cn', [checkin(2000, 'claimed')])
    expect(await readActivityLog('cn')).toEqual([checkin(2000, 'claimed')])
  })

  it('损坏或版本不符的文件读成空，不抛错', async () => {
    const path = qoderActivityLogPath('cn')
    await import('node:fs/promises').then(fs => fs.writeFile(path, '{ not json', 'utf8'))
    expect(await readActivityLog('cn')).toEqual([])
    await import('node:fs/promises').then(fs => fs.writeFile(path, JSON.stringify({ version: 2, entries: [] }), 'utf8'))
    expect(await readActivityLog('cn')).toEqual([])
    const raw = await readFile(path, 'utf8')
    expect(raw).toContain('"version":2')
  })

  it('条目形状校验：缺字段/非法状态/未知 kind 一律丢弃', async () => {
    expect(parseActivityEntry({ atMs: 1000, kind: 'checkin', status: 'unknown', accountName: 'acct-demo' })).toBeUndefined()
    expect(parseActivityEntry({ atMs: 1000, kind: 'mystery', text: 'x' })).toBeUndefined()
    expect(parseActivityEntry({ atMs: 1000, text: 'x', tone: 'nope' })).toBeUndefined()
    expect(parseActivityEntry(checkin(1000, 'claimed'))).toEqual(checkin(1000, 'claimed'))
  })
})
