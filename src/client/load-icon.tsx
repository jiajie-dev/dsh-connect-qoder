/**
 * 模型行上的负载图标（形状照搬 WorkBuddy 的 busy 图标）。
 *
 * 数据是上游 `model/list` 每行的 `status`（当前负载档位），**不是**探测结果，
 * 也**不是**本地的推断。上游没给（缺席 / 未知值）就不画——图标只陈述上游说过的
 * 事实，绝不猜。
 *
 * 五档沿用 WorkBuddy 的语言：`idle` 是一枚绿色实心小火箭（没人排队，全速跑），
 * `normal / busy / congested` 是 1 / 2 / 3 个彩色小人（人数即排队人数），
 * `unavailable` 是带斜杠的灰小人。形状本身就能在 12px 下读出档位，不靠颜色猜。
 *
 * @module dsh-connect-qoder/client/load-icon
 */

import type { CSSProperties } from 'react'
import type { Translate } from './locales.ts'
import type { QoderLoadStatus } from '../catalog.ts'

const LOAD_ORDER: readonly QoderLoadStatus[] = ['idle', 'normal', 'busy', 'congested', 'unavailable']

/** 每档的图标颜色（CSS 变量，缺省回退到 WorkBuddy 的同色）。 */
const COLORS: Record<QoderLoadStatus, string> = {
  idle: 'var(--dsm-qoder-load-idle, #3aa76d)',
  normal: 'var(--dsm-qoder-load-normal, #d9b300)',
  busy: 'var(--dsm-qoder-load-busy, #e08a1e)',
  congested: 'var(--dsm-qoder-load-congested, #d93a2b)',
  unavailable: 'var(--dsm-qoder-load-unavailable, #8a8f98)',
}

/** 每档画几个人：正常 1 个，轻微拥堵 2 个，极度拥堵 3 个；其余不画人。 */
const PEOPLE: Record<QoderLoadStatus, number> = {
  idle: 0,
  normal: 1,
  busy: 2,
  congested: 3,
  unavailable: 0,
}

/** 该档对应的文案键。 */
function titleKeyOf(level: QoderLoadStatus): Parameters<Translate>[0] {
  switch (level) {
    case 'idle': return 'row.loadIdle'
    case 'normal': return 'row.loadNormal'
    case 'busy': return 'row.loadBusy'
    case 'congested': return 'row.loadCongested'
    default: return 'row.loadUnavailable'
  }
}

/**
 * 只接受上游真的给了的已知档位；`unknown` / 其他字符串不画。
 * 这一条和 WorkBuddy 的 `busyIconOf` 一致：猜一个图标比不画更糟。
 */
export function loadIconLevel(level: unknown): QoderLoadStatus | undefined {
  return typeof level === 'string' && (LOAD_ORDER as readonly string[]).includes(level)
    ? level as QoderLoadStatus
    : undefined
}

/** 该档的悬停说明，与界面语言一起从 `t` 取。 */
export function loadIconTitle(level: QoderLoadStatus, t: Translate): string {
  return t(titleKeyOf(level))
}

/** 衬衫边沿比衬衫深一档；与 WorkBuddy 同色阶。 */
function shadeOf(color: string): string {
  return `color-mix(in srgb, ${color} 78%, #000)`
}

/** 一个小人（WorkBuddy 的 7.9×19.3 网格，12px 下不画五官以免糊成一团）。 */
function PersonShape({ x, color }: { x: number, color: string }) {
  const edge = shadeOf(color)
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M2.7 3.1c0-1.6 1-2.6 2.5-2.6s2.5 1 2.5 2.6c0 .8-.2 1.4-.6 1.9-.2-1-.7-1.5-1.3-1.7-.5.6-1.3.8-2 .7-.7-.1-1.2-.6-1.3-1.4-.5.1-.8.2-.8.2z" fill="#f0c04a" />
      <path d="M3 3.4h3.4v2.1c0 1.15-.76 2-1.7 2s-1.7-.85-1.7-2z" fill="#ffd9a0" />
      <path d="M4.4 6.6h.6v.9h-.6z" fill="#f3c493" />
      <path d="M1.75 8.9c-.45.45-.65 1.25-.65 2.15v2.9c0 .4.3.7.7.7s.7-.3.7-.7v-2.8c0-.6.1-1 .25-1.35zM7.55 8.9c.45.45.65 1.25.65 2.15v2.9c0 .4-.3.7-.7.7s-.7-.3-.7-.7v-2.8c0-.6-.1-1-.25-1.35z" fill="#ffd9a0" />
      <path d="M2.8 7.7h3.7c.75 0 1.3.55 1.3 1.3v5.1H1.5V9c0-.75.55-1.3 1.3-1.3z" fill={color} />
      <path d="M3.9 7.7l.75 1 .75-1" stroke={edge} strokeWidth=".45" fill="none" strokeLinejoin="round" />
      <path d="M1.9 14.1h2.05l-.3 4.3H1.6zM5.85 14.1h2.05l.3 4.3H5.5z" fill={edge} />
      <path d="M2.15 18.4h1.4v.9H1.7c-.3 0-.45-.3-.3-.6zM5.85 18.4h1.4l.55.55c.2.2 0 .35-.3.35H5.85z" fill="#2f3136" />
    </g>
  )
}

/** 绿色实心小火箭：没人排队，模型全速运行（WorkBuddy 的 idle 形状）。 */
function RocketShape({ color }: { color: string }) {
  return (
    <g>
      <path d="M6.1 15.6c.2 1.6.8 2.8 1.9 3.7 1.1-.9 1.7-2.1 1.9-3.7z" fill="#f5a623" />
      <path d="M4.4 11.8 2 16.1h2.5zM11.6 11.8l2.4 4.3h-2.5z" fill={shadeOf(color)} />
      <path d="M8 .9c2.7 2.9 4.2 6.6 4.2 10.4 0 1.7-.4 3.2-1 4.5H4.8c-.6-1.3-1-2.8-1-4.5 0-3.8 1.5-7.5 4.2-10.4z" fill={color} />
      <circle cx="8" cy="6.6" r="2.1" fill="#ffffff" />
      <path d="M6.4 3.6c-.7 1.2-1.2 2.6-1.4 4.1" stroke="#ffffff" strokeOpacity=".35" strokeWidth=".7" fill="none" strokeLinecap="round" />
    </g>
  )
}

/**
 * 模型行上的负载图标。`level` 缺席、未知时返回 null（不画）。
 *
 * `t` 是绑定的翻译函数（卡片已经把它传遍各处），悬停写「空闲 / 正常 / 轻微拥堵 /
 * 极度拥堵 / 不可用」。
 */
export function LoadIcon({ level, t }: { level: QoderLoadStatus | undefined, t: Translate }) {
  const icon = loadIconLevel(level)
  if (icon === undefined) return null
  const color = COLORS[icon]
  const title = loadIconTitle(icon, t)

  if (icon === 'unavailable') {
    return (
      <span
        className="dsm-qoder-load dsm-qoder-load-unavailable"
        title={title}
        style={{ '--dsm-qoder-load-color': color } as CSSProperties}
      >
        <svg viewBox="0 0 19.3 19.3" width="12" height="12" aria-hidden="true" focusable="false">
          <g opacity=".5"><PersonShape x={0} color="#8a8f98" /></g>
          <path d="M0.6 19.4 19.4 0.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </svg>
      </span>
    )
  }
  if (icon === 'idle') {
    return (
      <span
        className="dsm-qoder-load dsm-qoder-load-idle"
        title={title}
        style={{ '--dsm-qoder-load-color': color } as CSSProperties}
      >
        <svg viewBox="0 0 16 19.3" width="12" height="12" aria-hidden="true" focusable="false">
          <RocketShape color={color} />
        </svg>
      </span>
    )
  }
  const count = PEOPLE[icon]
  const width = (count - 1) * 9.6 + 7.9
  return (
    <span
      className="dsm-qoder-load"
      title={title}
      style={{ '--dsm-qoder-load-color': color } as CSSProperties}
    >
      <svg viewBox={`0 0 ${width} 19.3`} width="12" height="12" aria-hidden="true" focusable="false">
        {Array.from({ length: count }, (_, i) => (
          <PersonShape key={i} x={i * 9.6} color={color} />
        ))}
      </svg>
    </span>
  )
}
