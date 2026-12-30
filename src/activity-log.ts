/**
 * 账号池「活动记录」的落盘存储：跨插件重载、跨宿主重启保留，且后台自动签到
 * 与手动批量签到写进同一份日志。
 *
 * 此前日志是客户端模块级 `Map`（只跨折叠/切 tab），而后台自动签到在宿主侧
 * 只写 `poolBatches` 的在飞进度槽、客户端从不采集 —— 于是「每天自动签到」
 * 在界面上一条都看不到，手动记录也随每次重载清空（用户实拍反馈）。
 *
 * 文件格式：`$DSH_HOME/.qoder-activity.<region>.json`，`0o600`，与
 * `account-pool-store.ts` 同款 `withFileLock` + `writeFileAtomic`。数组按
 * **最新在前**存，最多 {@link ACTIVITY_LOG_LIMIT} 条。
 *
 * 两种条目共存：宿主写结构化的 `checkin` 事实（客户端按当前语言渲染），
 * 客户端写自己已经翻译好的文本行（开始/完成、逐行测试）。读写都校验形状，
 * 任何异常都吞掉 —— 活动日志只是观测，绝不能把签到或请求带走。
 *
 * @module dsh-connect-qoder/activity-log
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type { QoderRegion } from './upstream.ts'

/** 日志条数上限（超出裁最旧，与客户端旧上限一致）。 */
export const ACTIVITY_LOG_LIMIT = 50

/** 宿主从签到批次写进来的结构化事实（文案由客户端按语种渲染）。 */
export interface QoderActivityCheckinEntry {
  atMs: number
  kind: 'checkin'
  status: 'claimed' | 'already' | 'failed'
  accountName: string
  credit?: number
  message?: string
}

/** 客户端写进来的文本行。 */
export interface QoderActivityTextEntry {
  atMs: number
  text: string
  tone: 'ok' | 'warn' | 'error' | 'info'
}

export type QoderActivityEntry = QoderActivityCheckinEntry | QoderActivityTextEntry

interface ActivityDocument {
  version: 1
  entries: QoderActivityEntry[]
}

/** One region's activity file path. */
export function qoderActivityLogPath(region: QoderRegion): string {
  return join(resolveDshHome(), `.qoder-activity.${region}.json`)
}

/** 形状不对就丢掉，绝不把半个条目渲染成一句话（路由与读盘共用）。 */
export function parseActivityEntry(value: unknown): QoderActivityEntry | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  if (typeof record['atMs'] !== 'number' || !Number.isFinite(record['atMs']) || record['atMs'] <= 0) return undefined
  if (record['kind'] === 'checkin') {
    const status = record['status']
    if (status !== 'claimed' && status !== 'already' && status !== 'failed') return undefined
    if (typeof record['accountName'] !== 'string') return undefined
    return {
      atMs: record['atMs'],
      kind: 'checkin',
      status,
      accountName: record['accountName'],
      ...(typeof record['credit'] === 'number' && Number.isFinite(record['credit']) ? { credit: record['credit'] } : {}),
      ...(typeof record['message'] === 'string' ? { message: record['message'] } : {}),
    }
  }
  const tone = record['tone']
  if (record['kind'] !== undefined) return undefined
  if (typeof record['text'] !== 'string') return undefined
  if (tone !== 'ok' && tone !== 'warn' && tone !== 'error' && tone !== 'info') return undefined
  return { atMs: record['atMs'], text: record['text'], tone }
}

/** 读一个区域的全部活动记录（最新在前）；文件缺失或损坏即空数组。 */
export async function readActivityLog(region: QoderRegion): Promise<QoderActivityEntry[]> {
  try {
    const raw = await readFile(qoderActivityLogPath(region), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return []
    const record = parsed as Record<string, unknown>
    if (record['version'] !== 1 || !Array.isArray(record['entries'])) return []
    return record['entries'].map(parseActivityEntry).filter(
      (entry): entry is QoderActivityEntry => entry !== undefined,
    ).slice(0, ACTIVITY_LOG_LIMIT)
  } catch {
    return []
  }
}

/** 在锁内追加条目（`entries` 按最新在前给出）并写盘；失败静默。 */
export async function appendActivityEntries(
  region: QoderRegion,
  entries: readonly QoderActivityEntry[],
): Promise<void> {
  if (entries.length === 0) return
  const clean = entries.map(parseActivityEntry).filter(
    (entry): entry is QoderActivityEntry => entry !== undefined,
  )
  if (clean.length === 0) return
  const path = qoderActivityLogPath(region)
  try {
    await withFileLock(path, async () => {
      const existing = await readActivityLog(region)
      const document: ActivityDocument = {
        version: 1,
        entries: [...clean, ...existing].slice(0, ACTIVITY_LOG_LIMIT),
      }
      await writeFileAtomic(path, `${JSON.stringify(document, null, 2)}\n`, {
        mode: 0o600,
        dirMode: 0o700,
      })
    })
  } catch {
    // 观测数据，不把写入失败抛给签到或请求路径。
  }
}

/** 清空一个区域的活动记录；失败静默。 */
export async function clearActivityLog(region: QoderRegion): Promise<void> {
  const path = qoderActivityLogPath(region)
  try {
    await withFileLock(path, async () => {
      const document: ActivityDocument = { version: 1, entries: [] }
      await writeFileAtomic(path, `${JSON.stringify(document, null, 2)}\n`, {
        mode: 0o600,
        dirMode: 0o700,
      })
    })
  } catch {
    // 同上。
  }
}
