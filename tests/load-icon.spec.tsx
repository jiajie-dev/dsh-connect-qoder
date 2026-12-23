// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { LoadIcon, loadIconLevel, loadIconTitle } from '../src/client/load-icon.tsx'
import type { Translate } from '../src/client/locales.ts'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** 一个最简单的假翻译：键就是文字，够断言悬停用。 */
const t = ((key: string) => key) as unknown as Translate

let host: HTMLDivElement | undefined
let root: Root | undefined

function render(node: React.ReactNode): void {
  if (host === undefined) {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  }
  act(() => { root!.render(node) })
}

afterEach(() => {
  if (root !== undefined) {
    act(() => { root!.unmount() })
    host?.remove()
    host = undefined
    root = undefined
  }
})

describe('模型负载图标', () => {
  it('只认上游真的给过的档位，未知/缺席不画', () => {
    expect(loadIconLevel('idle')).toBe('idle')
    expect(loadIconLevel('congested')).toBe('congested')
    expect(loadIconLevel('draining')).toBeUndefined()
    expect(loadIconLevel(undefined)).toBeUndefined()
    expect(loadIconLevel(null)).toBeUndefined()
    expect(loadIconTitle('busy', t)).toBe('row.loadBusy')
  })

  it('有档位才渲染图标，并带中文悬停；idle 画绿色小火箭而非横杠', () => {
    render(<LoadIcon level="idle" t={t} />)
    const icon = host!.querySelector('.dsm-qoder-load')
    expect(icon).not.toBeNull()
    expect(icon!.getAttribute('title')).toBe('row.loadIdle')
    // 与 WorkBuddy 同一种形状：小火箭（不是一条横线）。
    expect(icon!.querySelector('svg path[d="M6.1 15.6c.2 1.6.8 2.8 1.9 3.7 1.1-.9 1.7-2.1 1.9-3.7z"]')).not.toBeNull()
    expect(icon!.querySelector('svg rect')).toBeNull()
  })

  it('缺席或未知时不渲染任何图标（不编造状态）', () => {
    render(<LoadIcon level={undefined} t={t} />)
    expect(host!.querySelector('.dsm-qoder-load')).toBeNull()
    render(<LoadIcon level={'mystery' as never} t={t} />)
    expect(host!.querySelector('.dsm-qoder-load')).toBeNull()
  })

  it('拥堵档的人数随档位递增，不可用画带斜杠的灰小人', () => {
    render(<LoadIcon level="congested" t={t} />)
    expect(host!.querySelectorAll('svg g').length).toBe(3)
    render(<LoadIcon level="unavailable" t={t} />)
    expect(host!.querySelector('.dsm-qoder-load-unavailable')).not.toBeNull()
    expect(host!.querySelector('svg path[d="M0.6 19.4 19.4 0.6"]')).not.toBeNull()
  })
})
