/**
 * 账号池积分格的明细弹窗：点击行内积分数字后，展示同一份读数里的专属积分包。
 *
 * 参考：dingminhua/dsh-connect-workbuddy（MIT，Copyright (c) 2026 LaoDing）
 *   5.43.0 的「账号行积分可查看积分包明细」：按显示日期稳定排序、数据复用同一次
 *   余额读数、不新增上游请求；弹窗补齐焦点陷阱、关闭后焦点归还、可访问名称。
 *   到期时刻按 1.28.8 用户确认在弹窗内显示（行内仍只留数字）。
 *
 * @module dsh-connect-qoder/client/credits-popover
 */
import { createElement as h, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { QoderWebDedicatedPackage } from '../status-paths.ts'
import type { Translate } from './locales.ts'
import { formatDay, packageLabel } from './credit-package.ts'
import { useDialogFocus } from './dialog-focus.ts'
import { useAnchoredPosition, useDismissOnOutsidePointer } from './popover.ts'

export interface CreditsPopoverProps {
  t: Translate
  accountName: string
  credits: number
  packages: readonly QoderWebDedicatedPackage[]
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
}

export function CreditsPopover({
  t,
  accountName,
  credits,
  packages,
  anchorRef,
  onClose,
}: CreditsPopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const position = useAnchoredPosition({
    open: true,
    anchorRef,
    panelRef,
    side: 'bottom',
    align: 'start',
    gap: 6,
    margin: 8,
  })
  useDialogFocus(true, panelRef, anchorRef)
  useDismissOnOutsidePointer(anchorRef, true, onClose, panelRef)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const sorted = [...packages].sort((a, b) =>
    (a.expiresAtMs ?? Number.POSITIVE_INFINITY) - (b.expiresAtMs ?? Number.POSITIVE_INFINITY)
    || a.id.localeCompare(b.id))

  return createPortal(
    <div
      ref={panelRef}
      className="dsm-qoder-credits-popover"
      role="dialog"
      aria-label={t('row.poolCreditsDetailAria', { accountName })}
      style={position ?? { visibility: 'hidden', left: 0, top: 0 }}
    >
      <div className="dsm-qoder-credits-popover-head">
        <span>{t('row.poolCreditsDetailTitle', { accountName })}</span>
        <button type="button" className="dsm-qoder-credits-popover-close" onClick={onClose}
          aria-label={t('row.poolCreditsDetailClose')}>×</button>
      </div>
      <p className="dsm-qoder-credits-popover-total">
        {t('row.poolCreditsDetailTotal', { count: String(credits) })}
      </p>
      <ul className="dsm-qoder-credits-popover-list">
        {sorted.map(entry => {
          const name = packageLabel(entry.title, t) ?? t('composer.dedicated')
          const hint = packageLabel(entry.description, t) ?? t('composer.dedicatedHint')
          const remaining = entry.remaining === undefined ? '—' : String(entry.remaining)
          const expires = entry.expiresAtMs === undefined
            ? ''
            : t('row.poolCreditsDetailExpires', { time: formatDay(entry.expiresAtMs) })
          return (
            <li key={entry.id} className="dsm-qoder-credits-popover-row">
              <div className="dsm-qoder-credits-popover-row-head">
                <b>{name}</b>
                <span>{remaining}{expires === '' ? '' : ` · ${expires}`}</span>
              </div>
              <p>{hint}</p>
            </li>
          )
        })}
      </ul>
    </div>,
    document.body,
  )
}
