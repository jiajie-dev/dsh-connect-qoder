// @vitest-environment jsdom
/**
 * AccountPool 的结构性回归测试（0.4.x 对齐 workbuddy 后的单表结构）。
 *
 * 这组断言盯的是合并重排本身：成员资格复选框、状态点、当前/成员标签、
 * 积分与临期高亮、区块顺序（settings 在表后、regionNote 在尾部）。这些
 * 都曾经（或容易）在「双表拆写」结构里漏掉——host 侧测试从不执行组件，
 * 只有真挂载才能防住结构漂移。
 */
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountPool } from '../src/client/AccountPool.tsx'


declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** Key-preserving translator: a wrong key shows up as the literal key text. */
const t: any = (key: string, params?: Record<string, unknown>): string => {
  if (params === undefined || params === null) return key
  return [key, ...Object.entries(params).map(([k, v]) => `${k}=${String(v)}`)].join('|')
}

/** A minimal writable settings scope (the pool edits need one). */
const scope = { getSnapshot: () => ({ value: {} }), set: async () => true }

/** 只看真正的业务请求，忽略活动记录读写的附带请求。 */
function actionCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url)).filter(url => !url.includes('action=activity'))
}

/** A pool with two members: one serving+probed, one excluded. */
function poolFixture(): Record<string, unknown> {
  return {
    enabled: true,
    targetModelId: 'qwen3-coder',
    targetModelSource: 'preferred',
    checkinSupported: true,
    memberAccountIds: ['a1', 'a2'],
    effectiveMemberAccountIds: ['a1', 'a2'],
    catalog: [{ id: 'qwen3-coder', name: 'Qwen3 Coder', creditMultiplier: 0.79, contextWindow: 262_144 }],
    accounts: [
      {
        accountId: 'a1',
        accountName: 'Alpha',
        current: true,
        member: true,
        // 只有 vault 的凭据能在这里删；settings/env 的 PAT 由插件之外管理。
        source: 'vault',
        credits: 1200,
        expiringSoon: 300,
        nearestExpiryMs: Date.now() + 86_400_000,
        probe: { outcome: 'ok', atMs: Date.now() - 60_000, source: 'test-batch' },
      },
      {
        accountId: 'a2',
        accountName: 'Beta',
        current: false,
        member: true,
        source: 'vault',
        credits: 0,
        excludedBy: 'out-of-credit',
        probe: { outcome: 'out-of-credit', atMs: Date.now() - 120_000, source: 'live-request' },
      },
    ],
  }
}

async function mountPool(overrides: Record<string, unknown> = {}): Promise<{ container: HTMLDivElement, unmount: () => Promise<void> }> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(AccountPool as any, {
      t,
      region: 'cn',
      pool: poolFixture(),
      settingsScope: scope,
      canWrite: true,
      ...overrides,
    }))
  })
  return {
    container,
    async unmount() {
      await act(async () => { root.unmount() })
      container.remove()
    },
  }
}

/**
 * 批量动作的 fetch 替身：POST（真正的动作）挂起，等测试调用 `hold.release`；
 * GET（进度轮询）立刻回「还没有处理完的行」。
 *
 * 两者必须分开。进度轮询是批量在飞期间每秒一次的读，替身若把同一个挂起的
 * promise 也发给它，`release` 就会指到**轮询**那一次上——POST 永远不返回，
 * 批量永远「在飞」，测试测到的就不是它以为的东西（首轮三处失败的真正原因）。
 */
function batchFetchMock(hold: { release?: (value: Response) => void }): void {
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('action=activity')) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ action: 'activity', ok: true }) } as Response)
    }
    if (init?.method !== 'POST') {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ action: 'progress' }) } as Response)
    }
    return new Promise<Response>(resolve => { hold.release = resolve })
  }))
}

describe('AccountPool render（workbuddy 单表同构）', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('勾选列的表头复选框全选/全不选，不再需要那两个按钮', async () => {
    // 用户要求：全选/全不选按钮去掉，勾选框独占一列，表头放一个三态复选框。
    const { container, unmount } = await mountPool()
    try {
      const head = container.querySelector<HTMLInputElement>('.dsm-qoder-pool-head-check input[type="checkbox"]')!
      const boxes = Array.from(container.querySelectorAll<HTMLInputElement>('.dsm-qoder-pool-check input[type="checkbox"]'))
      expect(head).not.toBeNull()
      expect(boxes).toHaveLength(2)
      expect(container.querySelector('.dsm-qoder-pool-members-actions button')).toBeNull()
      expect(container.textContent).not.toContain('row.poolSelectAll')
      expect(container.textContent).not.toContain('row.poolSelectNone')

      // 夹具默认全选 → 复选框勾上、无半选。
      expect(head.checked).toBe(true)
      expect(head.indeterminate).toBe(false)
      // 点一下变成全不选：两行都取消。
      await act(async () => { head.click() })
      expect(Array.from(container.querySelectorAll<HTMLInputElement>('.dsm-qoder-pool-check input[type="checkbox"]')).some(b => b.checked)).toBe(false)
      // 手动勾回一个 → 表头进入半选态，由 effect 同步 indeterminate。
      await act(async () => {
        const first = container.querySelector<HTMLInputElement>('.dsm-qoder-pool-check input[type="checkbox"]')!
        first.click()
      })
      expect(head.indeterminate).toBe(true)
      // 再点表头 → 全选。
      await act(async () => { head.click() })
      expect(Array.from(container.querySelectorAll<HTMLInputElement>('.dsm-qoder-pool-check input[type="checkbox"]')).every(b => b.checked)).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('只有一张成员表：复选框、名字、标签与积分同处一行', async () => {
    const { container, unmount } = await mountPool()
    try {
      // 单表：整池只有一张 pool-table，且它在 members 区块里。
      const tables = container.querySelectorAll('.dsm-qoder-pool-table')
      expect(tables).toHaveLength(1)
      expect(container.querySelector('.dsm-qoder-pool-members .dsm-qoder-pool-table')).not.toBeNull()

      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      expect(rows).toHaveLength(2)
      for (const row of rows) {
        // 成员资格复选框必须在行内（双表时代的成员表已合并回来）。
        // 状态点已去掉：状态列「✓可用 / 原因」已完整表达，点只是重复信息。
        expect(row.querySelector('.dsm-qoder-pool-check input[type="checkbox"]')).not.toBeNull()
        expect(row.querySelector('.dsm-qoder-usage-dot')).toBeNull()
      }

      // 当前计费账号在表外用标题芯片与账号名说出；表内只保留整行高亮与左缘蓝条，
      // 不再在名字后重复第三枚「当前使用」标签。
      const first = rows[0]!
      expect(first.classList.contains('dsm-qoder-pool-row-current')).toBe(true)
      expect(first.querySelector('.dsm-qoder-pool-current-tag')).toBeNull()
      // 成员资格只给**不在池里**的行写一句话：勾选框已勾、行底色已标出的成员
      // 行再写「已在池中」是同一件事说第三遍（94c339f 判据）。
      expect(first.querySelector('.dsm-qoder-pool-member')).toBeNull()
      expect(first.querySelector('.dsm-qoder-pool-not-member')).toBeNull()

      // 积分列只剩数字：临期高亮那一句已按用户要求移除（行里不再出现到期时刻，
      // 见下面那条专门的用例）。
      const credits = first.querySelector('.dsm-qoder-pool-credits')
      expect(credits?.textContent).toBe('1200')

      // 状态列只显示结论。用户实拍「✓ 可用 · 5 天前」里的「5 天前」读起来像
      // 结果已过期，与「可用」自相矛盾；来源与测量时刻移到 title 悬停。
      expect(first.textContent).not.toContain('row.poolTestedAt')
      expect(first.querySelector('.dsm-qoder-pool-probe-prov')).toBeNull()
      const probeMain = first.querySelector('.dsm-qoder-pool-probe-main')?.textContent ?? ''
      expect(probeMain).toBe('row.probeOk')
      expect(probeMain).not.toMatch(/row\.poolProbe(JustNow|MinutesAgo|HoursAgo|DaysAgo)/)
      const probeTitle = first.querySelector('.dsm-qoder-pool-probe')?.getAttribute('title') ?? ''
      expect(probeTitle).toContain('row.poolProbeTooltip')
      expect(probeTitle).toContain('row.poolProbeSourceTest')
      expect(probeTitle).toContain('row.poolProbeMinutesAgo')
      expect(rows[1]!.querySelector('.dsm-qoder-pool-excluded')).not.toBeNull()
    } finally {
      await unmount()
    }
  })

  it('是真 HTML 表格：thead/th 与 tbody/td 一一对应，列宽由 colgroup 定', async () => {
    const { container, unmount } = await mountPool()
    try {
      const table = container.querySelector('table.dsm-qoder-pool-table')!
      expect(table).not.toBeNull()
      expect(table.querySelector('colgroup col')).not.toBeNull()
      const head = table.querySelector('thead tr.dsm-qoder-pool-row-head')!
      const heads = Array.from(head.querySelectorAll(':scope > th'))
      expect(heads).toHaveLength(6)
      const rows = Array.from(table.querySelectorAll('tbody > tr'))
      expect(rows).toHaveLength(2)
      for (const row of rows) {
        expect(Array.from(row.querySelectorAll(':scope > td'))).toHaveLength(6)
      }
      expect(table.querySelector('.dsm-qoder-pool-row-toggle')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('行里只留积分数字，到期时刻两句都不再渲染', async () => {
    // 用户第三次实拍：这一行原来是「三行」——名字行 / 积分·到期行 / 状态行，而
    // 到期那两句（「最早一批签到积分约…到期」「套餐…到期」）把第二行独占，行高
    // 因此多出一整行。要求是「第二行的信息不要了」。
    //
    // 所以 now：数字留在第一行最右，到期两句**彻底不渲染**（连悬停提示也不留，
    // 这是明确选的：界面上再也看不到到期时刻）。
    const fixture = poolFixture()
    const accounts = fixture['accounts'] as Record<string, unknown>[]
    accounts[0] = {
      ...accounts[0],
      planExpiresAtMs: Date.now() + 14 * 86_400_000,
      nearestExpiryMs: Date.now() + 86_400_000,
      expiringSoon: 300,
    }
    const { container, unmount } = await mountPool({ pool: fixture })
    try {
      const first = container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')[0]!
      // 数字还在。
      expect(first.querySelector('.dsm-qoder-pool-credits')?.textContent).toContain('1200')
      // 到期那两句一个都不该出现 —— 不是「换个位置」，是完全不渲染。
      expect(first.textContent).not.toContain('row.poolCreditSoon')
      expect(first.textContent).not.toContain('row.poolCreditNearest')
      expect(first.textContent).not.toContain('row.poolPlanExpires')
      // 连元素都不存在（防止有人把文案藏进 title）。
      expect(first.querySelector('.dsm-qoder-pool-soon')).toBeNull()
      expect(first.querySelector('.dsm-qoder-pool-soon-plain')).toBeNull()
      expect(first.querySelector('.dsm-qoder-pool-plan')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('五格都是行级子项：积分独立成格，操作格独立成格', async () => {
    // 归属对了 CSS 才能把五格排成两行/五列。此前积分嵌在账号格里，表头五列
    // 对数据四格，展开后整行错位；现在两者都是行的直接子项。
    const { container, unmount } = await mountPool()
    try {
      const first = container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')[0]!
      const credits = first.querySelector(':scope > .dsm-qoder-pool-credits')
      const actions = first.querySelector(':scope > .dsm-qoder-pool-row-actions')
      expect(credits, '积分不是行级独立格').not.toBeNull()
      expect(actions, '操作按钮不是行的直接子项').not.toBeNull()
      expect(first.querySelector('.dsm-qoder-pool-account > .dsm-qoder-pool-credits')).toBeNull()
      expect(first.querySelector('.dsm-qoder-pool-account-line .dsm-qoder-pool-row-actions')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('区块顺序：表 → 目标告警 → settings（含来源行）→ regionNote → 日志', async () => {
    const { container, unmount } = await mountPool()
    try {
      // 设置区外壳（标题 + 脏标记 + 说明行）与 workbuddy 同构；双表结构已拆除，
      // 整池只有一张成员表。
      expect(container.querySelector('.dsm-qoder-pool-settings-wrap')).not.toBeNull()
      expect(container.querySelectorAll('.dsm-qoder-pool-table')).toHaveLength(1)
      // 「更多设置」标题与那句说明已删除（1.20.0，用户实拍）：设置区只剩那两行设置。
      expect(container.querySelector('.dsm-qoder-pool-settings-wrap .dsm-qoder-pool-card-title')).toBeNull()

      // 目标模型来源一句话出现在目标设置里。
      // 排除模式条：它复用了同一个带框类（见下方「保存行」那条的说明）。
      const settings = container.querySelector('.dsm-qoder-pool-settings:not(.dsm-qoder-pool-modebar)')
      expect(settings).not.toBeNull()
      expect(settings!.textContent).toContain('row.poolTargetCurrentPreferred')

      // 区域独立性那句话**不再**出现在池区（tab 栏下方已经说过，用户实拍
      // 「都重复了」）；区块顺序仍是 表 → settings → 日志。
      const text = container.textContent ?? ''
      const settingsAt = text.indexOf('row.poolTargetLabel')
      const logAt = text.indexOf('row.poolLogTitle')
      expect(settingsAt).toBeGreaterThan(-1)
      expect(logAt).toBeGreaterThan(settingsAt)
      expect(text).not.toContain('row.poolRegionNote')

      // 成员表在 settings 之前。
      const tableAt = text.indexOf('row.poolColumnAccount')
      expect(tableAt).toBeGreaterThan(-1)
      expect(tableAt).toBeLessThan(settingsAt)
    } finally {
      await unmount()
    }
  })

  it('保存行在设置卡片之外（不在带边框的圆角框里）', async () => {
    // 回归：保存行曾被放进 dsm-qoder-pool-settings（那张 overflow:hidden 的
    // 带边框卡片）内部——左端的仓库链接于是紧贴边框，而上方的「启用账号池」
    // 内缩 14px，同一条左对齐线断成两截（用户实拍：「还是不对」）。
    // workbuddy 里它是那张卡片的**兄弟**。
    const { container, unmount } = await mountPool()
    try {
      // 模式条刻意复用了 `.dsm-qoder-pool-settings` 的带框样式（它就是这个
      // 形状），所以这里必须排除它——否则 `card` 会命中页面顶部的模式条。
      const card = container.querySelector('.dsm-qoder-pool-settings:not(.dsm-qoder-pool-modebar)')
      const bar = container.querySelector('.dsm-qoder-pool-save-bar')
      expect(card).not.toBeNull()
      expect(bar).not.toBeNull()
      // 不在卡片里。
      expect(card!.contains(bar!)).toBe(false)
      // 仍在设置区外壳里，且紧随卡片之后。
      const wrap = container.querySelector('.dsm-qoder-pool-settings-wrap')
      expect(wrap!.contains(bar!)).toBe(true)
      expect(card!.nextElementSibling).toBe(bar)
    } finally {
      await unmount()
    }
  })

  it('账号工具在「更多设置」标题之上、说明行之前', async () => {
    const tools = React.createElement('span', { className: 'test-tool' }, 'TOOL')
    const { container, unmount } = await mountPool({ accountTools: tools })
    try {
      const box = container.querySelector('.dsm-qoder-pool-tools')
      expect(box).not.toBeNull()
      expect(box!.querySelector('.test-tool')?.textContent).toBe('TOOL')
      expect((container.querySelector('colgroup col') as HTMLTableColElement).style.width).toMatch(/px$/)
      // 位置：账号工具虚线框**在设置区之上**（94c339f 的判据只剩位置这一半——
      // 「更多设置」标题与那句说明在 1.20.0 已删除，所以现在没有标题可作参照）。
      // 判据不变：框里是立即生效的动作，框外是要保存的偏好。
      // 用 class 属性起点定位，避免撞上 styles.ts 里同名片段被一起序列化的情形。
      const html = container.innerHTML
      const toolsAt = html.indexOf('class="dsm-qoder-pool-tools"')
      const settingsAt = html.indexOf('class="dsm-qoder-pool-set"')
      expect(toolsAt).toBeGreaterThan(-1)
      expect(settingsAt).toBeGreaterThan(-1)
      expect(toolsAt).toBeLessThan(settingsAt)
    } finally {
      await unmount()
    }
  })

  it('没有传入工具时不渲染空虚线框', async () => {
    const { container, unmount } = await mountPool()
    try {
      expect(container.querySelector('.dsm-qoder-pool-tools')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('内嵌形态：当前使用移到账号行，标题行右侧放账号工具下拉', async () => {
    const tools = React.createElement('span', { className: 'test-tool' }, 'TOOL')
    const { container, unmount } = await mountPool({ embedded: true, accountTools: tools })
    try {
      expect(container.querySelector('colgroup')).toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-head .dsm-qoder-pool-current-badge')).toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-row-current .dsm-qoder-pool-current-tag')?.textContent).toBe('row.poolCurrentBadge')
      expect(container.querySelector('.dsm-qoder-pool-modebar .dsm-qoder-pool-modebar-state')).not.toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-tools')).toBeNull()
      const trigger = container.querySelector('.dsm-qoder-pool-head .dsm-qoder-pool-tools-trigger')
      expect(trigger).not.toBeNull()
      expect(trigger!.textContent).toBe('⋯')
      expect(trigger!.getAttribute('aria-label')).toBe('row.poolAccountActions')
      expect(container.querySelector('.dsm-qoder-pool-tools-pop')).toBeNull()
      await act(async () => { (trigger as HTMLButtonElement).click() })
      expect(container.querySelector('.dsm-qoder-pool-tools-pop .test-tool')?.textContent).toBe('TOOL')
    } finally {
      await unmount()
    }
  })

  it('内嵌形态：标题栏右侧「+ 添加 PAT」常驻，⋯ 只放导入/导出；已选计数在批量按钮行右侧', async () => {
    const addPat = React.createElement('button', { className: 'test-addpat' }, '+ row.addAccountStart')
    const transfer = React.createElement('span', { className: 'test-transfer' }, 'TRANSFER')
    const { container, unmount } = await mountPool({
      embedded: true,
      accountTools: React.createElement(React.Fragment, null, addPat, transfer),
      addAccountTool: addPat,
      moreAccountTools: transfer,
    })
    try {
      const actions = container.querySelector('.dsm-qoder-pool-head-actions')!
      expect(actions.querySelector('.test-addpat')).not.toBeNull()
      expect(actions.querySelector('.dsm-qoder-pool-tools-trigger')).not.toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-members-actions')?.textContent)
        .toContain('row.poolSelectedCount')
      await act(async () => {
        (actions.querySelector('.dsm-qoder-pool-tools-trigger') as HTMLButtonElement).click()
      })
      expect(container.querySelector('.dsm-qoder-pool-tools-pop .test-transfer')).not.toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-tools-pop .test-addpat')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('内嵌形态：模式状态是纯文字 Chip，状态列用色点替代勾号', async () => {
    const { container, unmount } = await mountPool({ embedded: true })
    try {
      const chip = container.querySelector('.dsm-qoder-pool-modebar-state')!
      expect(chip.querySelector('.dsm-qoder-pool-modebar-state-dot')).toBeNull()
      expect(chip.textContent).toBe('row.poolModeAuto')
      const probe = container.querySelector('.dsm-qoder-pool-probe-main')!
      expect(probe.classList.contains('dsm-qoder-pool-probe-ok')).toBe(true)
      expect(probe.querySelector('.dsm-qoder-pool-status-dot')).not.toBeNull()
      expect(probe.textContent).not.toContain('✓')
    } finally {
      await unmount()
    }
  })

  it('账号行积分可点开明细弹窗：按到期排序、显示到期时刻，Esc 关闭并归还焦点', async () => {
    const base = (poolFixture().accounts as Array<Record<string, unknown>>)[0]!
    const account = {
      ...base,
      dedicated: [
        { id: 'late', title: { zh: '晚包' }, remaining: 20, expiresAtMs: Date.UTC(2027, 5, 1) },
        { id: 'early', title: { zh: '早包' }, remaining: 100, expiresAtMs: Date.UTC(2027, 0, 1) },
        { id: 'unknown', title: { zh: '无额度包' }, expiresAtMs: Date.UTC(2027, 2, 1) },
      ],
    }
    const { container, unmount } = await mountPool({
      pool: { ...poolFixture(), accounts: [account, (poolFixture().accounts as Array<Record<string, unknown>>)[1]!] },
    })
    try {
      const btn = container.querySelector<HTMLButtonElement>('.dsm-qoder-pool-credits-btn')!
      expect(btn).not.toBeNull()
      expect(btn.textContent).toBe('1200')
      btn.focus()
      await act(async () => { btn.click() })
      const pop = document.body.querySelector('.dsm-qoder-credits-popover')!
      expect(pop).not.toBeNull()
      const rows = Array.from(pop.querySelectorAll('.dsm-qoder-credits-popover-row'))
      expect(rows.map(r => r.textContent)).toEqual([
        expect.stringContaining('早包'),
        expect.stringContaining('无额度包'),
        expect.stringContaining('晚包'),
      ])
      expect(rows[1]!.textContent).toContain('—')
      expect(pop.textContent).toContain('row.poolCreditsDetailExpires')
      expect(document.activeElement).not.toBe(document.body)
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(document.body.querySelector('.dsm-qoder-credits-popover')).toBeNull()
      expect(document.activeElement).toBe(btn)
      // 无专属包的账号仍是纯数字，不弹空窗。
      expect(container.querySelectorAll('.dsm-qoder-pool-credits-btn')).toHaveLength(1)
    } finally {
      await unmount()
    }
  })

  it('内嵌形态：删除确认用锚定浮层，行内按钮不替换、不变宽', async () => {
    const { container, unmount } = await mountPool({ embedded: true })
    try {
      const first = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')!
      const deleteBtn = first.querySelector('.dsm-qoder-pool-delete-btn') as HTMLButtonElement
      expect(document.body.querySelector('.dsm-qoder-delete-confirm')).toBeNull()
      await act(async () => { deleteBtn.click() })
      // 按钮仍在原位，行内确认条不出现；确认浮层 portal 到 body。
      expect(first.querySelector('.dsm-qoder-pool-delete-btn')?.textContent).toBe('row.poolRowDelete')
      expect(first.querySelector('.dsm-qoder-pool-confirm')).toBeNull()
      const pop = document.body.querySelector('.dsm-qoder-delete-confirm')
      expect(pop).not.toBeNull()
      expect(pop!.textContent).toContain('row.poolDeleteConfirm')
      const cancel = Array.from(pop!.querySelectorAll('button')).find(b => b.textContent === 'row.poolDeleteCancel') as HTMLButtonElement
      await act(async () => { cancel.click() })
      expect(document.body.querySelector('.dsm-qoder-delete-confirm')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('签到列与「一键签到」按钮随 checkinSupported 出现/消失', async () => {
    // Qoder **确实有**每日签到（用户指出后实测确认：sash 的 campaigns 活动）。
    // 此前 checkinSupported 写死 false，整个签到列与按钮都不存在。
    {
      const { container, unmount } = await mountPool()
      try {
        expect(container.querySelector('.dsm-qoder-pool-table')?.className)
          .toContain('dsm-qoder-pool-table-checkin')
        // 6 格：勾选 / 账号 / 积分 / 状态 / 签到 / 操作（末格是空表头，只有按钮）。
        // 中间一版曾把操作列删掉（按钮那时住在名字行里），现在按钮回到行级、
        // 宽屏仍是独立一格，所以空表头也要回来。
        expect(container.querySelectorAll('.dsm-qoder-pool-row-head > th')).toHaveLength(6)
        expect(container.textContent).toContain('row.poolColumnCheckin')
        // 「一键签到」按钮（primary）在批量动作里排最前。
        expect(container.textContent).toContain('row.poolCheckinAll')
      } finally {
        await unmount()
      }
    }
    // 区域不支持签到时：列与按钮都不该出现（空列会暗示「状态存在，只是未知」）。
    {
      const { container, unmount } = await mountPool({
        pool: { ...poolFixture(), checkinSupported: false },
      })
      try {
        expect(container.querySelector('.dsm-qoder-pool-table')?.className)
          .not.toContain('dsm-qoder-pool-table-checkin')
        expect(container.querySelectorAll('.dsm-qoder-pool-row-head > th')).toHaveLength(5)
        expect(container.textContent).not.toContain('row.poolCheckinAll')
      } finally {
        await unmount()
      }
    }
  })

  it('签到单元格按日历日分态：今日已签 / 可签到 / 未知（没读到不能说「未签到」）', async () => {
    // 「未知」很重要：账号还没被读过时说「未签到」，会与用户刚亲眼看到的领取
    // 结果矛盾。固定到今日 10:30（UTC+8），断言不随真实时间飘。
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(Date.parse('2026-12-30T02:30:00Z'))
    const withState = async (checkedInToday: boolean | undefined): Promise<string> => {
      const base = (poolFixture().accounts as Array<Record<string, unknown>>)[0]!
      const account = { ...base, ...(checkedInToday === undefined ? {} : { checkedInToday }) }
      const { container, unmount } = await mountPool({
        pool: { ...poolFixture(), accounts: [account] },
      })
      try {
        return container.querySelector('.dsm-qoder-pool-checkin')?.textContent ?? ''
      } finally {
        await unmount()
      }
    }
    try {
      expect(await withState(true)).toContain('row.poolCheckedInToday')
      expect(await withState(false)).toContain('row.poolCheckinAvailable')
      expect(await withState(undefined)).toContain('row.poolCheckinUnknown')
    } finally {
      vi.useRealTimers()
    }
  })

  it('签到格区分「无活动（无法签到）」与「签到失败」，不把前者说成失败', async () => {
    const cases = [
      ['上游今日没有下发可领取的签到活动', 'row.poolCheckinNoActivity', 'row.poolAutoCheckinLastResult'],
      ['HTTP 503 upstream down', 'row.poolCheckinFailed', 'row.poolAutoCheckinFailed'],
    ] as const
    for (const [message, cellKey, barKey] of cases) {
      const { container, unmount } = await mountPool({
        pool: {
          ...poolFixture(),
          autoCheckin: true,
          autoCheckinToday: { done: 0, total: 2, pending: 2, lastError: message },
        },
      })
      try {
        const cell = container.querySelector('.dsm-qoder-pool-checkin')!
        expect(cell.textContent).toContain(cellKey)
        expect(cell.querySelector('span')?.getAttribute('title')).toBe(message)
        expect(container.textContent).toContain(barKey)
      } finally {
        await unmount()
      }
    }
  })

  it('账号池不再接收积分开关：它已上移到卡片正文、账号池之上', async () => {
    // 它搬过好几次家：卡片正文独占一行 → 挤在 <h3>账号池</h3> 后面 → 设置区顶部
    // → 现在是**卡片正文里、账号池之上**（用户实拍：「这段内容移动到账号池上面」）。
    // 因此账号池这一层不再有安置它的职责：既没有 props，设置区里也不该冒出
    // `.dsm-qoder-prefs`——否则同一块会渲染两次。
    const { container, unmount } = await mountPool()
    try {
      expect(container.querySelector('.dsm-qoder-prefs')).toBeNull()
      // 设置区仍是「标题 → 账号工具虚线框（若有）→ 说明行 → 设置卡片」。
      const wrap = container.querySelector('.dsm-qoder-pool-settings-wrap')
      expect(wrap).not.toBeNull()
      // 设置区既没有页面级标题行，也没有 h4 小标题（1.20.0 起整块删除）。
      expect(wrap!.querySelector('.dsm-qoder-pool-head')).toBeNull()
      expect(wrap!.querySelector('.dsm-qoder-pool-card-head')).toBeNull()
      // 芯片仍靠 CSS 的 margin-left:auto 靠右，而不是靠 space-between 容器。
      expect(container.querySelector('.dsm-qoder-pool-head-right')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('幽灵成员不再有提示行，而是静默把名单收敛后写回', async () => {
    // 回归（用户实拍）：「有 2 个已保存的账号当前没有可用的 PAT，因此不计入、
    // 也不会被使用。再保存一次即可移除它们。」——删掉 PAT 是用户已经做过的动作，
    // 名单不随 vault 收缩是插件的内部记账问题，不该要求用户回来点保存；而且
    // 批量测试还会遍历这些空壳（白跑一轮）。
    const saved: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/__save') || url.includes('save')) {
        saved.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>)
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response
    }))
    // 名单里有 a1/a2（存在）与两个已被删除凭据的幽灵 id。
    const pool = { ...poolFixture(), memberAccountIds: ['a1', 'a2', 'pat-dead0001', 'pat-dead0002'] }
    const { container, unmount } = await mountPool({ pool })
    try {
      // 不再出现那句提示（文案键已删除，重新引入会渲染成字面量而被捕获）。
      expect(container.textContent).not.toContain('row.poolGhostMembers')
      // 表里只列真实存在的两个账号（行选择器含表头行，排除它）。
      const dataRows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row'))
        .filter(r => !r.classList.contains('dsm-qoder-pool-row-head'))
      expect(dataRows).toHaveLength(2)
      // 自愈是 effect 里异步落盘的：等它跑完再断言写入。
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    } finally {
      await unmount()
    }
    // 自愈已发生：写回的成员名单只剩真实成员。
    expect(saved.length).toBeGreaterThan(0)
    const members = JSON.stringify(saved)
    expect(members).toContain('a1')
    expect(members).not.toContain('pat-dead0001')
    expect(members).not.toContain('pat-dead0002')
  })

  /**
   * 一个账号都没有时，账号池**仍然必须渲染**：它是「添加 PAT / 导入账号」的唯一
   * 入口（账号工具由本组件渲染）。此前 host 在 signed-out 支里不带 pool，客户端
   * `renderPool()` 直接返回空 span —— 最需要添加账号的页面反而没有添加入口。
   */
  it('零账号时仍然渲染账号池、给出空状态，并保留添加账号的入口', async () => {
    const emptyPool = {
      ...poolFixture(),
      // 开着一个空池：这是「一个成员都还没有」的状态，不是「成员都不可用」。
      enabled: true,
      memberAccountIds: [],
      effectiveMemberAccountIds: [],
      accounts: [],
    }
    const tools = React.createElement('button', { type: 'button', className: 'fake-add-pat' }, 'Add PAT')
    const { container, unmount } = await mountPool({ pool: emptyPool, accountTools: tools })
    try {
      // 账号池整块在。
      expect(container.querySelector('.dsm-qoder-pool')).not.toBeNull()
      // 空状态说清楚了去哪加（而不是留一张没有行的表格）。
      const empty = container.querySelector('.dsm-qoder-pool-empty')
      expect(empty?.textContent).toBe('row.poolEmptyHint')
      // 添加账号的入口确实渲染出来了 —— 这正是这次修复的目的。
      expect(container.querySelector('.fake-add-pat')).not.toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-tools')).not.toBeNull()
      // 但不能说「成员要么限流、要么积分耗尽」——这里根本还没有成员。
      // 断文案而不是类名：`.dsm-qoder-pool-warn` 还被「一个都没勾选」那句复用。
      expect(container.textContent).not.toContain('row.poolNoCandidate')
      // 也不留一条**没有行可命名的表头**：表头唯一的作用是给下面的行贴标签，
      // 零行时它是条悬空的标签，读起来像表格加载失败。空状态那句（卡片上方）
      // 已经说清了去哪加账号，同一个空白不必展示两次。
      expect(container.querySelector('.dsm-qoder-pool-table')).toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-row-head')).toBeNull()
      // 但成员卡片本身还在：卡头（已选 0 / 0 + 全选/全不选 与批量按钮同一行）
      // 仍然告诉用户这一块是干什么的。标题文字已按用户要求删掉。
      expect(container.querySelector('.dsm-qoder-pool-members')).not.toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-members-title')).toBeNull()
      expect(container.querySelector('.dsm-qoder-pool-members-head')).not.toBeNull()
    } finally {
      await unmount()
    }
  })

  it('有账号但都不可用时，才显示「没有可用候选」的警告', async () => {
    const unusable = {
      ...poolFixture(),
      enabled: true,
      memberAccountIds: ['a1'],
      effectiveMemberAccountIds: [],
      accounts: [{
        accountId: 'a1',
        accountName: 'Alpha',
        current: false,
        member: true,
        excludedBy: 'out-of-credit',
        probe: { outcome: 'out-of-credit', atMs: Date.now(), source: 'test-batch' },
      }],
    }
    const { container, unmount } = await mountPool({ pool: unusable })
    try {
      expect(container.querySelector('.dsm-qoder-pool-warn')).not.toBeNull()
      // 有账号时不该再显示「还没有账号」那句。
      expect(container.querySelector('.dsm-qoder-pool-empty')).toBeNull()
    } finally {
      await unmount()
    }
  })

  // ==========================================================================
  // 每日签到按 UTC+8 日历日说话（用户实拍 09:48「今日：已签 1/2」其实属于昨天
  // 10:00 那一窗）：10:00 前显示「HH:mm 后可签」，10:00 后已签「今日已签」、
  // 未签「可签到」。上游 `endAt` 只用来算开窗时刻，不再跳动倒计时。
  // ==========================================================================

  describe('每日签到的日历日状态', () => {
    const OPEN_MS = Date.parse('2026-12-30T02:00:00Z') // 2026-12-30 10:00 UTC+8
    const BEFORE = OPEN_MS - 12 * 60_000 // 09:48
    const AFTER = OPEN_MS + 30 * 60_000 // 10:30

    const claimedPool = (checkedInToday: boolean | undefined, refreshAtMs?: number): Record<string, unknown> => ({
      ...poolFixture(),
      accounts: [
        {
          accountId: 'a1', accountName: 'Alpha', current: true, member: true, source: 'vault',
          credits: 1200,
          ...(checkedInToday === undefined ? {} : { checkedInToday }),
          ...(refreshAtMs === undefined ? {} : { checkinRefreshAtMs: refreshAtMs }),
          probe: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' },
        },
      ],
    })

    async function mountAt(nowMs: number, pool: Record<string, unknown>) {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.setSystemTime(nowMs)
      return mountPool({ pool })
    }

    it('今日 10:00 前：即使上游快照记着已签（属于昨天那窗），也只说「10:00 后可签」', async () => {
      const { container, unmount } = await mountAt(BEFORE, claimedPool(true, OPEN_MS - 37_000))
      try {
        const cell = container.querySelector('.dsm-qoder-pool-checkin')
        expect(cell?.textContent).toContain('row.poolCheckinNext|time=10:00')
        expect(cell?.textContent).not.toContain('row.poolCheckedInToday')
        expect(cell?.textContent).not.toContain('countdown=')
      } finally {
        vi.useRealTimers()
        await unmount()
      }
    })

    it('开窗时刻不随心跳跳动（不再是逐分钟倒计时）', async () => {
      const { container, unmount } = await mountAt(BEFORE, claimedPool(true, OPEN_MS - 37_000))
      try {
        const text = container.querySelector('.dsm-qoder-pool-checkin-next')?.textContent
        expect(text).toContain('time=10:00')
        await act(async () => { vi.advanceTimersByTime(61_000) })
        expect(container.querySelector('.dsm-qoder-pool-checkin-next')?.textContent).toBe(text)
      } finally {
        vi.useRealTimers()
        await unmount()
      }
    })

    it('今日 10:00 前不报「今日已签 N / M」进度，10:00 后照常报', async () => {
      const progressPool = {
        ...claimedPool(false),
        autoCheckin: true,
        autoCheckinToday: { done: 1, total: 2, pending: 1 },
      }
      const before = await mountAt(BEFORE, progressPool)
      try {
        expect(before.container.textContent).not.toContain('row.poolAutoCheckinToday')
      } finally {
        vi.useRealTimers()
        await before.unmount()
      }
      const after = await mountAt(AFTER, progressPool)
      try {
        expect(after.container.textContent).toContain('row.poolAutoCheckinToday')
      } finally {
        vi.useRealTimers()
        await after.unmount()
      }
    })

    it('今日 10:00 后本窗已签 → 「今日已签」；本窗未签 → 「可签到」', async () => {
      const signed = await mountAt(AFTER, claimedPool(true, OPEN_MS - 37_000))
      try {
        expect(signed.container.querySelector('.dsm-qoder-pool-checkin')?.textContent)
          .toContain('row.poolCheckedInToday')
      } finally {
        vi.useRealTimers()
        await signed.unmount()
      }
      const open = await mountAt(AFTER, claimedPool(false))
      try {
        expect(open.container.querySelector('.dsm-qoder-pool-checkin')?.textContent)
          .toBe('row.poolCheckinAvailable')
      } finally {
        vi.useRealTimers()
        await open.unmount()
      }
    })

    it('上游没给刷新时刻时不编一个「10:00 后可签」', async () => {
      const { container, unmount } = await mountAt(BEFORE, claimedPool(true))
      try {
        const cell = container.querySelector('.dsm-qoder-pool-checkin')
        expect(cell?.textContent).toContain('row.poolCheckedIn')
        expect(cell?.querySelector('.dsm-qoder-pool-checkin-next')).toBeNull()
      } finally {
        vi.useRealTimers()
        await unmount()
      }
    })

    it('本账号「无活动」优先于「10:00 后可签 / 可签到」，且不套用区域级原因', async () => {
      const message = '上游今日没有下发可领取的签到活动'
      const pool = {
        ...claimedPool(false, OPEN_MS - 37_000),
        autoCheckinToday: { done: 0, total: 2, pending: 2, lastError: 'HTTP 503 upstream down' },
        accounts: [
          {
            accountId: 'a1', accountName: 'Alpha', current: true, member: true, source: 'vault',
            credits: 1200, checkedInToday: false, checkinMessage: message,
            checkinRefreshAtMs: OPEN_MS - 37_000,
          },
        ],
      }
      for (const now of [BEFORE, AFTER]) {
        const { container, unmount } = await mountAt(now, pool)
        try {
          const cell = container.querySelector('.dsm-qoder-pool-checkin')
          expect(cell?.textContent).toBe('row.poolCheckinNoActivity')
          expect(cell?.querySelector('.dsm-qoder-pool-checkin-no-activity')).not.toBeNull()
          expect(cell?.querySelector('.dsm-qoder-pool-unknown')).toBeNull()
          expect(cell?.querySelector('span')?.getAttribute('title')).toBe(message)
          expect(cell?.textContent).not.toContain('row.poolCheckinAvailable')
          expect(cell?.textContent).not.toContain('row.poolCheckinNext')
        } finally {
          vi.useRealTimers()
          await unmount()
        }
      }
    })
  })

  // ==========================================================================
  // 移出池 = 勾选；删除 = 按钮 + 二次确认。
  // 此前行内只有一个「移除」，它做的其实是移出池却长得像删除：用户点它期望账号
  // 消失，PAT 却留在 vault 里，「全选」一下又回来（用户实拍：「删除唯一的号，
  // 但是号并没有删除干净」）。
  // ==========================================================================

  it('行内没有「移除」按钮：移出池只由勾选框表达', async () => {
    const { container, unmount } = await mountPool()
    try {
      // 同一件事实（是不是成员）只能有一个控件。两个控件迟早会不一致 ——
      // 上一次的「移除了却还在」就是这么来的。
      expect(container.textContent).not.toContain('row.poolRowRemove')
      // 勾选框在，且已勾选的行是 checked。
      const boxes = Array.from(container.querySelectorAll('.dsm-qoder-pool-check input[type="checkbox"]')) as HTMLInputElement[]
      expect(boxes).toHaveLength(2)
      expect(boxes.every(b => b.checked)).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('点「删除」只展开确认条，不发请求；确认后才真删', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ removed: true }) }) as Response)
    vi.stubGlobal('fetch', fetchMock)
    const { container, unmount } = await mountPool()
    try {
      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      const first = rows[0]!
      const deleteBtn = first.querySelector('.dsm-qoder-pool-delete-btn') as HTMLButtonElement
      expect(deleteBtn.textContent).toBe('row.poolRowDelete')

      // 第一下：就地换成确认条，**还没有任何网络请求**。不可恢复的动作不能
      // 一点就生效。
      await act(async () => { deleteBtn.click() })
      expect(actionCalls(fetchMock)).toEqual([])
      const confirm = first.querySelector('.dsm-qoder-pool-confirm')
      expect(confirm).not.toBeNull()
      // 确认条要说清删的是谁、以及不可恢复。
      expect(confirm?.textContent).toContain('row.poolDeleteConfirm')
      // 危险动作的那颗按钮才带危险样式；取消那颗是中性。
      const yes = Array.from(confirm!.querySelectorAll('button')).find(b => b.textContent === 'row.poolDeleteConfirmYes') as HTMLButtonElement
      const no = Array.from(confirm!.querySelectorAll('button')).find(b => b.textContent === 'row.poolDeleteCancel') as HTMLButtonElement
      expect(yes.className).toContain('dsm-btn-danger')
      expect(no.className).not.toContain('dsm-btn-danger')

      // 第二下：才发请求，且走的是 pool remove 路由并带上 accountId。
      await act(async () => { yes.click() })
      expect(actionCalls(fetchMock)).toHaveLength(1)
      const url = actionCalls(fetchMock)[0]!
      expect(url).toContain('action=remove')
      expect(url).toContain('accountId=a1')
    } finally {
      await unmount()
    }
  })

  it('确认条上「保留」会撤掉它，同样不发请求', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response)
    vi.stubGlobal('fetch', fetchMock)
    const { container, unmount } = await mountPool()
    try {
      const first = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')!
      await act(async () => { (first.querySelector('.dsm-qoder-pool-delete-btn') as HTMLButtonElement).click() })
      expect(first.querySelector('.dsm-qoder-pool-confirm')).not.toBeNull()
      const cancel = Array.from(first.querySelectorAll('.dsm-qoder-pool-confirm button'))
        .find(b => b.textContent === 'row.poolDeleteCancel') as HTMLButtonElement
      await act(async () => { cancel.click() })
      // 回到静止态，且什么都没删。
      expect(first.querySelector('.dsm-qoder-pool-confirm')).toBeNull()
      expect(first.querySelector('.dsm-qoder-pool-delete-btn')).not.toBeNull()
      expect(actionCalls(fetchMock)).toEqual([])
    } finally {
      await unmount()
    }
  })

  it('settings/env 的账号不给删除按钮（那个 PAT 删不动，给了只会 409）', async () => {
    const withEnv = {
      ...poolFixture(),
      accounts: [
        { accountId: 'a1', accountName: 'Alpha', current: true, member: true, source: 'settings', probe: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' } },
        { accountId: 'a2', accountName: 'Beta', current: false, member: true, source: 'vault', probe: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' } },
      ],
    }
    const { container, unmount } = await mountPool({ pool: withEnv })
    try {
      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      // 第一行来自 settings：没有删除按钮；第二行来自 vault：有。
      expect(rows[0]!.querySelector('.dsm-qoder-pool-delete-btn')).toBeNull()
      expect(rows[1]!.querySelector('.dsm-qoder-pool-delete-btn')).not.toBeNull()
    } finally {
      await unmount()
    }
  })

  it('删除失败时把宿主的话显示出来（settings/env 的 PAT 删不动）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => ({ reason: 'account-not-deletable', error: 'only accounts added by this plugin can be deleted' }),
    }) as Response))
    const { container, unmount } = await mountPool()
    try {
      const first = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')!
      await act(async () => { (first.querySelector('.dsm-qoder-pool-delete-btn') as HTMLButtonElement).click() })
      const yes = Array.from(first.querySelectorAll('.dsm-qoder-pool-confirm button'))
        .find(b => b.textContent === 'row.poolDeleteConfirmYes') as HTMLButtonElement
      await act(async () => { yes.click() })
      // 结构化 reason 要翻成文案，而不是把英文原文甩给用户。
      expect(container.querySelector('.dsm-qoder-pool-error')?.textContent).toContain('row.poolErrNotDeletable')
      // 失败后确认条复位，用户还能再试或改主意。
      expect(container.querySelector('.dsm-qoder-pool-confirm')).toBeNull()
    } finally {
      await unmount()
    }
  })

  /**
   * 行内「测试」的在飞表达：轻度提示，不锁界面。
   *
   * 此前它和「测试全部」共用同一个全屏遮罩，于是点一行的测试期间整个卡片点
   * 什么都点不动（用户要求：「逐账号测试，不能锁住操作，改用其他轻度的提示
   * 方式」）。这里盯住五件事：遮罩**不出现**；那一行的按钮自己变成「测试中…」
   * 并禁用；同类按钮互斥（其他行 + 批量）；批量话术「正在逐个账号执行…」
   * **不**被行内借用；其余控件（勾选、保存、删除入口）不受影响。
   *
   * 提示按**文案**找，不按 `.dsm-qoder-pool-hint` 找 —— 同一个类名也被
   * 「已选 N / M」用着，按类名断言会把无关的那行算进来。
   */
  it('行内测试在飞时不抬遮罩，只改那一行的按钮', async () => {
    const hold: { release?: (value: Response) => void } = {}
    batchFetchMock(hold)
    const { container, unmount } = await mountPool()
    try {
      const busyHint = (): HTMLSpanElement | undefined =>
        Array.from(container.querySelectorAll('.dsm-qoder-pool-hint'))
          .find(node => (node.textContent ?? '') === 'row.poolBusyHint') as HTMLSpanElement | undefined
      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      const testOf = (index: number): HTMLButtonElement =>
        rows[index]!.querySelector('.dsm-qoder-pool-row-test') as HTMLButtonElement
      const batchTest = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTestAll') as HTMLButtonElement
      const batchCheckin = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolCheckinAll') as HTMLButtonElement
      const save = container.querySelector('.dsm-qoder-pool-save-buttons button.dsm-btn-primary') as HTMLButtonElement

      expect(testOf(0).disabled).toBe(false)

      await act(async () => { testOf(0).click() })

      // 1. **没有遮罩**。这是这次改动的全部理由。
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
      // 2. 那一行的按钮自己说话：文字与无障碍名都换成「测试中…」。
      expect(testOf(0).textContent).toBe('row.poolTesting')
      expect(testOf(0).disabled).toBe(true)
      // 3. 同类按钮互斥：另一行的测试、批量的测试与签到都禁用——两拨探针同时
      //    打向宿主就说不清谁的结果是谁了。
      expect(testOf(1).disabled).toBe(true)
      expect(batchTest.disabled).toBe(true)
      expect(batchCheckin.disabled).toBe(true)
      // 4. 「正在逐个账号执行…」是**批量专属**：只跑一行时说「逐个」是句假话
      //    （workbuddy 同规——它的 hint 挂在批量态 `busy` 上，行内不挂）。行内
      //    的轻提示就是那颗按钮自己的「测试中…」。
      expect(busyHint()).toBeUndefined()
      // 5. 其余控件**照旧可用**：勾选框与删除入口没有被测试锁住，保存按钮也没
      //    被改成「保存中」（它的禁用态来自「未改动」，不是来自这次测试）。
      const box = rows[1]!.querySelector('.dsm-qoder-pool-check input[type="checkbox"]') as HTMLInputElement
      expect(box.disabled).toBe(false)
      expect(save.textContent).toBe('row.poolSaved')
      expect((rows[0]!.querySelector('.dsm-qoder-pool-delete-btn') as HTMLButtonElement).disabled).toBe(false)

      await act(async () => {
        hold.release?.({
          ok: true,
          status: 200,
          json: async () => ({
            action: 'test',
            modelId: 'qwen3-coder',
            rows: [{ accountId: 'a1', accountName: 'Alpha', result: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' } }],
          }),
        } as Response)
      })

      // 收尾：按钮复位、全程没有遮罩出现过。
      expect(testOf(0).textContent).toBe('row.poolRowTest')
      expect(testOf(0).disabled).toBe(false)
      expect(testOf(1).disabled).toBe(false)
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('行内测试只打一行结果日志，不借用批量话术', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        action: 'test',
        modelId: 'qwen3-coder',
        rows: [{ accountId: 'a1', accountName: 'Alpha', result: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' } }],
      }),
    } as Response))
    vi.stubGlobal('fetch', fetchMock)
    const { container, unmount } = await mountPool()
    try {
      // 日志种子是模块级的（折叠卡片不清空历史），所以先清空再断言，本条测试
      // 才不依赖前面哪条跑过。
      await act(async () => { (container.querySelector('.dsm-qoder-pool-log-clear') as HTMLButtonElement).click() })
      const first = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')!
      await act(async () => { (first.querySelector('.dsm-qoder-pool-row-test') as HTMLButtonElement).click() })

      // 请求确实只指向这一行。
      const url = actionCalls(fetchMock).at(-1)!
      expect(url).toContain('action=test')
      expect(url).toContain('accountId=a1')

      const texts = Array.from(container.querySelectorAll('.dsm-qoder-pool-log-text')).map(node => node.textContent ?? '')
      expect(texts).toHaveLength(1)
      expect(texts[0]).toContain('row.poolLogTestRow')
      // 「开始测试 N 个账号」「测试完成，已重新计算候选账号」在只测一行时是
      // 噪声，第二句还在宣称一件没发生的事（整池重排）。
      expect(container.textContent).not.toContain('row.poolLogTestStart')
      expect(container.textContent).not.toContain('row.poolLogTestDone')
    } finally {
      await unmount()
    }
  })

  it('行内测试时宿主没返回这一行的结果，就直说没返回', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ action: 'test', modelId: 'qwen3-coder', rows: [] }),
    } as Response)))
    const { container, unmount } = await mountPool()
    try {
      await act(async () => { (container.querySelector('.dsm-qoder-pool-log-clear') as HTMLButtonElement).click() })
      const first = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')!
      await act(async () => { (first.querySelector('.dsm-qoder-pool-row-test') as HTMLButtonElement).click() })
      const texts = Array.from(container.querySelectorAll('.dsm-qoder-pool-log-text')).map(node => node.textContent ?? '')
      expect(texts).toHaveLength(1)
      expect(texts[0]).toContain('row.poolLogTestRowMalformed')
      // 锁已释放：不能因为一次没有结果的测试把按钮永久禁用。
      const btn = first.querySelector('.dsm-qoder-pool-row-test') as HTMLButtonElement
      expect(btn.textContent).toBe('row.poolRowTest')
      expect(btn.disabled).toBe(false)
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('行内测试失败时报出原因并释放锁', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: 'qoder upstream unavailable' }),
    } as Response)))
    const { container, unmount } = await mountPool()
    try {
      await act(async () => { (container.querySelector('.dsm-qoder-pool-log-clear') as HTMLButtonElement).click() })
      const first = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)')!
      await act(async () => { (first.querySelector('.dsm-qoder-pool-row-test') as HTMLButtonElement).click() })
      expect(container.querySelector('.dsm-qoder-pool-error')?.textContent).toContain('qoder upstream unavailable')
      const btn = first.querySelector('.dsm-qoder-pool-row-test') as HTMLButtonElement
      expect(btn.disabled).toBe(false)
      // 行内测试没有遮罩，横幅又会被下一次动作清掉，所以这一行必须落进活动日志。
      const logRows = Array.from(container.querySelectorAll('.dsm-qoder-pool-log-row'))
      expect(logRows).toHaveLength(1)
      expect(logRows[0]?.querySelector('.dsm-qoder-pool-log-text')?.textContent).toContain('qoder upstream unavailable')
      expect(logRows[0]?.querySelector('.dsm-qoder-pool-log-error')).not.toBeNull()
      // 行内不借用「批量操作失败 —— 没有执行」：这一次请求真的发出去了。
      expect(logRows[0]?.textContent).not.toContain('row.poolLogBatchFailed')
    } finally {
      await unmount()
    }
  })

  it('批量测试也不抬遮罩：只锁测试按钮并挂一句进度提示', async () => {
    const hold: { release?: (value: Response) => void } = {}
    batchFetchMock(hold)
    const { container, unmount } = await mountPool()
    try {
      const batchTest = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTestAll') as HTMLButtonElement
      await act(async () => { batchTest.click() })
      // 批量是几分钟级的串行真实探针（每个账号一次真实模型调用）。遮罩挡住一切
      // 又不给进度，用户把它当成「卡住」——现在整批也只锁测试按钮，界面照常可用。
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
      // 轻量在飞表达：那颗按钮自己变「测试中…」且禁用。
      const after = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTesting') as HTMLButtonElement
      expect(after).not.toBeUndefined()
      expect(after.disabled).toBe(true)
      // 行内测试按钮同样互斥（两拨探针不能同时打向宿主）。
      const rowTest = container.querySelector('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head) .dsm-qoder-pool-row-actions button') as HTMLButtonElement
      expect(rowTest.disabled).toBe(true)
      // 「正在逐个账号执行…」只在批量时挂，且此时它是真话（逐行进度会落位）。
      const hint = Array.from(container.querySelectorAll('.dsm-qoder-pool-hint'))
        .find(node => (node.textContent ?? '') === 'row.poolBusyHint')
      expect(hint).not.toBeUndefined()
      await act(async () => {
        hold.release?.({ ok: true, status: 200, json: async () => ({ action: 'test', rows: [] }) } as Response)
      })
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
      const idle = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTestAll') as HTMLButtonElement
      expect(idle.disabled).toBe(false)
    } finally {
      await unmount()
    }
  })

  it('批量测试在飞期间周期性重读快照（逐行进度自己会动）', async () => {
    vi.useFakeTimers()
    const hold: { release?: (value: Response) => void } = {}
    batchFetchMock(hold)
    const onChanged = vi.fn()
    const { container, unmount } = await mountPool({ onChanged })
    try {
      const batchTest = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTestAll') as HTMLButtonElement
      await act(async () => { batchTest.click() })
      expect(onChanged).not.toHaveBeenCalled()
      // 宿主每测完一个账号就把那条测量写进快照；卡片靠这次重读把那一行翻新。
      await act(async () => { vi.advanceTimersByTime(2_600) })
      expect(onChanged).toHaveBeenCalledTimes(1)
      await act(async () => { vi.advanceTimersByTime(2_500) })
      expect(onChanged).toHaveBeenCalledTimes(2)
      // 批次结束后轮询必须停下，否则会一直白白重读。
      await act(async () => {
        hold.release?.({ ok: true, status: 200, json: async () => ({ action: 'test', rows: [] }) } as Response)
      })
      const settled = onChanged.mock.calls.length
      await act(async () => { vi.advanceTimersByTime(10_000) })
      expect(onChanged).toHaveBeenCalledTimes(settled)
    } finally {
      vi.useRealTimers()
      await unmount()
    }
  })

  it('签到也不抬遮罩：按钮自变「签到中…」+ 进度提示', async () => {
    const hold: { release?: (value: Response) => void } = {}
    batchFetchMock(hold)
    const { container, unmount } = await mountPool()
    try {
      const batchCheckin = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolCheckinAll') as HTMLButtonElement
      await act(async () => { batchCheckin.click() })
      // 签到同样是串行批量动作（每个账号两次往返），用户要求它一起离开遮罩。
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
      const running = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolCheckingIn') as HTMLButtonElement
      expect(running).not.toBeUndefined()
      expect(running.disabled).toBe(true)
      const hint = Array.from(container.querySelectorAll('.dsm-qoder-pool-hint'))
        .find(node => (node.textContent ?? '') === 'row.poolBusyHint')
      expect(hint).not.toBeUndefined()
      // 签到在飞时测试类按钮同样互斥（两拨动作都要打宿主）。
      const batchTest = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTestAll') as HTMLButtonElement
      expect(batchTest.disabled).toBe(true)
      await act(async () => {
        hold.release?.({ ok: true, status: 200, json: async () => ({ action: 'checkin', rows: [] }) } as Response)
      })
      expect(container.querySelector('.dsm-qoder-veil')).toBeNull()
      const idle = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolCheckinAll') as HTMLButtonElement
      expect(idle.disabled).toBe(false)
    } finally {
      await unmount()
    }
  })

  it('批量动作逐条落日志：每行带自己的完成时刻，且整批响应不重复落行', async () => {
    vi.useFakeTimers()
    const hold: { release?: (value: Response) => void } = {}
    // 两个账号的完成时刻刻意不同：用户实拍的毛病正是「六条共用同一秒」。
    const atAlpha = new Date(2026, 0, 2, 10, 0, 5).getTime()
    const atBeta = new Date(2026, 0, 2, 10, 0, 9).getTime()
    const alphaRow = { accountId: 'a1', accountName: 'Alpha', result: { outcome: 'ok', atMs: atAlpha } }
    const betaRow = { accountId: 'a2', accountName: 'Beta', result: { outcome: 'ok', atMs: atBeta } }
    let done: Array<Record<string, unknown>> = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('action=activity')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ action: 'activity', ok: true }) } as Response)
      }
      if (init?.method !== 'POST') {
        // 进度轮询：只读宿主内存里的「已经处理完哪几行」。
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ action: 'progress', batch: { action: 'test', done } }),
        } as Response)
      }
      return new Promise<Response>(resolve => { hold.release = resolve })
    }))
    const { container, unmount } = await mountPool()
    try {
      await act(async () => { (container.querySelector('.dsm-qoder-pool-log-clear') as HTMLButtonElement).click() })
      const textsOf = (): string[] =>
        Array.from(container.querySelectorAll('.dsm-qoder-pool-log-text')).map(node => node.textContent ?? '')
      const timesOf = (): string[] =>
        Array.from(container.querySelectorAll('.dsm-qoder-pool-log-time')).map(node => node.textContent ?? '')
      const batchTest = Array.from(container.querySelectorAll('.dsm-qoder-pool-actions-group button'))
        .find(b => b.textContent === 'row.poolTestAll') as HTMLButtonElement
      await act(async () => { batchTest.click() })
      // 「开始」是按下按钮那一刻写的，不等结果——否则它会排到结果下面（日志新的在上）。
      expect(textsOf()).toHaveLength(1)
      expect(textsOf()[0]).toContain('row.poolLogTestStart')
      expect(textsOf()[0]).toContain('count=2')
      // 宿主测完第一个账号后，卡片在下一拍轮询里读到它，并**用它自己的完成时刻**落行。
      done = [{ atMs: atAlpha, row: alphaRow }]
      await act(async () => { vi.advanceTimersByTime(1_000) })
      expect(textsOf()).toHaveLength(2)
      expect(textsOf()[0]).toContain('row.poolLogTestRow')
      expect(textsOf()[0]).toContain('Alpha')
      expect(timesOf()[0]).toBe('10:00:05')
      // 第二个账号：一行一行出现，时间各自不同（这正是本次要修的观感）。
      done = [{ atMs: atAlpha, row: alphaRow }, { atMs: atBeta, row: betaRow }]
      await act(async () => { vi.advanceTimersByTime(1_000) })
      expect(textsOf()).toHaveLength(3)
      expect(textsOf()[0]).toContain('Beta')
      expect(timesOf()[0]).toBe('10:00:09')
      expect(timesOf()[1]).toBe('10:00:05')
      // 整批响应回来：它是权威答案，但轮询报过的两行**不能再写一遍**（否则看起来
      // 像跑了两轮），只补「完成」这一行。
      await act(async () => {
        hold.release?.({ ok: true, status: 200, json: async () => ({ action: 'test', rows: [alphaRow, betaRow] }) } as Response)
      })
      const texts = textsOf()
      expect(texts).toHaveLength(4)
      expect(texts[0]).toContain('row.poolLogTestDone')
      expect(texts.filter(text => text.includes('Alpha'))).toHaveLength(1)
      expect(texts.filter(text => text.includes('Beta'))).toHaveLength(1)
    } finally {
      vi.useRealTimers()
      await unmount()
    }
  })

  it('Quiet Console：测试选项与活动记录默认折叠，并可点击展开', async () => {
    const { container, unmount } = await mountPool()
    try {
      const rows = Array.from(container.querySelectorAll<HTMLElement>('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      expect(rows).toHaveLength(2)
      // 账号行不再可折叠——六列常显，展开箭头已删（用户实拍：可用账号点它没反应）。
      expect(container.querySelector('.dsm-qoder-pool-row-toggle')).toBeNull()

      const advanced = container.querySelector<HTMLButtonElement>('.dsm-qoder-pool-advanced-toggle')!
      const settings = container.querySelector<HTMLElement>('.dsm-qoder-pool-settings:not(.dsm-qoder-pool-modebar)')!
      expect(advanced.getAttribute('aria-expanded')).toBe('false')
      expect(settings.classList.contains('dsm-qoder-pool-settings-open')).toBe(false)
      await act(async () => { advanced.click() })
      expect(advanced.getAttribute('aria-expanded')).toBe('true')
      expect(settings.classList.contains('dsm-qoder-pool-settings-open')).toBe(true)

      const logToggle = container.querySelector<HTMLButtonElement>('.dsm-qoder-pool-log-toggle')!
      const logBody = container.querySelector<HTMLElement>('.dsm-qoder-pool-log-body')!
      expect(logToggle.getAttribute('aria-expanded')).toBe('false')
      expect(logBody.hidden).toBe(true)
      await act(async () => { logToggle.click() })
      expect(logToggle.getAttribute('aria-expanded')).toBe('true')
      expect(logBody.hidden).toBe(false)

      expect(container.querySelector('.dsm-qoder-pool-save-bar')?.getAttribute('data-dirty')).toBe('false')
    } finally {
      await unmount()
    }
  })
})

/**
 * 「使用哪个账号」设置行。
 *
 * 它从 QoderCard 的账号行区域搬到这里（用户实拍 workbuddy 后要求照做），
 * 并且**只在池确实关闭时**渲染。判据必须是宿主已知的真实状态 `pool.enabled`，
 * 不是设置区的草稿——否则用户把开关拨到「开」还没保存时这一行就消失了，
 * 而他其实还没关闭池。
 */
describe('AccountPool「使用哪个账号」设置行', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  /** 池关闭、两个账号在册：设置行的正常形态。 */
  function poolOff(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    const fixture = poolFixture()
    return {
      ...fixture,
      enabled: false,
      ...overrides,
    }
  }

  /** 账号名那一格现在是可点按钮：点它就把这个号设为当前在用。 */
  function accountNameButtons(container: HTMLElement): HTMLButtonElement[] {
    return Array.from(container.querySelectorAll<HTMLButtonElement>('.dsm-qoder-pool-account-name'))
  }

  it('点账号名把 id 交给宿主（池开/关都一样，立即生效不走保存）', async () => {
    const picked: string[] = []
    const { container, unmount } = await mountPool({
      pool: poolFixture(),
      onSelectAccount: (accountId: string) => { picked.push(accountId) },
    })
    try {
      expect(poolFixture()['enabled']).toBe(true)
      const buttons = accountNameButtons(container)
      expect(buttons).toHaveLength(2)
      await act(async () => { buttons[1]!.click() })
      expect(picked).toEqual(['a2'])
    } finally {
      await unmount()
    }
  })

  it('当前账号的按钮 title 说明它正在服务，别的账号才是「点选」', async () => {
    const { container, unmount } = await mountPool({ pool: poolFixture(), onSelectAccount: () => {} })
    try {
      const buttons = accountNameButtons(container)
      expect(buttons[0]!.getAttribute('title')).toBe('row.poolCurrentHintSelected')
      expect(buttons[1]!.getAttribute('title')).toContain('row.poolSelectAsCurrentHint')
    } finally {
      await unmount()
    }
  })

  it('调用方不提供 onSelectAccount 时账号名按钮禁用（没有写权限就别摆可点控件）', async () => {
    const { container, unmount } = await mountPool({ pool: poolFixture() })
    try {
      const buttons = accountNameButtons(container)
      expect(buttons).toHaveLength(2)
      expect(buttons.every(b => b.disabled)).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('池里一个账号都没有时没有账号名按钮', async () => {
    const { container, unmount } = await mountPool({ pool: { ...poolFixture(), accounts: [] }, onSelectAccount: () => {} })
    try {
      expect(accountNameButtons(container)).toHaveLength(0)
    } finally {
      await unmount()
    }
  })
})


describe('AccountPool 标题芯片：谁在服务', () => {
  /** 池里没人能用：宿主答「没有人在服务」，且给出用户保存的选择。 */
  function poolAllBenched(): Record<string, unknown> {
    const base = poolFixture()
    const accounts = (base.accounts as Record<string, unknown>[]).map(row => ({
      ...row,
      current: false,
      excludedBy: 'out-of-credit',
    }))
    return { ...base, accounts, servingUnavailable: true, selectedAccountId: 'a1' }
  }

  it('全员被排除时芯片改说「没有账号可用」，不再指着一个已排除的号', async () => {
    // 用户实拍（2026-10-18）的极端版：那个号自己也用尽了。此时任何一行标
    // 「当前使用」都是假话 —— 它并没有在服务，下一个请求会直接失败。
    // 不传 onSelectAccount（无选号入口），标题槽才显示状态芯片。
    const { container, unmount } = await mountPool({ pool: poolAllBenched() })
    try {
      const badge = container.querySelector('.dsm-qoder-pool-current-badge')
      expect(badge).not.toBeNull()
      expect(badge!.textContent).toBe('row.poolCurrentHeaderUnavailable')
      expect(badge!.className).toContain('dsm-qoder-pool-current-badge-off')
      // 行内不能还有任何一行被标成在计费。
      expect(container.querySelectorAll('.dsm-qoder-pool-current-tag').length).toBe(0)
      expect(container.querySelectorAll('.dsm-qoder-pool-row-current').length).toBe(0)
    } finally {
      await unmount()
    }
  })

  it('只要还有账号能用，芯片就仍是「当前使用」', async () => {
    // 正常路径不能被上面的降级误伤：有号在服务时如实报出它的名字。
    const { container, unmount } = await mountPool({ pool: poolFixture() })
    try {
      const badge = container.querySelector('.dsm-qoder-pool-current-badge')
      expect(badge!.textContent).toContain('Alpha')
      expect(badge!.className).not.toContain('dsm-qoder-pool-current-badge-off')
    } finally {
      await unmount()
    }
  })
})

/**
 * 优先级排序 UI。
 *
 * 最要紧的一条是「没排过就说自动排序」：如果卡片对着一个由积分策略决定的
 * 顺序显示「第 1 位」「第 2 位」，用户会以为这是自己的选择，而它每次刷新都在变。
 * 这比不显示名次更糟。
 */
describe('AccountPool 优先级排序', () => {
  const rn = (container: HTMLElement): string[] =>
    Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      .map(row => row.querySelector('.dsm-qoder-pool-account-name b')?.textContent ?? '')

  it('没有手动排序时显示「自动排序」，不伪造名次', async () => {
    const { container, unmount } = await mountPool()
    try {
      const tags = Array.from(container.querySelectorAll('.dsm-qoder-pool-rank-auto')).map(n => n.textContent)
      expect(tags).toEqual(['row.poolRankAuto', 'row.poolRankAuto'])
      // 一个「第 N 位」都不能出现。
      expect(container.querySelector('.dsm-qoder-pool-rank')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('保存过顺序就显示真实名次', async () => {
    const { container, unmount } = await mountPool({ pool: { ...poolFixture(), orderAccountIds: ['a2', 'a1'] } })
    try {
      // a2 被编排在第 1 位，但它在 fixture 里是 out-of-credit —— 可用性优先，
      // 所以它沉到末尾；a1 虽然被编排为第 2 位，实际最先发号，名次也随之升到第 1。
      expect(rn(container)).toEqual(['Alpha', 'Beta'])
      const ranks = Array.from(container.querySelectorAll('.dsm-qoder-pool-rank')).map(n => n.textContent)
      expect(ranks).toEqual(['row.poolRank|rank=2', 'row.poolRankExcluded|rank=1'])
    } finally {
      await unmount()
    }
  })

  it('上移/下移按钮在首尾各自禁用而不是消失', async () => {
    const { container, unmount } = await mountPool({ pool: { ...poolFixture(), orderAccountIds: ['a1', 'a2'] } })
    try {
      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      const firstBtns = rows[0]!.querySelectorAll('.dsm-qoder-pool-move-btn')
      const lastBtns = rows[1]!.querySelectorAll('.dsm-qoder-pool-move-btn')
      // 按钮数量恒定：隐藏会让按钮在行间跳位。
      expect(firstBtns).toHaveLength(2)
      expect(lastBtns).toHaveLength(2)
      expect((firstBtns[0] as HTMLButtonElement).disabled).toBe(true)
      expect((firstBtns[1] as HTMLButtonElement).disabled).toBe(false)
      expect((lastBtns[0] as HTMLButtonElement).disabled).toBe(false)
      expect((lastBtns[1] as HTMLButtonElement).disabled).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('池关闭时也显示排序控件，可以先手动排好账号顺序', async () => {
    const { container, unmount } = await mountPool({ pool: { ...poolFixture(), enabled: false } })
    try {
      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      expect(rows).toHaveLength(2)
      expect(rows.every(row => row.querySelectorAll('.dsm-qoder-pool-move-btn').length === 2)).toBe(true)
      const firstButtons = rows[0]!.querySelectorAll<HTMLButtonElement>('.dsm-qoder-pool-move-btn')
      const lastButtons = rows[1]!.querySelectorAll<HTMLButtonElement>('.dsm-qoder-pool-move-btn')
      expect(firstButtons[0]!.disabled).toBe(true)
      expect(firstButtons[1]!.disabled).toBe(false)
      expect(lastButtons[0]!.disabled).toBe(false)
      expect(lastButtons[1]!.disabled).toBe(true)
    } finally {
      await unmount()
    }
  })

  it('池关闭时点「↓」把这一行与下一行对调，并标为未保存', async () => {
    const { container, unmount } = await mountPool({ pool: { ...poolFixture(), enabled: false } })
    try {
      expect(rn(container)).toEqual(['Alpha', 'Beta'])
      expect(container.querySelector('.dsm-qoder-pool-save-bar')?.getAttribute('data-dirty')).toBe('false')
      const down = container.querySelectorAll('.dsm-qoder-pool-move-btn')
      // [0]=Alpha↑ [1]=Alpha↓ [2]=Beta↑ [3]=Beta↓
      await act(async () => { (down[1] as HTMLButtonElement).click() })
      // 池关闭时没有可用性分组，显示顺序完全跟手动调整走。
      expect(rn(container)).toEqual(['Beta', 'Alpha'])
      expect(container.querySelector('.dsm-qoder-pool-save-bar')?.getAttribute('data-dirty')).toBe('true')
    } finally {
      await unmount()
    }
  })

  it('未入池的账号也能手动排序，开启账号池后沿用这份顺序', async () => {
    const pool = poolFixture()
    const accounts = (pool.accounts as Record<string, unknown>[]).map(account =>
      account.accountId === 'a2'
        ? { ...account, excludedBy: undefined, probe: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' } }
        : account)
    const { container, unmount } = await mountPool({
      pool: { ...pool, accounts, memberAccountIds: ['a1'], effectiveMemberAccountIds: ['a1'] },
    })
    try {
      expect(rn(container)).toEqual(['Alpha', 'Beta'])
      const rows = Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      // Beta 不在池里，仍有自己的上移/下移控件；池开着时可用号之间按手动顺序。
      const betaUp = rows[1]!.querySelectorAll<HTMLButtonElement>('.dsm-qoder-pool-move-btn')[0]!
      expect(betaUp.disabled).toBe(false)
      await act(async () => { betaUp.click() })
      expect(rn(container)).toEqual(['Beta', 'Alpha'])
    } finally {
      await unmount()
    }
  })
})

/**
 * 名次表必须与实际发号顺序一致。
 *
 * 用户实拍（2026-10-18）：`account-a` 用量已达上限却排在第 1 位，
 * 第 2 位才是「✓ 可用」的号。宿主 `rankPool` 第 1 层就是可用性，请求实际
 * 发给第 2 位，而表格宣称第 1 位优先 —— **名次表撒谎比没有名次表更糟**。
 */
describe('AccountPool 名次与可用性', () => {
  const rn = (container: HTMLElement): string[] =>
    Array.from(container.querySelectorAll('.dsm-qoder-pool-row:not(.dsm-qoder-pool-row-head)'))
      .map(row => row.querySelector('.dsm-qoder-pool-account-name b')?.textContent ?? '')

  it('被排除的号即使排在第 1 位，也沉到所有可用号之后', async () => {
    const { container, unmount } = await mountPool({
      // a2 是 out-of-credit（fixture 里就是），用户却把它排第一。
      pool: { ...poolFixture(), orderAccountIds: ['a2', 'a1'] },
    })
    try {
      // a1 可用 → 前；a2 用尽 → 后。与宿主的发号顺序一致。
      expect(rn(container)).toEqual(['Alpha', 'Beta'])
    } finally {
      await unmount()
    }
  })

  it('出池的号标「暂不参与」，不把自己报成当前优先', async () => {
    const { container, unmount } = await mountPool({
      pool: { ...poolFixture(), orderAccountIds: ['a2', 'a1'] },
    })
    try {
      const tags = Array.from(container.querySelectorAll('.dsm-qoder-pool-rank')).map(n => n.textContent)
      // a2 被编排在第 1 位却出池 → 沉到最后，标注保留它的编排位次但说「暂不参与」；
      // a1 因此成为实际第 1 个发号的账号。
      expect(tags).toEqual(['row.poolRank|rank=2', 'row.poolRankExcluded|rank=1'])
    } finally {
      await unmount()
    }
  })

  it('可用号之间仍完全按用户顺序', async () => {
    const pool = poolFixture()
    // 让 a2 也可用，才谈得上「两者都能用谁先」。
    const accounts = (pool.accounts as Record<string, unknown>[]).map(a =>
      a.accountId === 'a2' ? { ...a, excludedBy: undefined, probe: { outcome: 'ok', atMs: Date.now(), source: 'test-batch' } } : a)
    const { container, unmount } = await mountPool({ pool: { ...pool, accounts, orderAccountIds: ['a2', 'a1'] } })
    try {
      expect(rn(container)).toEqual(['Beta', 'Alpha'])
    } finally {
      await unmount()
    }
  })
})
