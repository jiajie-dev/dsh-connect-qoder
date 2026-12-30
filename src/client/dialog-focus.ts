/**
 * 弹窗的焦点陷阱与关闭后焦点归还（对齐 WorkBuddy 5.43.0 / 5.43.10 的 a11y 修复）。
 *
 * 只管焦点，不管 Esc / 点遮罩关闭：是否允许关闭由调用方按在途状态决定
 * （validating / syncing / exporting 时禁止关闭），避免两处重复监听 Esc。
 *
 * @module dsh-connect-qoder/client/dialog-focus
 */
import { useEffect } from 'react'
import type { RefObject } from 'react'

const FOCUSABLE = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * 打开时聚焦首个可聚焦元素（优先 `[data-autofocus]`），Tab / Shift+Tab 在容器内循环，
 * 关闭或卸载时把焦点还给 `restoreRef` 指向的触发元素（已脱离文档则不抢焦点）。
 */
export function useDialogFocus(
  open: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  restoreRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    const first = dialog?.querySelector<HTMLElement>('[data-autofocus]')
      ?? dialog?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return
      const current = dialogRef.current
      if (current === null) return
      const items = Array.from(current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const active = document.activeElement
      const index = active instanceof HTMLElement ? items.indexOf(active) : -1
      if (event.shiftKey) {
        if (index <= 0) {
          event.preventDefault()
          items[items.length - 1]!.focus()
        }
      } else if (index === -1 || index === items.length - 1) {
        event.preventDefault()
        items[0]!.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const target = restoreRef?.current ?? previous
      if (target !== null && target !== undefined && target.isConnected) target.focus()
    }
  }, [open, dialogRef, restoreRef])
}
