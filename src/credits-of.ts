/**
 * 上游 usage 的三桶积分求和（基础 / 附加 / 组织）：Host 卡片与 CLI 共用一份。
 *
 * 此前 `index.ts` 的 `creditsOf` 与 `bin.ts` 的 `creditsTotal` 各算一遍，改动
 * 上游字段时只要漏一处，CLI 报的余额就和卡片对不上。
 */
import type { QoderUsage } from './upstream.ts'
import type { QoderWebCreditPackage, QoderWebCredits } from './status-paths.ts'

export function creditsOf(usage: QoderUsage): QoderWebCredits {
  const packages: QoderWebCreditPackage[] = []
  let total = 0

  const add = (packageName: string, remaining: number, size: number): void => {
    if (size <= 0) return
    total += remaining
    packages.push({ packageName, remain: remaining, size })
  }

  const userQuota = usage.userQuota
  if (userQuota !== undefined && typeof userQuota.total === 'number') {
    add('base', Math.max(userQuota.total - (userQuota.used ?? 0), 0), userQuota.total)
  }
  const addOnQuota = usage.addOnQuota
  if (addOnQuota !== undefined && typeof addOnQuota.total === 'number') {
    add('addon', Math.max(addOnQuota.total - (addOnQuota.used ?? 0), 0), addOnQuota.total)
  }
  const org = usage.orgResourcePackage
  if (org !== undefined && typeof org.cap === 'number') {
    add('org', Math.max(org.cap - (org.used ?? 0), 0), org.cap)
  }

  return {
    total,
    packages,
    // 上游的 usage 报文不带「哪批积分何时过期」，所以这两项在这里恒为「不知道」，
    // 由读了签到批次的调用方覆盖（`creditsWithExpiry`）。
    expiringSoon: 0,
    ...(usage.expiresAt === undefined ? {} : { planExpiresAtMs: usage.expiresAt }),
  }
}

/** One region's total remaining credits from a usage read (secret-free). */
export function creditsTotalOf(usage: QoderUsage | undefined): number | undefined {
  if (usage === undefined) return undefined
  const seen = usage.userQuota?.total !== undefined
    || usage.addOnQuota?.total !== undefined
    || usage.orgResourcePackage?.cap !== undefined
  return seen ? creditsOf(usage).total : undefined
}
