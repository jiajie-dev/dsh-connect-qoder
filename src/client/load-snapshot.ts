/**
 * 模型负载快照的共享缓存与共享分钟 ticker。
 *
 * 照 WorkBuddy 的 `statusNow` + `subscribeMinute` 同规：设置页模型行与右下角模型
 * 选择器读的是同一份 `/usage?detail=fast` 内存快照（不打上游），N 个表面共用一次
 * 本地请求、一个定时器；读取间隔由 `loadRefreshSeconds` 决定，0 = 不建定时器。
 *
 * 失败保留旧快照，不缓存 rejected promise；上游未给 `loadStatus` 的行不带该字段，
 * 卡片据此不画图标，绝不猜。
 *
 * @module dsh-connect-qoder/client/load-snapshot
 */

import {
  QODER_USAGE_PATH,
  QODER_LOAD_REFRESH_SECONDS_DEFAULT,
  withQoderRegionFastDetail,
} from '../status-paths.ts'
import type { QoderWebModel, QoderWebRegion, QoderWebUsage } from '../status-paths.ts'

export interface RegionLoadSnapshot {
  models?: readonly QoderWebModel[] | undefined
  atMs: number
}

const snapshots = new Map<QoderWebRegion, RegionLoadSnapshot>()
const inFlight = new Map<QoderWebRegion, Promise<RegionLoadSnapshot | undefined>>()

/** 当前刷新间隔（秒）；0 表示不建后台 ticker。 */
let refreshSeconds: number = QODER_LOAD_REFRESH_SECONDS_DEFAULT
const tickListeners = new Set<() => void>()
let tickTimer: ReturnType<typeof setInterval> | undefined

function armTick(): void {
  if (tickTimer !== undefined) {
    clearInterval(tickTimer)
    tickTimer = undefined
  }
  if (refreshSeconds <= 0 || tickListeners.size === 0) return
  tickTimer = setInterval(() => {
    for (const listener of [...tickListeners]) listener()
  }, refreshSeconds * 1000)
  tickTimer.unref?.()
}

/** 设置刷新间隔（秒）；改动立即重臂，0 停掉定时器。 */
export function configureLoadRefresh(seconds: number): void {
  refreshSeconds = seconds
  armTick()
}

/** 订阅共享 ticker；最后一个订阅者离开时停掉定时器。 */
export function subscribeLoadTick(listener: () => void): () => void {
  tickListeners.add(listener)
  armTick()
  return () => {
    tickListeners.delete(listener)
    if (tickListeners.size === 0 && tickTimer !== undefined) {
      clearInterval(tickTimer)
      tickTimer = undefined
    }
  }
}

/** 缓存有效期与当前间隔一致；0（仅手动）时退到默认 60 秒，避免每次挂载都重读。 */
export function freshLoadSnapshot(region: QoderWebRegion): RegionLoadSnapshot | undefined {
  const hit = snapshots.get(region)
  const ttl = (refreshSeconds > 0 ? refreshSeconds : QODER_LOAD_REFRESH_SECONDS_DEFAULT) * 1000
  return hit !== undefined && Date.now() - hit.atMs < ttl ? hit : undefined
}

/** 单飞读取一份区域的内存快照；失败保留旧快照。 */
export function fetchLoadSnapshot(region: QoderWebRegion): Promise<RegionLoadSnapshot | undefined> {
  const cached = freshLoadSnapshot(region)
  if (cached !== undefined) return Promise.resolve(cached)
  const running = inFlight.get(region)
  if (running !== undefined) return running
  const task = fetch(withQoderRegionFastDetail(QODER_USAGE_PATH, region), {
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  })
    .then(async response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const value = await response.json() as QoderWebUsage
      // 只有 signed-in 那一支带 models；其余状态保留上一份快照（宁缺勿错地旧）。
      if (value.status !== 'signed-in') return undefined
      const snapshot: RegionLoadSnapshot = { models: value.models, atMs: Date.now() }
      snapshots.set(region, snapshot)
      return snapshot
    })
    .catch((): RegionLoadSnapshot | undefined => undefined)
    .finally(() => { inFlight.delete(region) })
  inFlight.set(region, task)
  return task
}

/** 测试缝：清掉跨用例的模块级缓存与定时器。 */
export function __resetLoadSnapshotForTests(): void {
  snapshots.clear()
  inFlight.clear()
  tickListeners.clear()
  if (tickTimer !== undefined) {
    clearInterval(tickTimer)
    tickTimer = undefined
  }
  refreshSeconds = QODER_LOAD_REFRESH_SECONDS_DEFAULT
}
