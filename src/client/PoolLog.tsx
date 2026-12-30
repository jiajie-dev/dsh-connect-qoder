/**
 * 账号池底部的活动记录区块（从 AccountPool.tsx 拆出）。
 *
 * 客户端文本行与宿主落盘的签到事实共用这一份渲染与语气/文案规则，避免
 * 「活动记录」和「主表格」在同一个大组件里互相淹没。
 */
import type { ReactElement } from 'react'
import type { QoderActivityCheckinEntry } from '../activity-log.ts'
import type { Translate } from './locales.ts'

/** 客户端写进落盘活动记录的文本行。 */
export interface PoolLogTextEntry {
  atMs: number
  text: string
  tone: 'ok' | 'warn' | 'error' | 'info'
}

/** 一行活动记录：客户端文本行，或宿主写的签到事实（渲染时按语种翻译）。 */
export type PoolLogEntry = PoolLogTextEntry | QoderActivityCheckinEntry

/** 池日志行的时间戳：只要时钟（日志是「刚刚/刚才」的语境，不需要日期）。 */
function formatClock(atMs: number): string {
  const d = new Date(atMs)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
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
  return t('row.poolLogCheckinFailed', {
    accountName: entry.accountName,
    message: entry.message ?? t('row.poolCheckinUnknown'),
  })
}

function isCheckinEntry(entry: PoolLogEntry): entry is QoderActivityCheckinEntry {
  return 'kind' in entry && entry.kind === 'checkin'
}

export interface PoolLogProps {
  log: readonly PoolLogEntry[]
  logOpen: boolean
  t: Translate
  onToggle: () => void
  onClear: () => void
}

export function PoolLog({ log, logOpen, t, onToggle, onClear }: PoolLogProps): ReactElement {
  return (
    <div className={`dsm-qoder-pool-log${logOpen ? ' dsm-qoder-pool-log-open' : ''}`}>
      <div className="dsm-qoder-pool-log-head">
        <button
          type="button"
          className="dsm-qoder-pool-log-toggle"
          aria-expanded={logOpen}
          aria-label={`${t(logOpen ? 'row.collapse' : 'row.expand')}: ${t('row.poolLogTitle')}`}
          onClick={onToggle}
        >
          <span>{t('row.poolLogTitle')}</span>
          {log.length === 0 ? null : (
            <span className="dsm-qoder-pool-log-count">{t('row.poolLogCount', { count: String(log.length) })}</span>
          )}
          <span className="dsm-qoder-chevron" aria-hidden="true" />
        </button>
        <button type="button" className="dsm-btn dsm-btn-outline dsm-qoder-pool-log-clear" onClick={onClear}>{t('row.poolLogClear')}</button>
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
  )
}
