// @vitest-environment jsdom
/**
 * 真实渲染 QoderCard 的结构性回归测试。
 *
 * 这两个用例盯的是 0.2.0 实际漏出去过的两类缺陷——它们都通过了 363 个
 * host 侧测试，因为那些测试从不执行组件：
 *
 * 1. **tab 栏结构**：曾把 `dsm-qoder-tab-dot`（7px 圆点样式）拼到 tab 容器上，
 *    整条 tab 栏塌成两个被裁掉的小药丸。源文本检查防不住这种错位（类名都
 *    合法、顺序换一下就漏），只有真的挂载组件、断言 DOM 结构才行。
 * 2. **模型名文案键**：曾把 `{model.name}` 写成 `{t('row.usageTotal')}`，每行
 *    模型名都渲染成「总量 / total」。用 key-preserving 的 `t` 渲染后，错误
 *    的键会以字面量 `row.usageTotal` 出现在 DOM 里，一眼可断。
 *
 * 参考：dingminhua/dsh-connect-workbuddy（MIT，Copyright (c) 2026 LaoDing）
 *   —— `tests/pool-render-helpers.tsx` 的挂载 harness 模式（act + key-preserving t）。
 */
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QoderCard, applyThinkingMode, type QoderDraft } from '../src/client/QoderCard.tsx'


declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/**
 * A key-preserving translator: rendering real locale strings would couple
 * assertions to wording; returning the bare key makes a wrong-key regression
 * show up as the literal key text in the DOM.
 */
const t: any = (key: string, params?: Record<string, unknown>): string => {
  if (params === undefined || params === null) return key
  return [key, ...Object.entries(params).map(([k, v]) => `${k}=${String(v)}`)].join('|')
}

/** One model the way the host's usage route ships it. */
function modelOf(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    key: 'qwen3-coder',
    name: 'Qwen3 Coder',
    contextWindow: 262_144,
    nativeContextWindow: 262_144,
    maxTokens: 65_536,
    creditMultiplier: 1,
    ...overrides,
  }
}

/** A signed-in usage document for both regions. */
function usageDoc(region: string): Record<string, unknown> {
  return {
    status: 'signed-in',
    accountId: 'a1',
    accountName: 'A1',
    region,
    enabled: true,
    showCreditsInMainUi: true,
    selectionExplicit: false,
    accounts: [{ id: 'a1', accountName: 'A1', source: 'settings', selected: true }],
    models: [
      // 0.79 exercises the two-decimal padding: `(0.79x)`, never `(0.8x)`.
      modelOf({
        creditMultiplier: 0.79,
        // 实测档位序是 xhigh/low/medium——宿主已排好序，卡片照序显示，
        // 并把默认档括注出来。
        thinkingEfforts: ['low', 'medium', 'xhigh'],
        defaultThinkingEffort: 'medium',
      }),
      // 无档位模型（实测 auto / kmodel_latest）：不渲染那一项。
      modelOf({ key: 'qwen3-free', name: 'Qwen3 Free', creditMultiplier: 0, isFree: true }),
    ],
    enabledModelKeys: ['qwen3-coder'],
    offModelKeys: [],
    imageModelKeys: [],
  }
}

async function mountCard(): Promise<{ container: HTMLDivElement, unmount: () => Promise<void> }> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  // view 'page'（bundle 页视图）下卡片默认展开 —— 与 workbuddy 的
  // `useState(view === 'page')` 同规；曾写成 `view === 'summary'` 导致
  // 设置页上默认收起。这里直接断言，不再点头部。
  await act(async () => { root.render(React.createElement(QoderCard, { t, view: 'page' })) })
  const header = container.querySelector<HTMLButtonElement>('button.dsm-plugin-card-header')
  expect(header).not.toBeNull()
  expect(header!.getAttribute('aria-expanded')).toBe('true')
  expect(container.querySelector('.dsm-plugin-card-body')).not.toBeNull()
  return {
    container,
    async unmount() {
      await act(async () => { root.unmount() })
      container.remove()
    },
  }
}

describe('QoderCard render', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        return { ok: true, status: 200, json: async () => usageDoc(region) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('tab 栏只切视图；区域启用是右侧独立的带文字勾选组，圆点只在按钮里', async () => {
    const { container, unmount } = await mountCard()
    try {
      const tabs = container.querySelector('.dsm-qoder-tabs')
      expect(tabs).not.toBeNull()
      expect(tabs!.getAttribute('role')).toBe('tablist')

      const cells = Array.from(tabs!.querySelectorAll(':scope > .dsm-qoder-tab-cell'))
      expect(cells).toHaveLength(2)
      for (const cell of cells) {
        expect(cell.querySelector(':scope > button.dsm-qoder-tab')).not.toBeNull()
        // 启用控件不再住进 tab：一个格子里只有一个角色。
        expect(cell.querySelector('input[type="checkbox"]')).toBeNull()
        expect(cell.querySelector('.dsm-qoder-tab-switch')).toBeNull()
      }
      const enables = container.querySelector('.dsm-qoder-region-enables')
      expect(enables).not.toBeNull()
      expect(enables!.getAttribute('role')).toBe('group')
      expect(enables!.getAttribute('aria-label')).toBe('row.tabEnableLabel')
      const toggles = Array.from(enables!.querySelectorAll<HTMLElement>('label.dsm-qoder-region-enable'))
      expect(toggles).toHaveLength(2)
      expect(toggles[0]!.textContent).toContain('row.tabCn')
      expect(toggles[1]!.textContent).toContain('row.tabGlobal')
      for (const toggle of toggles) {
        expect(toggle.querySelector<HTMLInputElement>('input[type="checkbox"]')).not.toBeNull()
      }

      // The 0.2.0 regression this guards: the dot class landed on the tab
      // CONTAINER, and `dsm-qoder-tab-dot` shrinks whatever carries it to a
      // 7px circle — the whole tab bar collapsed into two clipped pills.
      expect(container.querySelector('.dsm-qoder-tab.dsm-qoder-tab-dot')).toBeNull()
      // The dot is a span INSIDE the tab button, never a sibling class.
      const activeButton = tabs!.querySelector('button.dsm-qoder-tab-active')
      expect(activeButton).not.toBeNull()
      expect(activeButton!.getAttribute('role')).toBe('tab')
      expect(activeButton!.querySelector('span.dsm-qoder-tab-dot')).not.toBeNull()
    } finally {
      await unmount()
    }
  })

  it('未启用的区域圆点画灰，不因为 Host 读到 signed-in 而画绿', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
      return { ok: true, status: 200, json: async () => ({ ...usageDoc(region), enabled: region === 'cn' }) } as Response
    }))
    const { container, unmount } = await mountCard()
    try {
      const dots = Array.from(container.querySelectorAll<HTMLElement>('.dsm-qoder-tab-dot'))
      expect(dots).toHaveLength(2)
      expect(dots[0]!.getAttribute('style')).toContain('state-success-primary')
      expect(dots[1]!.getAttribute('style')).toContain('label-primary')
      expect(dots[1]!.getAttribute('style')).not.toContain('state-success-primary')
    } finally {
      await unmount()
    }
  })

  // 选中态仍挂在整格上（背景与投影），但启用开关已经搬到格子外面：
  // 同一格不会再同时表示「当前看哪个」和「是否启用」。
  it('tab 选中态只挂在格子与按钮上，不再夹带启用开关', async () => {
    const { container, unmount } = await mountCard()
    try {
      const tabs = container.querySelector('.dsm-qoder-tabs')!
      const cells = Array.from(tabs.querySelectorAll<HTMLElement>(':scope > .dsm-qoder-tab-cell'))
      const activeCells = cells.filter(cell => cell.classList.contains('dsm-qoder-tab-cell-active'))
      expect(activeCells).toHaveLength(1)
      const activeCell = activeCells[0]!
      expect(activeCell.querySelector('button.dsm-qoder-tab-active')).not.toBeNull()
      expect(activeCell.querySelector('input[type="checkbox"]')).toBeNull()
      // 另外那格不许冒领选中态
      for (const cell of cells) {
        if (cell === activeCell) continue
        expect(cell.classList.contains('dsm-qoder-tab-cell-active')).toBe(false)
      }
    } finally {
      await unmount()
    }
  })

  it('模型行渲染 displayName 与「免费」标记，而不是文案键字面量', async () => {
    const { container, unmount } = await mountCard()
    try {
      const names = Array.from(container.querySelectorAll('.dsm-qoder-model-name')).map(el => el.textContent ?? '')
      expect(names.length).toBeGreaterThanOrEqual(2)
      expect(names[0]).toContain('Qwen3 Coder')
      expect(names[1]).toContain('Qwen3 Free')
      // With the key-preserving translator a wrong key is literal DOM text:
      // both the model-name bug and the free-badge bug rendered
      // `row.usageTotal` ("总量") where the name / "免费" belonged.
      for (const name of names) expect(name).not.toContain('row.usageTotal')

      const freeBadge = Array.from(container.querySelectorAll('.dsm-qoder-model-meta-tag'))
        .find(el => el.textContent === 'row.modelFree')
      expect(freeBadge).toBeDefined()
    } finally {
      await unmount()
    }
  })

  it('思考设置是第一行的一个下拉（含关闭思考选项），旧勾选框已移除', async () => {
    const { container, unmount } = await mountCard()
    try {
      const heads = Array.from(container.querySelectorAll('.dsm-qoder-model-head'))
      expect(heads).toHaveLength(2)

      // 第一行有档位：下拉就在原「可关闭思考」勾选框的位置，与图片、上下文同排。
      const picker = heads[0]!.querySelector('.dsm-qoder-effort select')
      expect(picker).not.toBeNull()
      const values = Array.from(picker!.querySelectorAll('option')).map(o => (o as HTMLOptionElement).value)
      // 空值 = 跟随上游默认（没有它用户选过一次就再也回不到默认）；其余是档位。
      // 该模型上游没声明可关闭思考，所以没有 off 项。
      expect(values[0]).toBe('')
      expect(values.slice(1)).toEqual(['low', 'medium', 'xhigh'])
      // 不画「思考强度」文字标签，省下的宽度给胶囊；名称仍由 aria-label 承担。
      expect(picker!.getAttribute('aria-label')).toBe('row.modelReasoningLabel')
      expect(heads[0]!.textContent).not.toContain('row.modelReasoningLabel')
      // 两个独立的旧控件都不在了：合并成一个下拉。
      expect(container.querySelector('.dsm-qoder-model-off')).toBeNull()

      // 无档位模型不渲染思考下拉：空控件会让人以为「支持思考却没有强度可选」。
      expect(heads[1]!.querySelector('.dsm-qoder-effort')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('模型行只有一行：最大上下文不重复，最大输出并入上下文悬停提示', async () => {
    const { container, unmount } = await mountCard()
    try {
      const heads = Array.from(container.querySelectorAll('.dsm-qoder-model-head'))
      expect(heads).toHaveLength(2)
      // 第一行下拉已给出 500K；第二行的「最大上下文 500K」是同一个数，去掉。
      expect(container.textContent).not.toContain('row.modelContext')
      // 最大输出占 114px 会把内嵌 625px 列挤成名称与控件重叠；不单独占列，
      // 改为并入相邻上下文胶囊的悬停，数据仍随上下文请求一起可见。
      expect(container.querySelector('.dsm-qoder-model-output')).toBeNull()
      // 悬停写清楚两个各自的数额（夹具为 262,144 / 65,536）；
      // 不再附「该模型单次回复最多能写多少 token」那句解释。
      expect(heads[0]!.getAttribute('title')).toContain('row.contextBudget 262,144')
      expect(heads[0]!.getAttribute('title')).toContain('row.modelOutput|output=65,536')
      expect(heads[0]!.getAttribute('title')).not.toContain('row.modelOutputHint')
      // 第二行整块移除，免费标签挪到名字旁的活动徽标之后。
      expect(container.querySelector('.dsm-qoder-model-details')).toBeNull()
      expect(container.querySelector('.dsm-qoder-model-meta')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('可关闭思考的模型在下拉里多出「关闭思考」选项', async () => {
    const usage = usageDoc('cn')
    ;(usage['models'] as Array<Record<string, unknown>>)[0]!['canDisableThinking'] = true
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        return { ok: true, status: 200, json: async () => usage } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { container, unmount } = await mountCard()
    try {
      const select = container.querySelector<HTMLSelectElement>('.dsm-qoder-model-head .dsm-qoder-effort select')!
      const options = Array.from(select.querySelectorAll('option'))
      // 能关思考的模型不再列「跟随上游默认」：off 就是默认项，且与下面的
      // medium 不重复（用户实拍那两行看着像同一个选项写了两遍）。
      expect(options.map(o => o.value)).toEqual(['off', 'low', 'medium', 'xhigh'])
      expect(options[0]!.textContent).toBe('row.modelReasoningOff')
      expect(select.value).toBe('off')
    } finally {
      unmount()
      vi.unstubAllGlobals()
    }
  })

  it('一个下拉的三档取值分别落到 offModelKeys 与 thinkingEfforts', () => {
    const base: QoderDraft = {
      enabledModelKeys: new Set(['qwen3-coder']),
      offModelKeys: new Set(),
      supportsImages: new Set(),
      contextBudgets: {},
      thinkingEfforts: {},
    }
    // off：提供 off 档，且清掉显式档位（否则显式档位会盖过 off）。
    const off = applyThinkingMode(base, 'qwen3-coder', 'off')
    expect([...off.offModelKeys]).toEqual(['qwen3-coder'])
    expect(off.thinkingEfforts['qwen3-coder']).toBeUndefined()

    // 具体档位：记下显式选择，offModelKeys 不动（off 档仍可用，只是不默认用）。
    const low = applyThinkingMode(off, 'qwen3-coder', 'low')
    expect([...low.offModelKeys]).toEqual(['qwen3-coder'])
    expect(low.thinkingEfforts['qwen3-coder']).toBe('low')

    // 跟随上游默认：两者都清掉，否则 canDisableThinking 会让默认值仍是 off。
    const follow = applyThinkingMode(low, 'qwen3-coder', '')
    expect([...follow.offModelKeys]).toEqual([])
    expect(follow.thinkingEfforts['qwen3-coder']).toBeUndefined()

    // 原草稿不被就地修改（React state 更新依赖不可变）。
    expect([...base.offModelKeys]).toEqual([])
    expect(base.thinkingEfforts['qwen3-coder']).toBeUndefined()
  })

  it('用户启用的模型固定排在最上面，取消或新勾选时立即重排', async () => {
    const usage = usageDoc('cn')
    usage.models = [
      modelOf({ key: 'off-first', name: 'Off First' }),
      modelOf({ key: 'on-b', name: 'On B' }),
      modelOf({ key: 'off-second', name: 'Off Second' }),
      modelOf({ key: 'on-a', name: 'On A' }),
    ]
    // 保存的启用顺序与上游目录顺序相反：展示要跟随用户启用的顺序。
    usage.enabledModelKeys = ['on-a', 'on-b']
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        return { ok: true, status: 200, json: async () => usage } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root: Root = createRoot(container)
    // 必须给可写 scope：没有它复选框是 disabled，click() 不会改草图，
    // 排序断言就会对着旧状态假通过。
    await act(async () => {
      root.render(React.createElement(QoderCard, {
        t,
        view: 'page',
        settingsScope: { getSnapshot: () => ({ value: {} }), set: async () => true, subscribe: () => () => {} },
      }))
    })
    const unmount = async (): Promise<void> => {
      await act(async () => { root.unmount() })
      container.remove()
    }
    try {
      const names = (): string[] =>
        Array.from(container.querySelectorAll<HTMLElement>('.dsm-qoder-model')).map(row =>
          row.querySelector('.dsm-qoder-model-name')?.textContent?.replace(/\(\d+\.\d+x\)$/u, '') ?? '')
      expect(names()).toEqual(['On A', 'On B', 'Off First', 'Off Second'])

      const rowNamed = (name: string): HTMLElement =>
        Array.from(container.querySelectorAll<HTMLElement>('.dsm-qoder-model'))
          .find(row => (row.querySelector('.dsm-qoder-model-name')?.textContent ?? '').startsWith(name))!

      // 新勾选的未启用模型立刻加入启用组，并排到原有启用模型之后、所有未启用之前。
      await act(async () => {
        rowNamed('Off First').querySelector<HTMLInputElement>('.dsm-qoder-model-enabled input')!.click()
      })
      expect(names()).toEqual(['On A', 'On B', 'Off First', 'Off Second'])
      expect(rowNamed('Off First').classList.contains('dsm-qoder-model-disabled')).toBe(false)

      // 取消启用的模型立刻沉到未启用组，仍保持未启用模型之间的上游相对顺序。
      await act(async () => {
        rowNamed('On A').querySelector<HTMLInputElement>('.dsm-qoder-model-enabled input')!.click()
      })
      expect(names()).toEqual(['On B', 'Off First', 'Off Second', 'On A'])
      expect(rowNamed('On A').classList.contains('dsm-qoder-model-disabled')).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('模型行倍率用 workbuddy 的 (N.NNx) 形态，且不渲染模型 id 行', async () => {
    const { container, unmount } = await mountCard()
    try {
      const rates = Array.from(container.querySelectorAll('.dsm-qoder-model-name-rate')).map(el => el.textContent)
      // Two-decimal padding matters: 0.79 must not collapse to "0.8", and a
      // free model renders "(0.00x)" exactly as workbuddy spells it. The old
      // form was the localised sentence `积分 0.79x`.
      expect(rates).toEqual(['(0.79x)', '(0.00x)'])

      // The model id used to occupy its own line under the name. workbuddy's
      // row never shows it; here it survives only as the name's title tooltip.
      expect(container.querySelector('.dsm-qoder-model-id')).toBeNull()
      const first = container.querySelector('.dsm-qoder-model-name')
      expect(first!.getAttribute('title')).toBe('qwen3-coder')
    } finally {
      await unmount()
    }
  })

  it('模型行：测试按钮在头部行（带悬停提示），未测试时不渲染提示段落', async () => {
    const { container, unmount } = await mountCard()
    try {
      // workbuddy 同构：提示只作按钮 title；未探测的行没有任何探测文字。
      // 旧版把整段 probeHint 铺在每个模型行的独立 details 行里（截图里 9 行
      // 重复的同一句说明）。
      const head = container.querySelector('.dsm-qoder-model-head')
      expect(head).not.toBeNull()
      const probe = head!.querySelector('button.dsm-qoder-model-probe')
      expect(probe).not.toBeNull()
      expect(probe!.getAttribute('title')).toBe('row.probeHint')
      expect(container.querySelector('p.dsm-qoder-model-probe-result')).toBeNull()
      expect(container.textContent).not.toContain('row.probeHint')

      // 上下文档位选择器也挪进了头部行（workbuddy 的 fieldset 同位）。
      // 该 fixture 的模型无 contextTiers，picker 渲染为空 span——断言的是位置。
      // 能力注记在列表尾部出现一次。
      const notes = container.querySelectorAll('.dsm-qoder-model-capability-note')
      expect(notes).toHaveLength(1)
      expect(notes[0]!.textContent).toBe('row.modelCapabilityPending')
    } finally {
      await unmount()
    }
  })

  it('上下文档位选择器只留下拉，且档位不重复', async () => {
    // 两点都在用户实拍里暴露过：
    //  1. 标签「上下文」也被去掉——它挨着模型自己的上下文信息，下拉里的
    //     200K / 400K / 1M 已经说明在选什么。
    //  2. **档位重复**：此前额外前置了一个「原生窗口」选项，而上游的
    //     contextTiers 本身就以原生窗口开头（实测 [200000, 400000,
    //     1000000]），于是 200K 出现两次。
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        const doc = usageDoc(region) as Record<string, unknown>
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ...doc,
            // 原生窗口在档位里（上游实际形态），用来重现重复。
            models: [modelOf({ contextWindow: 262_144, contextTiers: [262_144, 524_288, 1_000_000] })],
            enabledModelKeys: ['qwen3-coder'],
          }),
        } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { container, unmount } = await mountCard()
    try {
      const picker = container.querySelector('.dsm-qoder-context-budget')
      expect(picker).not.toBeNull()
      // 没有可见标签了（无障碍名仍保留，读屏用户不能失去这一行的含义）。
      expect(picker!.textContent).not.toContain('row.contextBudget')
      expect(picker!.querySelector('select')?.getAttribute('aria-label')).toBe('row.contextBudget')

      const options = Array.from(picker!.querySelectorAll('option')).map(o => o.textContent)
      // 档位数 = 上游声明的档位数，一个不多。
      expect(options).toEqual(['262,144', '524,288', '1M'])
      // 重复项是这次回归的正题：同值只能出现一次。
      expect(new Set(options).size).toBe(options.length)

      // 样式：模型行里的选择器必须是「行内值」而非账号池的实心方块
      // （pool-num 是 13px 的框，放进 11px 的 meta/头部行会突兀——
      // 用户实拍：「这个字体样式很突兀」）。
      const select = picker!.querySelector('select')
      expect(select?.classList.contains('dsm-qoder-inline-select')).toBe(true)
      expect(select?.classList.contains('dsm-qoder-pool-num')).toBe(false)
      // 箭头由外层容器绘制（原生箭头在暗色主题下不可控）。
      expect(select?.closest('.dsm-qoder-inline')).not.toBeNull()
    } finally {
      await unmount()
    }
  })

  it('保存行与页脚：cheer 链接进 actions 行、无空错误容器、无未排版的 foot', async () => {
    const { container, unmount } = await mountCard()
    try {
      // The cheer link sits LEFT inside the model actions row, grey underlined,
      // with the star — the family pattern (workbuddy's model-actions row).
      const actions = container.querySelector('.dsm-qoder-model-actions')
      expect(actions).not.toBeNull()
      const cheer = actions!.querySelector('a.dsm-qoder-usage-cheer')
      expect(cheer).not.toBeNull()
      expect(cheer!.querySelector('.dsm-qoder-usage-cheer-star')).not.toBeNull()

      // No always-rendered empty error container: the error span exists only
      // alongside an actual error (an empty one still ate vertical space).
      expect(actions!.querySelector('.dsm-qoder-model-save-error')).toBeNull()

      // Discard is always rendered, disabled until the draft is dirty — the
      // same enabled-shape workbuddy's save row has.
      const buttons = Array.from(actions!.querySelectorAll('.dsm-qoder-model-actions-buttons button'))
      expect(buttons).toHaveLength(2)
      expect(buttons[0]!.textContent).toBe('row.discard')
      expect((buttons[0] as HTMLButtonElement).disabled).toBe(true)
      expect(buttons[1]!.textContent).toBe('row.save')

      // The old bare <footer> (class never had a CSS rule: default-blue link,
      // inert margin-left:auto) is gone, and no standing docs-hint line takes
      // its place: workbuddy's `usage-hint` appears only when it has something
      // to say (relogin needed / selection lost), never as a permanent footer.
      // (`tabHint` is a different, legitimate line — it explains the tab axis.)
      expect(container.querySelector('.dsm-qoder-foot')).toBeNull()
      const hints = Array.from(container.querySelectorAll('.dsm-qoder-usage-hint')).map(el => el.textContent ?? '')
      expect(hints).not.toContain('row.docsHint')
      expect(hints).not.toContain('')
    } finally {
      await unmount()
    }
  })

  it('卡片头部不再有账号选择器（它搬进了账号池设置区）', async () => {
    // 回归：这个下拉框原本在账号行区域，任何时候都出现——池开着时它改了不生效
    // （那时谁服务由排序决定），却长得像一个权威控件，「看着能改、其实改不了」
    // 比没有控件更糟。用户实拍 workbuddy 后要求照做：搬进账号池区块，变成
    // 「使用哪个账号」设置行，只在池确实关闭时渲染（见 pool-render.spec.tsx）。
    // 这里钉的是「头部不再有」，否则搬家会变成两处都有。
    const { container, unmount } = await mountCard()
    try {
      expect(container.querySelectorAll('.dsm-qoder-usage-select-wrap')).toHaveLength(0)
      expect(container.querySelectorAll('.dsm-qoder-usage-select')).toHaveLength(0)
    } finally {
      await unmount()
    }
  })

  it('账号行上的「重新读取账号」「移除」按钮已删除', async () => {
    // 「同名账号用 id 尾号区分」这条规则**没有消失**，它随下拉框一起搬进了
    // 账号池（`poolAccountLabel`，覆盖在 pool-render.spec.tsx）；这里只剩
    // 「账号行上这两个按钮已删除」这一半。
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        const doc = usageDoc(region) as Record<string, unknown>
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ...doc,
            accountId: 'pat-0123456789abcdef',
            accounts: [
              { id: 'pat-fedcba9876543210', accountName: 'same@example.com', source: 'vault', selected: false },
              { id: 'pat-0123456789abcdef', accountName: 'same@example.com', source: 'vault', selected: true },
            ],
          }),
        } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { container, unmount } = await mountCard()
    try {
      // 账号行里那两个按钮（重新读取账号 / 移除）已删除（用户实拍要求）：
      // 前者做的事现在自动发生、且「重新读取授权文件」的语义早已过时；后者
      // 与账号池里的「移除」语义不同（删保险库记录 vs 移出池成员），容易混淆。
      const row = container.querySelector('.dsm-qoder-usage-account-actions')
      expect(row).toBeNull()
      expect(container.textContent).not.toContain('row.accountsRescan')
      expect(container.textContent).not.toContain('row.accountRemoveShort')
    } finally {
      await unmount()
    }
  })

  it('正文首块自带顶部间距：tab 栏不顶着上面那条分隔线', async () => {
    // 用户实拍：「国际版 国内版 不要顶着上面这条线，最基本的统一样式」。
    // `.dsm-plugin-card-body` 只有 padding:0 0 8px（上内边距为 0），所以正文的
    // 首个元素必须自带顶部间距。workbuddy 的 tab 栏被 `.dsm-workbuddy-usage`
    // （padding:16px 0 4px）托住，qoder 此前把这层容器拆掉了 → 直接贴线。
    const { container, unmount } = await mountCard()
    try {
      const body = container.querySelector('.dsm-plugin-card-body')
      expect(body).not.toBeNull()
      const first = body!.firstElementChild as HTMLElement | null
      // 首个元素是那层提供顶部间距的容器，tab 栏在它里面。
      expect(first?.classList.contains('dsm-qoder-usage')).toBe(true)
      expect(body!.querySelector('.dsm-qoder-tabs')?.parentElement?.classList.contains('dsm-qoder-usage'))
        .toBe(true)
    } finally {
      await unmount()
    }
  })

  it('卡片正文不再重复额度明细（下方账号池已按账号逐行显示）', async () => {
    // 用户实拍：红框那行「附加额度 · 88 / 100」与账号池表格的「积分」列说的是
    // 同一组数字（连到期时间都一样），而池里是逐账号显示、粒度更细。
    // 但**读不到**的情况必须留下：池行只能显示一个「—」，说不出为什么，而
    // `creditsError` 只存在于这份 usage 文档里。
    const withCredits = (credits: unknown): void => {
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/plugins/dsh-connect-qoder/usage')) {
          const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
          return { ok: true, status: 200, json: async () => ({ ...usageDoc(region), ...credits as object }) } as Response
        }
        return { ok: false, status: 404, json: async () => ({}) } as Response
      }))
    }

    // ① 有额度：正文里什么都不渲染（明细在池表格）。
    withCredits({
      credits: {
        total: 92,
        expiringSoon: 0,
        nearestExpiryMs: Date.UTC(2026, 11, 31, 0, 0),
        packages: [{ packageName: 'addon', remain: 92, size: 100, monthly: false }],
      },
    })
    {
      const { container, unmount } = await mountCard()
      try {
        const text = container.textContent ?? ''
        expect(text).not.toContain('row.usageBucketAddon')
        expect(text).not.toContain('row.usageExpiresAt')
        expect(container.querySelector('.dsm-qoder-usage-progress')).toBeNull()
      } finally {
        await unmount()
      }
    }

    // ② 读不到：仍然说出来，否则用户只看到一个「—」而不知道为什么。
    withCredits({ creditsError: 'credential-rejected' })
    {
      const { container, unmount } = await mountCard()
      try {
        expect(container.textContent).toContain('row.creditsError')
      } finally {
        await unmount()
      }
    }
  })
  // ==========================================================================
  // 零凭据区域（国际版实拍「看起来就是空的」）：账号池与它的添加入口必须在。
  //
  // `renderPool` 此前第一行就是 `if (signIn?.pool === undefined) return <span />`，
  // 而 `signIn` 只在 `status === 'signed-in'` 时存在 —— 于是没有 PAT 的区域永远
  // 拿到 `signed-out`，账号池整块不渲染，连同由它渲染的「添加 PAT / 导出导入」
  // 一起消失。**最需要添加第一个账号的页面，反而没有任何添加账号的入口。**
  // 宿主侧已修好一半（signed-out 支也带 pool），这一半是客户端剩下的部分。
  // ==========================================================================
  describe('零凭据区域（signed-out）', () => {
    /** A signed-out usage document carrying a zero-account pool, as the Host now sends. */
    const signedOutDoc = (region: string): Record<string, unknown> => ({
      status: 'signed-out',
      enabled: true,
      showCreditsInMainUi: true,
      selectionExplicit: false,
      selectionLost: false,
      accounts: [],
      message: '请填写 Qoder PAT（或设置环境变量）',
      // The Host includes the pool even with zero accounts; every row would be
      // `current: false`. With no rows at all, this is the empty-pool shape.
      pool: {
        enabled: false,
        checkinSupported: true,
        targetModelSource: 'none',
        memberAccountIds: [],
        effectiveMemberAccountIds: [],
        accounts: [],
        catalog: [],
      },
    })

    const withSignedOut = (doc?: Record<string, unknown>): void => {
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/plugins/dsh-connect-qoder/usage')) {
          const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
          return { ok: true, status: 200, json: async () => doc ?? signedOutDoc(region) } as Response
        }
        return { ok: false, status: 404, json: async () => ({}) } as Response
      }))
    }

    it('账号池仍然渲染 —— 国际版零凭据时不是一片空白', async () => {
      withSignedOut()
      const { container, unmount } = await mountCard()
      try {
        // 整块账号池在。这是这次修复的全部意义。
        expect(container.querySelector('.dsm-qoder-pool')).not.toBeNull()
        expect(container.textContent).toContain('row.poolTitle')
      } finally {
        await unmount()
      }
    })

    it('「添加 PAT」入口在 —— 零账号时唯一能添加账号的地方', async () => {
      withSignedOut()
      const { container, unmount } = await mountCard()
      try {
        // 添加 PAT 由账号池设置区渲染（renderPool 的 accountTools），所以
        // 账号池一消失，这个入口就没了。这就是「没有地方添加账号」。
        expect(container.querySelector('.dsm-qoder-pool-tools')).not.toBeNull()
        expect(container.textContent).toContain('row.addAccountStart')
        // 导出 / 导入同一处，也不能一起消失。
        // 按 **aria-label** 断言：账号工具条不再自己念一遍标题（workbuddy
        // 94c339f）——「导出 / 导入账号」压在「导出」「导入」两个同名按钮上，
        // 只是把按钮重说一次。名字保留在 <section> 的 aria-label 里，属性不进
        // textContent，所以这里必须换靶子，否则删掉标题后断言会悄悄变绿。
        expect(container.querySelector('.dsm-qoder-pool-tools [aria-label="row.transferTitle"]')).not.toBeNull()
        // 而且那条标题**不在屏幕上**：两个工具条都不再自己念一遍名字。
        expect(container.querySelectorAll('.dsm-qoder-bar-label').length).toBe(0)
      } finally {
        await unmount()
      }
    })

    it('空池给出「还没有账号」的说法，而不是「成员限流/积分耗尽」', async () => {
      withSignedOut()
      const { container, unmount } = await mountCard()
      try {
        expect(container.querySelector('.dsm-qoder-pool-empty')?.textContent).toBe('row.poolEmptyHint')
        // 一个成员都还没有，就不能说成员出了问题。
        expect(container.textContent).not.toContain('row.poolNoCandidate')
      } finally {
        await unmount()
      }
    })

    it('usage 读失败（status=error）时仍不渲染空壳池', async () => {
      // error 变体根本没有 pool 字段（那份文档没读成）。渲染一个空壳只会把错误行
      // 挤到下面 —— 与 workbuddy 同规，只留错误行。
      withSignedOut({ status: 'error', message: 'HTTP 500' })
      const { container, unmount } = await mountCard()
      try {
        expect(container.textContent).toContain('HTTP 500')
        expect(container.querySelector('.dsm-qoder-pool')).toBeNull()
      } finally {
        await unmount()
      }
    })
  })
})

// ==========================================================================
// cn / global 对等：一个区域被另一个区域取消掉请求 → 那个 tab 永远空白
// ==========================================================================

/**
 * 用户实拍「国际版还是缺少账号池这些功能」。两个独立缺陷叠在一起，都只影响
 * **非 cn** 的那个 tab，所以「cn 一切正常」的观察完全查不出来：
 *
 * 1. **共享一个 AbortController**：轮询里 `for (const region of QODER_REGIONS)
 *    void refresh(region)` 背靠背连发两次，cn 的请求刚建好就被 global 那次
 *    `controllers.current?.abort()` 取消掉（反之亦然）——同一时刻只有一个区域的
 *    usage 能落地。
 * 2. **挂载时只读 `cn`**：另一个区域要等 60 秒轮询才第一次有数据，所以切过去
 *    是空白，且没有任何补读。
 *
 * 断言用的是**同一份 signed-in 文档**：若两 tab 渲染出的东西不等，问题一定在
 * 客户端的区域分发，与上游、凭据、PAT 都无关。
 */
describe('cn / global 两个 tab 的渲染对等', () => {
  /** One signed-in document, region filled in per request. */
  const signedInDoc = (region: string): Record<string, unknown> => ({
    status: 'signed-in',
    accountId: 'a1',
    accountName: 'A1',
    region,
    enabled: true,
    showCreditsInMainUi: true,
    selectionExplicit: false,
    accounts: [{ id: 'a1', accountName: 'A1', source: 'vault', selected: true }],
    models: [modelOf({ key: 'm1', name: 'M1', creditMultiplier: 0 })],
    enabledModelKeys: ['m1'],
    offModelKeys: [],
    imageModelKeys: [],
    credits: { total: 92, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true,
      checkinSupported: true,
      targetModelId: 'm1',
      targetModelSource: 'preferred',
      memberAccountIds: ['a1'],
      effectiveMemberAccountIds: ['a1'],
      accounts: [{ accountId: 'a1', accountName: 'A1', current: true, member: true, source: 'vault', credits: 92 }],
      catalog: [{ id: 'm1', name: 'M1', creditMultiplier: 0 }],
    },
  })

  /** Everything a tab shows, so a one-sided gap shows up as an unequal object. */
  const inventoryOf = (host: HTMLElement): Record<string, unknown> => ({
    pool: host.querySelector('.dsm-qoder-pool') !== null,
    poolRows: host.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)').length,
    modelRows: host.querySelectorAll('.dsm-qoder-model').length,
    checkinButton: (host.textContent ?? '').includes('row.poolCheckinAll'),
    testButton: (host.textContent ?? '').includes('row.poolTestAll'),
    addPat: (host.textContent ?? '').includes('row.addAccountStart'),
    // 导出/导入的标题只存在于 aria-label（见上一条的说明）。
    transfer: host.querySelector('.dsm-qoder-pool-tools [aria-label="row.transferTitle"]') !== null,
    checkinColumn: (host.textContent ?? '').includes('row.poolColumnCheckin'),
  })

  it('国际版 tab 与国内版 tab 渲染出完全一样的池 / 模型 / 账号工具', async () => {
    /** The abort signal per request, so the stub can honour a real cancellation. */
    const signals = new Map<string, AbortSignal | undefined>()
    // **刻意让 usage 响应有延迟**：共享一个 AbortController 的那个缺陷只在请求
    // **重叠**时才显形 —— 挂载时两个区域背靠背连发，先发的那次会被后发的
    // `abort()` 掉。零延迟的桩两者都能立刻落地，缺陷就被掩盖了（第一版测试
    // 正是这样假通过的）。真实网络有延迟，所以这里必须模拟。
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        signals.set(region, init?.signal as AbortSignal | undefined)
        await new Promise(resolve => setTimeout(resolve, 20))
        // 真实的 abort 会让 fetch 以 AbortError 拒绝；这里如实模拟，
        // 否则被取消的请求仍会「成功」，缺陷又被掩盖。
        if (signals.get(region)?.aborted === true) throw new DOMException('aborted', 'AbortError')
        return { ok: true, status: 200, json: async () => signedInDoc(region) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { container, unmount } = await mountCard()
    try {
      // 两个区域都要有数据才谈得上对等：等待挂载时的两次读取落地（含延迟）。
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)) })
      const cn = inventoryOf(container)
      // 切到国际版。切 tab 必须自己补读 —— 不许依赖「下一次轮询」。
      const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('button.dsm-qoder-tab'))
      expect(tabs).toHaveLength(2)
      await act(async () => {
        tabs[1]!.click()
        await new Promise(resolve => setTimeout(resolve, 30))
      })
      const global = inventoryOf(container)

      // 国际版一个都不少：账号池、成员行、模型行、签到、测试、添加 PAT、导出导入、签到列。
      expect(global.pool).toBe(true)
      expect(global.poolRows).toBe(1)
      expect(global.modelRows).toBe(1)
      expect(global.addPat).toBe(true)
      // 两条必须完全一致 —— 任何一侧少一样东西，这里就炸。
      expect(global).toEqual(cn)
    } finally {
      await unmount()
    }
  })

  it('一个区域的请求**不会**取消另一个区域的请求', async () => {
    // 直接钉住那条规则本身。`controllers[region].abort()` 取消的**只能是该区域
    // 上一次的请求**（同区域连续刷新只认最后一次）；若它取消的是**另一个区域**的
    // 请求，那个区域的数据永远落不了地。
    //
    // 判据：把请求按发起顺序排好，第 i 个被取消只可能是被第 i+1 个取消 ——
    // 所以「第 i 个被取消，而第 i+1 个属于别的区域」就是缺陷。
    // 注意：seq 只收**本次**挂载发起的请求 —— 断言时按发起顺序两两配对，
    // 若把别的挂载混进来，配对关系就乱了（第一版就是这么假通过的）。
    const seq: Array<{ region: string, signal: AbortSignal | undefined }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        seq.push({ region, signal: init?.signal as AbortSignal | undefined })
        // 有延迟，两个请求才会真正重叠（零延迟时缺陷被掩盖）。
        await new Promise(resolve => setTimeout(resolve, 25))
        if (init?.signal?.aborted === true) throw new DOMException('aborted', 'AbortError')
        return { ok: true, status: 200, json: async () => signedInDoc(region) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { container, unmount } = await mountCard()
    try {
      // 等待足够长，让「有延迟」的两个 usage 请求都落地（每次 25ms，加上 act 的批处理）。
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
      // 两个区域都真的读过 —— 否则下面这条断言是空转。
      expect(new Set(seq.map(r => r.region))).toEqual(new Set(['cn', 'global']))
      // 判据：对每个**被取消**的请求，它之后必须还有一个**同区域**的请求 ——
      // 那才是合法的「只认最后一次」。若它之后只有别的区域的请求，说明它是被
      // 另一个区域顶掉的（缺陷），而它自己那个区域的数据也就永远落不了地。
      const crossRegion: string[] = []
      for (let i = 0; i < seq.length; i++) {
        if (seq[i]!.signal?.aborted !== true) continue
        const laterSame = seq.slice(i + 1).some(r => r.region === seq[i]!.region)
        if (!laterSame) crossRegion.push(seq[i]!.region)
      }
      expect(crossRegion).toEqual([])
      // 两个区域最终都必须有 usage 落地。这一条才是「跨区域取消」的真实后果：
      // 被顶掉的那个区域 `usages[region]` 永远停在 undefined，圆点也就永远不画。
      // 圆点是 `<span class="dsm-qoder-tab-dot">`，只在读到文档后才画。
      expect(container.querySelectorAll('.dsm-qoder-tab-dot')).toHaveLength(2)
    } finally {
      await unmount()
    }
  })

  it('轮询同时刷新两个区域时，不会互相取消（共享 AbortController 的缺陷在此显形）', async () => {
    // 挂载那一次现在两个区域都能落地（挂载读已经修好），**共享 AbortController
    // 的缺陷要到轮询才显形**：`for (const region of QODER_REGIONS) void
    // refresh(region)` 背靠背连发两次，只有共享一个 controller 时，先发的那次
    // 才会被后发的那次取消掉。用假定时器直接推进一个轮询周期。
    //
    // 没给 settingsScope ⇒ 读不到配置 ⇒ 默认 5 分钟（1.21.0 起；此前是写死的 60s）。
    const seq: Array<{ region: string, signal: AbortSignal | undefined }> = []
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        seq.push({ region, signal: init?.signal as AbortSignal | undefined })
        await new Promise(resolve => setTimeout(resolve, 25))
        if (init?.signal?.aborted === true) throw new DOMException('aborted', 'AbortError')
        return { ok: true, status: 200, json: async () => signedInDoc(region) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { unmount } = await mountCard()
    try {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
      const beforePoll = seq.length
      expect(beforePoll).toBeGreaterThan(0)
      // 推进到下一次轮询（默认 5 分钟）：两个区域各发一次。
      await act(async () => { vi.advanceTimersByTime(300_000) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
      const poll = seq.slice(beforePoll)
      // 轮询确实同时刷新了两个区域。
      expect(new Set(poll.map(r => r.region))).toEqual(new Set(['cn', 'global']))
      // 而它们**互不取消**：跨区域被取消即为缺陷。
      const crossRegion: string[] = []
      for (let i = 0; i < poll.length; i++) {
        if (poll[i]!.signal?.aborted !== true) continue
        if (!poll.slice(i + 1).some(r => r.region === poll[i]!.region)) crossRegion.push(poll[i]!.region)
      }
      expect(crossRegion).toEqual([])
    } finally {
      vi.useRealTimers()
      await unmount()
    }
  })

  it('挂载时两个区域都被读取（而不是只读 cn）', async () => {
    const seen: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        seen.push(region)
        return { ok: true, status: 200, json: async () => signedInDoc(region) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const { unmount } = await mountCard()
    try {
      // 首次挂载就把两个区域都读了。此前只有 cn，另一个区域要等 60 秒。
      expect(seen).toContain('cn')
      expect(seen).toContain('global')
    } finally {
      await unmount()
    }
  })
})

// ==========================================================================
// 积分读数席位：卡片上的二选一控件（对齐 workbuddy issue #62）
// ==========================================================================

/**
 * 这个控件曾经完全不存在 —— 读数被**焊死**在输入框工具栏那一个席位上，而那是
 * 一个共享的 list 插槽，另一个插件停在那里就可能把读数挤没。
 *
 * 这里钉的不是「有没有渲染一个 select」，而是三件会真正骗到用户的事：
 *   1. **值来自 Host 的 usage 应答**，不是浏览器设置镜像 —— 后者在受影响的部署上
 *      从不拾取经 Host 保存端点写入的值，控件会一直显示旧席位；
 *   2. **写的是 `regions.<region>.creditPosition`**，且只动目标区域；
 *   3. **开关关掉时控件置灰**（而不是消失）—— 两个席位此时都不渲染，位置无从谈起，
 *      但「有这个选项」这件事本身不该从界面上消失。
 */
describe('积分读数席位控件', () => {
  /** Drive the card with one usage answer whose `creditPosition` we control. */
  const withPosition = (position: unknown): Record<string, unknown> => ({
    status: 'signed-in',
    accountId: 'a1',
    accountName: 'A1',
    region: 'cn',
    enabled: true,
    showCreditsInMainUi: true,
    ...position === undefined ? {} : { creditPosition: position },
    selectionExplicit: false,
    accounts: [{ id: 'a1', accountName: 'A1', source: 'settings', selected: true }],
    models: [modelOf({})],
    enabledModelKeys: ['qwen3-coder'],
    offModelKeys: [],
    imageModelKeys: [],
    // 控件由账号池的标题行渲染（`creditsSwitch` 是传给 AccountPool 的节点），
    // 没有 pool 就整段不渲染——这正是第一版用例拿到 null 的原因。
    pool: {
      enabled: false,
      checkinSupported: true,
      targetModelId: '',
      targetModelSource: 'none',
      memberAccountIds: [],
      effectiveMemberAccountIds: [],
      accounts: [],
      catalog: [],
    },
  })

  const stubUsage = (doc: (region: string) => Record<string, unknown>, record?: string[]): void => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        record?.push(region)
        return { ok: true, status: 200, json: async () => doc(region) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
  }

  it('积分那几个开关搬进「能力」栏：不在账号栏里，也不在账号池内部', async () => {
    // 1.20.0：这些开关回答的是「这个插件能替你做哪些显示上的事」，与「谁在服务、
    // 还剩多少」（账号栏）不是同一个问题；它们此前压在账号池顶上，把那张表又推
    // 下去一段。现在有自己的一栏。
    stubUsage(region => withPosition('stats'))
    const { container, unmount } = await mountCard()
    try {
      const prefs = container.querySelector('.dsm-qoder-prefs')
      expect(prefs).not.toBeNull()

      // 落在「能力」那一栏里，而不是账号栏。
      const panel = container.querySelector('#dsm-qoder-panel-capabilities')
      expect(panel, '没有 #dsm-qoder-panel-capabilities').not.toBeNull()
      expect(panel!.contains(prefs!), '开关没在能力栏里').toBe(true)
      expect(container.querySelector('#dsm-qoder-panel-accounts')!.contains(prefs!),
        '开关还留在账号栏里').toBe(false)

      // 仍然只有一份（搬动不能变成复制）。
      expect(container.querySelectorAll('.dsm-qoder-prefs')).toHaveLength(1)
      // 也不落在账号池内部（那是「重复渲染」的老坑）。
      const pool = container.querySelector('.dsm-qoder-pool')
      if (pool !== null) expect(pool.contains(prefs!)).toBe(false)
    } finally {
      await unmount()
    }
  })

  it('「能力」排在诊断之前：账号 / 模型 / 能力 / 诊断，点了才显示', async () => {
    stubUsage(region => withPosition('stats'))
    const { container, unmount } = await mountCard()
    try {
      const tabs = Array.from(container.querySelectorAll('.dsm-qoder-panels [role="tab"]'))
      // 顺序：能力在诊断**之前**（用户要求）。诊断是「贴进 issue 的那份事实」，
      // 是这一页最不常用的部分，压到最后。
      expect(tabs.map(tab => tab.id)).toEqual([
        'dsm-qoder-tab-accounts',
        'dsm-qoder-tab-models',
        'dsm-qoder-tab-capabilities',
        'dsm-qoder-tab-diag',
      ])
      // 默认不显示：能力栏不是落地点。
      const panel = container.querySelector<HTMLElement>('#dsm-qoder-panel-capabilities')!
      expect(panel.hidden).toBe(true)
      // 点第三个 tab 才翻到它，且账号栏随之隐藏。
      await act(async () => {
        (container.querySelector('#dsm-qoder-tab-capabilities') as HTMLButtonElement).click()
      })
      expect(panel.hidden).toBe(false)
      expect(container.querySelector<HTMLElement>('#dsm-qoder-panel-accounts')!.hidden).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('渲染二选一控件，值取自 Host 的 usage 应答', async () => {
    stubUsage(region => withPosition('stats'))
    const { container, unmount } = await mountCard()
    try {
      const select = container.querySelector<HTMLSelectElement>('select.dsm-qoder-credit-position')
      expect(select).not.toBeNull()
      // 关键：值来自 Host 应答。若改成读浏览器设置镜像，这里会是 composer。
      expect(select!.value).toBe('stats')
      const values = Array.from(select!.querySelectorAll('option')).map(o => o.value)
      expect(values).toEqual(['composer', 'stats'])
      // 位置控件现在是**下级一格**（用户圈出参照图要求照 dsh-connect-trae
      // 的「显示位置 [下拉]」：开关行在前，位置与它的说明缩进在后）。
      // 它不再与勾选框同一 flex 行，但必须仍与勾选框同属一个 .dsm-qoder-prefs 块。
      const row = select!.closest('.dsm-qoder-credit-position-pref')
      expect(row).not.toBeNull()
      expect(row!.closest('.dsm-qoder-prefs')).not.toBeNull()
      expect(row!.closest('.dsm-qoder-prefs'))
        .toBe(container.querySelector('.dsm-qoder-credit-toggle')!.closest('.dsm-qoder-prefs'))
    } finally {
      await unmount()
    }
  })

  it('缺席或不可识别时回落 composer（升级不移屏 / 手工改坏不至于没有值）', async () => {
    stubUsage(region => withPosition(undefined))
    const a = await mountCard()
    try {
      expect(a.container.querySelector<HTMLSelectElement>('select.dsm-qoder-credit-position')!.value).toBe('composer')
    } finally {
      await a.unmount()
    }
    stubUsage(region => withPosition('sidebar'))
    const b = await mountCard()
    try {
      expect(b.container.querySelector<HTMLSelectElement>('select.dsm-qoder-credit-position')!.value).toBe('composer')
    } finally {
      await b.unmount()
    }
  })

  it('改选席位写入 regions.<region>.creditPosition，且只动目标区域', async () => {
    // 记录 Host 保存端点收到的 payload。这是唯一能证明「写对了字段、没吃掉
    // 兄弟字段」的地方——读取端测试证明不了写入端。
    const saves: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ...withPosition('composer'),
            region,
            // global 带着自己的、不同的席位：写入若越界，下面的断言会抓到。
            ...region === 'global' ? { creditPosition: 'stats' } : {},
          }),
        } as Response
      }
      if (url.includes('/plugins/dsh-connect-qoder/__save') || url.includes('/settings')) {
        saves.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>)
        return { ok: true, status: 200, json: async () => ({ regions: { cn: { creditPosition: 'stats' } } }) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    // 必须给 scope：`changeCreditPosition` 在没有写权限时直接 return（卡片
    // 从不假装写入）。`mountCard` 不带 scope，所以这里自己挂载。
    const wrote: Record<string, unknown> = { cn: { accountId: 'a1', showCreditsInMainUi: true } }
    const settingsScope = {
      getSnapshot: () => ({ status: 'ready', value: { regions: wrote }, writable: true }),
      subscribe: () => () => {},
      set: async () => true,
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root: Root = createRoot(container)
    try {
      await act(async () => {
        root.render(React.createElement(QoderCard, { t, view: 'page', settingsScope } as any))
      })
      const select = container.querySelector<HTMLSelectElement>('select.dsm-qoder-credit-position')!
      await act(async () => {
        select.value = 'stats'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => { await Promise.resolve() })
      // Host 保存端点的 body 形状是 `{ field: 'regions', value: { <region>: <slot> } }`
      // —— 区域槽在 `value` 下，不在顶层 `regions` 下。
      const regionWrites = saves
        .filter(s => (s as { field?: unknown }).field === 'regions')
        .map(s => (s as { value?: Record<string, unknown> }).value)
        .filter((r): r is Record<string, unknown> => r !== undefined)
      expect(regionWrites.length).toBeGreaterThan(0)
      const cn = regionWrites[0]!.cn as Record<string, unknown>
      expect(cn.creditPosition).toBe('stats')
      // 兄弟字段没被这次写入吃掉。
      expect(cn.accountId).toBe('a1')
      expect(cn.showCreditsInMainUi).toBe(true)
      // 另一个区域不在这次写入里。
      expect(regionWrites[0]!.global).toBeUndefined()
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })

  it('关闭国际版开关后，勾选框立刻回读为关闭态（不能停在旧值）', async () => {
    // 用户实拍：点掉「国际版」的开关，写入其实成功了，但勾选框仍停在选中，
    // 再点一次才变——因为写成功后没有回读宿主的新值。
    let globalEnabled = true
    const saves: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/plugins/dsh-connect-qoder/usage')) {
        const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ...usageDoc(region),
            region,
            enabled: region === 'global' ? globalEnabled : true,
          }),
        } as Response
      }
      if (url.includes('/plugins/dsh-connect-qoder/__save')) {
        const payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        saves.push(payload)
        const value = payload.value as { global?: { enabled?: boolean } } | undefined
        if (typeof value?.global?.enabled === 'boolean') globalEnabled = value.global.enabled
        return { ok: true, status: 200, json: async () => ({ regions: { global: { enabled: globalEnabled } } }) } as Response
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }))
    const settingsScope = {
      getSnapshot: () => ({
        status: 'ready',
        value: { regions: { cn: { enabled: true }, global: { enabled: globalEnabled } } },
        writable: true,
      }),
      subscribe: () => () => {},
      set: async () => true,
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root: Root = createRoot(container)
    try {
      await act(async () => {
        root.render(React.createElement(QoderCard, { t, view: 'page', settingsScope } as any))
      })
      const globalToggle = Array.from(container.querySelectorAll<HTMLElement>('.dsm-qoder-region-enable'))
        .find(label => (label.textContent ?? '').includes('row.tabGlobal'))!
      const checkbox = globalToggle.querySelector<HTMLInputElement>('input[type="checkbox"]')!
      expect(checkbox.checked).toBe(true)
      await act(async () => { checkbox.click() })
      await act(async () => { await Promise.resolve() })
      const writes = saves.filter(s => s.field === 'regions')
      expect(writes.length).toBeGreaterThan(0)
      expect((writes[0]!.value as { global: { enabled: boolean } }).global.enabled).toBe(false)
      // 写成功 ≠ 界面立刻对：勾选框必须回读宿主的新值，不能等下一轮 60 秒轮询。
      expect(checkbox.checked, '国际版开关仍停在旧的选中态').toBe(false)
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })

  it('积分开关关掉时控件置灰而不是消失', async () => {
    stubUsage(region => ({ ...withPosition('composer'), showCreditsInMainUi: false }))
    const { container, unmount } = await mountCard()
    try {
      const select = container.querySelector<HTMLSelectElement>('select.dsm-qoder-credit-position')
      // 仍在 DOM 里（选项本身不该消失），但不可操作。
      expect(select).not.toBeNull()
      expect(select!.disabled).toBe(true)
    } finally {
      await unmount()
    }
  })
})

/**
 * 账号工具区：两条动作条并成一行。
 *
 * 这里钉 DOM 事实（两条 bar 仍是兄弟、三颗按钮的归属与无障碍名），排版本身由
 * 样式规则保证，见 pool-architecture 里那三条正则。
 */
describe('账号工具区：添加 PAT 与导出 / 导入共用一行', () => {
  it('两条工具条是同一容器下的兄弟，名字挂在各自的按钮组上', async () => {
    const { container, unmount } = await mountCard()
    try {
      const tools = container.querySelector('.dsm-qoder-pool-tools')
      expect(tools).not.toBeNull()
      // 壳仍留在 DOM 里（display:contents 只塌陷布局），两条工具条是兄弟节点。
      const bars = Array.from(tools!.children).filter(el => el.classList.contains('dsm-qoder-bar'))
      expect(bars.length).toBe(2)

      const groups = Array.from(tools!.querySelectorAll('.dsm-qoder-bar-actions'))
      // 名字改挂在按钮组上：壳塌陷后 <section> 的名字在部分浏览器里会从无障碍树消失。
      expect(groups.map(group => group.getAttribute('role'))).toEqual(['group', 'group'])
      expect(groups.map(group => group.getAttribute('aria-label')))
        .toEqual(['row.addAccountStart', 'row.transferTitle'])
      // 三颗按钮，DOM 顺序即视觉顺序（添加 PAT 在最左，导出、导入依次向右）。
      expect(groups.flatMap(group => Array.from(group.querySelectorAll('button')).map(b => b.textContent)))
        .toEqual(['row.addAccountStart', 'row.transferExport', 'row.transferImport'])
    } finally {
      await unmount()
    }
  })

  // 「上游报额度耗尽」通知：池关着时一次 code 110 的失败唯一可见的 UI 出口。
  // key-preserving t 让文案键以字面量出现在 DOM 里，可直接断言。
  it('usage 文档带 lastQuotaExhaustion 时渲染区域级通知，不带时什么都不画', async () => {
    const stubUsageDoc = (doc: Record<string, unknown>): void => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => doc } as Response)))
    }
    stubUsageDoc({
      ...usageDoc('cn'),
      lastQuotaExhaustion: {
        code: '110',
        message: '上游信封错误: HTTP 403 {"code":"110","message":"Billing daily count exceeded"}',
        // 用本地时间分量构造（而非带时区的 ISO 串）：通知按查看者的本地钟渲染
        // 时刻，断言写成「本地 14:32 的那种写法」才能在任何时区的 CI 上都成立。
        //
        // 注意断言的写法：它按**读者语言**算，而不是写死 '14:32'。通知此前把
        // locale 钉死成 'zh-CN'，所以写死 24 小时制反而是能过的；改成跟随读者
        // 之后（同步自 dsh-connect-trae，issue #71），英文界面显示的是 `02:32 PM`，
        // 写死的 '14:32' 就成了钉住旧行为的断言。
        atMs: new Date(2026, 9, 24, 14, 32, 0).getTime(),
      },
    })
    const { container, unmount } = await mountCard()
    try {
      const notices = container.querySelectorAll('.dsm-qoder-quota-exhausted')
      expect(notices.length).toBeGreaterThan(0)
      const text = notices[0]!.textContent ?? ''
      expect(text).toContain('row.quotaExhaustedTitle')
      expect(text).toContain('110')
      // 时刻按读者语言渲染，不钉死 24 小时制。
      expect(text).toContain(
        new Date(2026, 9, 24, 14, 32, 0).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
      )
      // 脱敏原文挂在悬停上，不占版面。
      expect(notices[0]!.getAttribute('title')).toContain('Billing daily count exceeded')
    } finally {
      await unmount()
    }

    // 不带字段（上游从没说过）→ 一条通知都没有。
    stubUsageDoc(usageDoc('cn'))
    const plain = await mountCard()
    try {
      expect(plain.container.querySelector('.dsm-qoder-quota-exhausted')).toBeNull()
    } finally {
      await plain.unmount()
    }
  })
})

/**
 * 「配额耗尽」通知的时刻按**读者**语言渲染。
 *
 * 同步自 dsh-connect-trae（issue #71）：这条通知此前把 locale 钉死成 `'zh-CN'`，
 * 于是英文界面印的是中文习惯的 `14:32`，而不是 `02:32 PM`。
 *
 * 这一处是**内联**的 `toLocaleTimeString`（不在 `formatClock` 里），所以上面那条
 * 「`formatClock` 不得钉死 locale」的源码级守卫**覆盖不到它**——需要单独一条。
 */
describe('配额耗尽通知的时刻跟随读者语言', () => {
  it('不为这条通知钉死 locale', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'client', 'QoderCard.tsx'),
      'utf8',
    )
    expect(
      source.includes("'zh-CN'"),
      "QoderCard.tsx 仍钉死了 locale —— 通知里的时刻必须按读者语言渲染",
    ).toBe(false)
  })
})

describe('内嵌详情页的区域启用栏', () => {
  it('顶行左侧区域切换、右侧启用开关同排，不重复两个启用选框', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(React.createElement(QoderCard, { t, view: 'page', surface: 'embedded' }))
      })
      expect(container.querySelector('.dsm-qoder-region-enables')).toBeNull()
      const row = container.querySelector('.dsm-qoder-embedded-region-row')
      expect(row).not.toBeNull()
      expect(row!.querySelector('.dsm-qoder-tabs')).not.toBeNull()
      const bar = container.querySelector('.dsm-qoder-region-enable-bar')
      expect(bar).not.toBeNull()
      expect(row!.contains(bar)).toBe(true)
      expect(bar!.querySelector('.dsm-qoder-region-enable-bar-label')?.textContent).toBe('row.regionEnableShort')
      expect(bar!.querySelector('.dsm-qoder-region-enable-bar-state')).toBeNull()
      expect(bar!.querySelectorAll('input[type="checkbox"]')).toHaveLength(1)
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })
})

describe('内嵌详情页：按区域隔离在途弹窗', () => {
  it('切换区域时关闭另一区域打开的「+ 添加 PAT」弹窗', async () => {
    const withPool = (region: string): Record<string, unknown> => ({
      ...usageDoc(region),
      pool: {
        enabled: true,
        checkinSupported: true,
        targetModelSource: 'preferred',
        memberAccountIds: ['a1'],
        effectiveMemberAccountIds: ['a1'],
        accounts: [{ accountId: 'a1', accountName: 'A1', current: true, member: true, credits: 100 }],
        catalog: [],
      },
    })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
      return { ok: true, status: 200, json: async () => withPool(region) } as Response
    }))
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(React.createElement(QoderCard, { t, view: 'page', surface: 'embedded' }))
      })
      const addBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find(b => b.textContent?.includes('row.addAccountStart'))!
      expect(addBtn).not.toBeNull()
      await act(async () => { addBtn.click() })
      expect(document.body.querySelector('.dsm-qoder-addpat-portal')).not.toBeNull()
      const globalTab = Array.from(container.querySelectorAll<HTMLButtonElement>('button.dsm-qoder-tab'))
        .find(b => b.textContent?.includes('row.tabGlobal'))!
      await act(async () => { globalTab.click() })
      expect(document.body.querySelector('.dsm-qoder-addpat-portal')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })

  it('切区再切回不丢失账号池未保存草稿（key 只加在工具组件上，不在 AccountPool 上）', async () => {
    const withPool = (region: string): Record<string, unknown> => ({
      ...usageDoc(region),
      pool: {
        enabled: false,
        checkinSupported: true,
        targetModelSource: 'preferred',
        memberAccountIds: ['a1', 'a2'],
        effectiveMemberAccountIds: ['a1', 'a2'],
        accounts: [
          { accountId: 'a1', accountName: 'A1', current: true, member: true, credits: 100 },
          { accountId: 'a2', accountName: 'A2', current: false, member: true, credits: 100 },
        ],
        catalog: [],
      },
    })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const region = new URL(url, 'http://localhost').searchParams.get('region') ?? 'cn'
      return { ok: true, status: 200, json: async () => withPool(region) } as Response
    }))
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(React.createElement(QoderCard, {
          t,
          view: 'page',
          surface: 'embedded',
          settingsScope: {
            getSnapshot: () => ({ value: {} }),
            set: async () => true,
            subscribe: () => () => {},
          },
        }))
      })
      const down = container.querySelectorAll<HTMLButtonElement>('.dsm-qoder-pool-move-btn')[1]!
      await act(async () => { down.click() })
      expect(container.querySelector('.dsm-qoder-pool-save-bar')?.getAttribute('data-dirty')).toBe('true')
      const tab = (key: string): HTMLButtonElement => Array.from(container.querySelectorAll<HTMLButtonElement>('button.dsm-qoder-tab'))
        .find(b => b.textContent?.includes(key))!
      await act(async () => { tab('row.tabGlobal').click() })
      await act(async () => { tab('row.tabCn').click() })
      expect(container.querySelector('.dsm-qoder-pool-save-bar')?.getAttribute('data-dirty')).toBe('true')
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })
})
