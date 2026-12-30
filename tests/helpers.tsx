/**
 * 客户端渲染测试的共用脚手架（act + createRoot + 清理）。
 *
 * 这些样板在 17 个 *.spec.tsx 里各写了一遍；抽到一处后，React 19 的
 * `IS_REACT_ACT_ENVIRONMENT` 与卸载顺序不会因为某个文件手滑而漂移。
 */
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

export function enableActEnvironment(): void {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
}

export interface MountedReact {
  container: HTMLDivElement
  root: Root
  unmount: () => Promise<void>
}

export async function mountReact(node: React.ReactNode): Promise<MountedReact> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => { root.render(node) })
  return {
    container,
    root,
    async unmount() {
      await act(async () => { root.unmount() })
      container.remove()
    },
  }
}

/** 保留参数的 key-preserving 翻译器：错键在 DOM 里直接以字面量显形。 */
export const keyPreservingT = ((key: string, params?: Record<string, unknown>): string => {
  if (params === undefined || params === null) return key
  return [key, ...Object.entries(params).map(([k, v]) => `${k}=${String(v)}`)].join('|')
}) as any
