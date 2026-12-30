/**
 * 样式规则的结构断言（不需要 DOM，纯文本解析）。
 *
 * 这类回归在浏览器里才看得见，但根因是**规则本身写岔了**——比如同一个
 * 「保存行」在模型区和账号池区各写一套、其中一套多了 `flex-wrap`，运行时
 * 就表现为「这两个地方样式不统一」（用户实拍）。把它们钉在同一份断言里，
 * 以后再改就只有一处可改。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { QODER_CARD_CSS } from '../src/client/styles.ts'

const repoRoot = new URL('../', import.meta.url)

/** 取出一条类规则的声明体（第一条匹配；找不到返回 undefined）。 */
function ruleOf(css: string, className: string): string | undefined {
  // 类名里的点必须转义，否则 `.dsm-qoder-hint` 会被当成「任意字符 + qoder-hint」
  // 的模式去匹配，命中别的规则或干脆匹配不到。
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`\\.${escaped}\\{([^}]*)\\}`))
  return match?.[1]
}

describe('QODER_CARD_CSS', () => {
  it('当前服务账号不画左侧竖条（「在用」胶囊与状态点已足够）', () => {
    const currentRules = QODER_CARD_CSS.match(/[^{}]*\.dsm-qoder-pool-row-current[^{}]*\{[^}]*\}/g) ?? []
    expect(currentRules.length).toBeGreaterThan(0)
    for (const rule of currentRules) {
      expect(rule, rule).not.toMatch(/box-shadow:inset\s+[23]px\s+0\s+0/)
    }
  })

  it('两条「保存行」共用同一套规则', () => {
    // 模型保存行（模型区）与账号池保存行（池设置区）是同一种东西：左边一个
    // 仓库链接、右边一对按钮。此前池那条多了 `flex-wrap:wrap`、按钮组多了
    // `flex:none`，于是空间紧时只有它会换行——看起来就是两套样式。
    // 池的保存行多了一条 `position:sticky;bottom:0`（面板比一屏高，提交按钮
    // 必须在改完的瞬间就看得见）。所以这里断的是「布局同源」而不是「逐字相同」：
    // 两行的盒模型、间距、上边框一字不差，差别只允许出现在钉底那几条上。
    const modelBar = ruleOf(QODER_CARD_CSS, 'dsm-qoder-model-actions')!
    const poolBar = ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool-save-bar')!
    expect(poolBar.startsWith(modelBar.replace(/\}$/, ''))).toBe(true)
    expect(poolBar).toContain('position:sticky')
    expect(poolBar).toContain('bottom:0')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool-save-buttons'))
      .toBe(ruleOf(QODER_CARD_CSS, 'dsm-qoder-model-actions-buttons'))
  })

  it('模型行选择器用行内样式，不用账号池表格的实心方块', () => {
    // pool-num 是 13px、74px 宽、8px 圆角的实心方块，只属于账号池表格；
    // 放进 11px 的模型行会突兀（用户实拍）。模型行统一用 inline-select。
    const inline = ruleOf(QODER_CARD_CSS, 'dsm-qoder-inline-select')
    expect(inline).toBeDefined()
    expect(inline).toContain('appearance:none')
    expect(inline).toContain('font-size:11px')
    expect(inline).toContain('border:0')
    expect(inline).toContain('background-color:transparent')
    // 系统绘制的选项不继承行内样式，必须自带背景，否则展开是一列透明文字。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-inline-select option')).toContain('background')
  })

  it('账号表头常显且只占一行（窄形态不再整行隐藏）', () => {
    const head = ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool-row-head') ?? ''
    expect(head).not.toContain('display:none')
    // 真表格：表头是 th，列宽由 colgroup 定，浏览器保证与数据 td 对齐。
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-pool-table th,.dsm-qoder-pool-table td{padding:10px 10px;vertical-align:middle')
    expect(QODER_CARD_CSS).toContain('table-layout:fixed;width:100%;border-collapse:collapse')
    expect(QODER_CARD_CSS).not.toMatch(/\.dsm-qoder-pool-row-head th:nth-child\(3\)\{text-align:right\}/)
  })

  it('账号行是真表格 tr，表头与数据格由浏览器统一列宽', () => {
    // 根因：表头用 grid、数据行用另一套 grid，两套轨道反复调不准。改成真表格后
    // 由浏览器统一排版：DOM 是 table/thead/tbody/tr/th/td，列宽由 colgroup 定。
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-pool-row td{border-top:1px solid var(--dsw-alias-border-l1,#2c2d31)')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-pool-row:first-child td{border-top:0}')
    expect(QODER_CARD_CSS).not.toMatch(/--dsm-qoder-pool-cols:/)
    expect(QODER_CARD_CSS).not.toMatch(/grid-template-areas:"select/)
  })

  it('六列在收起态也全显示，不再藏掉状态/签到/操作（表头常显后空列说不通）', () => {
    // 曾有一条收起态 display:none 把第二行三格藏掉，连展开箭头本身都藏了；
    // 表头改成六列常显后必须让数据行也常显六格。
    const hidden = /\n\.dsm-qoder-pool-row:not\(\.dsm-qoder-pool-row-head\):not\(\.dsm-qoder-pool-row-open\) > \.dsm-qoder-pool-(probe|checkin|row-actions)\{display:none\}/
    expect(QODER_CARD_CSS).not.toMatch(hidden)
  })

  it('两个模型下拉是浅灰实心小胶囊：靠底色分层，不靠描边', () => {
    // 用户实拍：inline-select 纯文字 + 小箭头完全看不出边界，不知道能点。
    // 底色加在包裹层（箭头也在同一个胶囊里），select 自身保持透明。
    const pill = ruleOf(QODER_CARD_CSS, 'dsm-qoder-inline') ?? ''
    expect(pill).toContain('padding:6px 8px')
    expect(pill).toContain('border-radius:6px')
    expect(pill).toContain('background:var(--dq-surface-2)')
    expect(pill).not.toContain('border:')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-inline:hover'))
      .toContain('background:color-mix(in srgb,var(--dsm-qoder-accent) 8%,var(--dq-surface-2))')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-inline-select')).toContain('padding:0 8px 0 0')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-inline::after')).toContain('right:5px')
  })

  it('测试按钮与胶囊同档底色，但边框与文字更实，突出它是操作按钮', () => {
    const probe = QODER_CARD_CSS
      .match(/\.dsm-qoder-model-probe,\n\.dsm-qoder-page \.dsm-qoder-model-probe\{([^}]*)\}/)?.[1] ?? ''
    expect(probe).toContain('background:var(--dq-surface-2)')
    expect(probe).toContain('border-color:var(--dq-line-strong)')
    expect(probe).toContain('color:var(--dsw-alias-label-primary,#e6e6e6)')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-model-probe:hover,\n.dsm-qoder-page .dsm-qoder-model-probe:hover{')
  })

  it('每条渲染成 <p> 的规则都显式归零浏览器默认边距', () => {
    // 浏览器给 <p> 加 margin:1em 0（16px 上下）。凡是渲染成 <p> 的类，规则里
    // 必须写 margin，否则它上下凭空多出两段空白 —— 而且**调容器的 gap/padding
    // 完全看不出来**（用户实拍「还是没有改善」，根因就在这里）。
    // 这条测试是从「症状」反推出来的：前两次修间距都只改了容器，而真正的
    // 16px 来自浏览器默认样式。
    const pClasses = [
      'usage-hint', 'hint', 'usage-text', 'usage-error', 'tab-off-notice',
      'models-title', 'models-summary', 'model-capability-note', 'pool-note', 'pool-title',
    ]
    for (const name of pClasses) {
      const rule = ruleOf(QODER_CARD_CSS, `dsm-qoder-${name}`)
      expect(rule, `.dsm-qoder-${name} 规则应当存在`).toBeDefined()
      expect(rule, `.dsm-qoder-${name} 必须显式写 margin（<p> 默认 1em 0）`).toMatch(/margin:/)
    }
  })

  it('说明行（tab 提示语）上下的空白都收紧（用户圈出的那两处）', () => {
    // 用户圈的是**那句说明文案上下的两处空白**：
    //   tab 栏 → 说明行，以及 说明行 → 账号池分隔线。
    // 「账号池自己的上下间距」不在此列（上一轮我误改成了它）。
    const usage = ruleOf(QODER_CARD_CSS, 'dsm-qoder-usage') ?? ''
    const hint = ruleOf(QODER_CARD_CSS, 'dsm-qoder-usage-hint') ?? ''
    const pool = ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool') ?? ''

    // 分隔线 → tab 栏
    expect(usage).toMatch(/padding:12px 0 2px/)
    // tab 栏 → 说明行（容器 gap 负责）
    expect(usage).toMatch(/gap:10px/)
    // 说明行自己的上下内边距（它此前只有 padding-left）
    expect(hint).toMatch(/margin:0/)
    expect(hint).toMatch(/padding:6px 0 6px 19px/)
    // 账号池标题行要**夹在两条线中间垂直居中**：上方是本块的 border-top，
    // 下方是 .dsm-qoder-pool-actions 的 border-top，中间隔着容器的 gap:12px。
    // 所以上内边距必须等于那个 gap（12px），否则文字离上线近、离下线远。
    // 原来是 8px —— 用户实拍：「让文字在两条线中间垂直居中」。
    expect(pool).toMatch(/padding:12px 0 4px/)
    expect(pool).toMatch(/gap:12px/)
  })

  it('积分偏好两行照 dsh-connect-trae 的 .dsm-trae-pref：整行可点、标题与说明分两行、控件贴左', () => {
    // 用户给参照图圈出 trae 那两行，要求「改成一样的样式」。结构（不是配色）
    // 才是被参照的东西，所以这里钉的是结构与间距：
    //   1. 一行一个开关，label 包住勾选框 → 整行都是点击区；
    //   2. 主标题 + 副说明**分两行**（此前三条说明只挂在 title 属性上，要悬停才看得见）；
    //   3. 下级控件（显示位置的下拉）排在标题右侧同一行，不甩到卡片另一头。
    const prefs = ruleOf(QODER_CARD_CSS, 'dsm-qoder-prefs')
    expect(prefs).toContain('display:flex')
    expect(prefs).toContain('flex-direction:column')
    expect(prefs).toContain('gap:14px')
    // 底部 8px：这组的最后一行说明下面紧跟账号池那条分隔线，说明自己只有
    // padding-bottom:6px，实测文字到线只剩 4 CSS px（用户实拍：「这里文字和线
    // 距离不对」）。补到 8px 后实测 12 CSS px，与线下到标题那截相称。
    expect(prefs).toContain('padding:2px 2px 8px')
    const pref = ruleOf(QODER_CARD_CSS, 'dsm-qoder-pref')
    expect(pref).toContain('align-items:flex-start')
    expect(pref).toContain('gap:10px')
    expect(pref).toContain('cursor:pointer')
    // 标题与说明是两行，不是挤在一行里的一句长话。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pref-copy')).toContain('flex-direction:column')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pref-label')).toContain('font-weight:500')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pref-hint')).toContain('line-height:17px')
    // 「显示位置 [下拉]」从左侧排起，谁也不拉伸。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pref-lead')).toContain('justify-content:flex-start')
    // 没有勾选框的那一行借用勾选框那一列做内边距，让两条标题左边缘对齐。
    // 缩进走变量：第一行声明 --dsm-qoder-pref-indent，第二行消费它——写死数值时
    // 两行各算各的，位置一旦对不上就整体偏左（用户实拍过这一幕）。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-credit-toggle')).toContain('--dsm-qoder-pref-indent:25px')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-credit-position-pref')).toContain('padding-left:var(--dsm-qoder-pref-indent')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-credit-position')).toContain('flex:none')
    // 只为「和标题挤一行」而存在的两个类都不该再留规则。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-credits-switch')).toBeUndefined()
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool-head-extra')).toBeUndefined()
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-credits-row')).toBeUndefined()
    // 芯片仍靠 margin-left:auto 靠右。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool-current-badge')).toContain('margin-left:auto')
  })

  it('账号池表格自己的数字框仍然保留', () => {
    // 它是家族共用的规则（workbuddy 也有同名规则），不要因为「卡片里没人用」
    // 就删掉——那会制造一处与同族插件不一致的差异。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool-num')).toBeDefined()
  })

  it('分栏 tab 条与区域方块是两套形状，不共用规则', () => {
    // 区域那两格是**作用域**（二选一、各带开关、整格描边）；分栏是**同一份文档
    // 的分栏**，形状必须是宿主设置窗口里那种下划线 tab。两者共用一条规则，就会
    // 让「四选一」的读法重新出现。
    const panelTab = ruleOf(QODER_CARD_CSS, 'dsm-qoder-panel-tab')
    expect(panelTab).toBeDefined()
    expect(panelTab).toContain('border-bottom:2px solid transparent')
    expect(panelTab).not.toContain('border-radius')

    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-panel-tab-active'))
      .toContain('border-bottom-color:var(--dsw-alias-brand-primary')

    // 选中态挂在按钮自己身上（这是文档 tab 条，不是「一格一个卡片」）。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-tab-cell')).toContain('border-radius')
    expect(panelTab).not.toBe(ruleOf(QODER_CARD_CSS, 'dsm-qoder-tab-cell'))
  })

  it('诊断栏是两列事实表：label 不换行、value 右对齐且可断长串', () => {
    const row = ruleOf(QODER_CARD_CSS, 'dsm-qoder-diag-row')
    // 行与行之间只有内部那条 1px 分隔线，表本身只描一圈边。
    expect(row).toContain('justify-content:space-between')
    expect(row).toContain('align-items:baseline')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-diag-label')).toContain('flex:none')
    const value = ruleOf(QODER_CARD_CSS, 'dsm-qoder-diag-value') ?? ''
    expect(value).toContain('text-align:right')
    // 上游报错原文常常是一个没有空格的长串（URL、JSON），必须能断。
    expect(value).toContain('overflow-wrap:anywhere')
  })

  it('分栏里的第一块不自己再画上分隔线，tab 条下方只剩一根线', () => {
    // 模型区带 border-top——那是一列长页里的段落分隔线。进了分栏之后，tab 条自己
    // 已经有 border-bottom，两道线挨在一起像渲染出错。
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-panel > .dsm-qoder-models:first-child{border-top:0')
    // 账号池同样在 tab 条正下方，它自己的 border-top 曾是第二根线。用户确认
    // 「按你建议删掉『账号池』这条」，所以所有 `.dsm-qoder-pool{…}` 规则都不许
    // 再把 border-top 加回来；tab 条的 border-bottom 保留（见上面 tab 断言）。
    const poolRules = [...QODER_CARD_CSS.matchAll(/\.dsm-qoder-pool\{([^}]*)\}/g)].map(m => m[1] ?? '')
    expect(poolRules.length).toBeGreaterThan(0)
    for (const rule of poolRules) expect(rule).not.toContain('border-top')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-panels')).toContain('border-bottom:1px solid')
    // 账号池自己的间距仍按已验收的数值走，不借删线的机会重调。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool')).toContain('padding:12px 0 4px')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-pool')).toContain('gap:12px')
  })

  it('内嵌详情卡片以页面底为锚，不再用比背景亮一截的 bg-layer-2 起色', () => {
    // 用户实拍：详情页内嵌设置卡片的层级颜色与背景差别太大。
    // 暗色宿主里量到 bg-base #151517 与 bg-layer-2 #2c2c2e 的差；这里钉住
    // 「从页面底混出几档近邻面，而不是拿整块更亮的层做底」。
    const embedded = QODER_CARD_CSS.lastIndexOf('.dsm-qoder-embedded{')
    expect(embedded, '缺少内嵌形态自己的面级作用域').toBeGreaterThan(-1)
    const palette = QODER_CARD_CSS.slice(embedded, QODER_CARD_CSS.indexOf('}', embedded) + 1)
    expect(palette).toContain('--dq-base:var(--dsw-alias-bg-base,#151517)')
    expect(palette).toContain('--dq-surface-0:color-mix(in srgb,var(--dsw-alias-label-primary,#e6e6e6) 2.6%,var(--dq-base))')
    expect(palette).toContain('--dq-surface-1:color-mix(in srgb,var(--dsm-qoder-accent) 2%,color-mix(in srgb,var(--dsw-alias-label-primary,#e6e6e6) 5.5%,var(--dq-base)))')
    expect(palette).toContain('--dq-surface-2:color-mix(in srgb,var(--dsm-qoder-accent) 3%,color-mix(in srgb,var(--dsw-alias-label-primary,#e6e6e6) 12.5%,var(--dq-base)))')
    // 减法后表体与成员卡同色，不再另起第四档灰；行间由 1px 线区分。
    expect(palette).toContain('--dq-surface-well:var(--dq-surface-1)')
    // 只给内嵌形态：侧边栏整页与旧分区保留已经验收过的全局色阶。
    expect(QODER_CARD_CSS).toContain('--dq-base:var(--dsw-alias-bg-layer-2,#1f2024)')
    // 已验收的冷蓝强调色不动。
    expect(QODER_CARD_CSS).toContain('--dsm-qoder-accent:#6f8df7')
    // 内层还在直接用宿主亮一档的 bg-layer-2/3 起色会在新卡片上变成亮斑，必须接回三档面。
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-model,\n.dsm-qoder-embedded .dsm-qoder-diag{background:var(--dq-surface-1)}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-campaign-row{background:var(--dq-surface-1)}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-save-bar,')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-select,')
  })

  it('内嵌账号池：模式条开关右对齐，账号动作收进下拉，批量按钮行与表体同底色', () => {
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-embedded .dsm-qoder-pool-modebar-row > .sw{order:2;margin-left:auto;flex:none}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-tools-pop{')
    expect(QODER_CARD_CSS).toContain('position:absolute;top:calc(100% + 6px);right:0;left:auto;')
    expect(QODER_CARD_CSS).toContain('width:max-content;padding:6px;')
    expect(QODER_CARD_CSS).toContain('width:28px;height:28px;')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-table td.dsm-qoder-pool-row-actions{padding-left:4px;padding-right:6px}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-table{table-layout:auto;width:100%}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-tools-pop .dsm-qoder-bar-actions{display:contents}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-rank-auto{display:none}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-head .dsm-qoder-pool-tools-menu{margin-left:auto;position:relative}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-current-tag{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-table td.dsm-qoder-pool-row-actions{width:1%}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-delete-confirm{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-region-enable-bar{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-embedded-region-row{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-region-enable-bar-switch{margin-left:auto}')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-tab-cell{background:var(--dq-surface-2)}')
    expect(QODER_CARD_CSS).toContain('background:color-mix(in srgb,var(--dsm-qoder-accent) 30%,var(--dq-surface-2));\n  box-shadow:none;')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-embedded .dsm-qoder-pool-members-head{background:transparent}')
  })

  it('模型列表不给自己加高度上限，也不自己滚动 —— 全部模型都要露出来', () => {
    // 用户要求：「模型的页面，所有模型要全部呈现，不用滚动条」。
    //
    // 这条规则在本仓库里从来没有 `max-height`（同族 workbuddy 曾经有
    // `max-height:520px; overflow-y:auto`：20 多条目录只露七八行，剩下的藏在一条
    // 需要先发现、再去拖的**第二条**滚动条后面 —— 而外面那层面板本来就会滚）。
    // 所以这里钉的是「别长回来」：一旦有人顺手加一条统一高度的规则，这里立刻转红。
    const rule = ruleOf(QODER_CARD_CSS, 'dsm-qoder-model-list') ?? ''
    expect(rule, '.dsm-qoder-model-list 规则应当存在').toContain('display:flex')
    expect(rule, '模型列表不得给自己设高度上限').not.toContain('max-height')
    expect(rule, '模型列表不得自己滚动（外层页面已经会滚）').not.toContain('overflow-y')
    // `overflow:hidden` 必须**留着**，它是有作用的而不是残留：圆角由这个带边框的
    // 盒子画，不裁剪的话首行与末行会用方角盖住圆角。只断言「没有上限」会让它在
    // 日后被当成冗余清掉。
    expect(rule, '圆角裁剪必须保留').toContain('overflow:hidden')
  })

  it('别家行上的胶囊逐条复现宿主 Tag 的几何，且不加描边、不截断', () => {
    // 这颗胶囊画的是**宿主导出的数据**（`model.badge`），外观必须与宿主自己的
    // fallback 一致 —— 同一行里两颗胶囊并排时，差一个像素都看得出来。
    // 逐条抄自 Tag.module.css（0.2.2-rc.1），见 host-badge.tsx 的注释。
    const chip = ruleOf(QODER_CARD_CSS, 'dsm-qoder-model-label-host-badge') ?? ''
    expect(chip).toContain('display:inline-flex')
    expect(chip).toContain('padding:1px 8px')
    expect(chip).toContain('border-radius:999px')
    expect(chip).toContain('font-size:11px')
    expect(chip).toContain('line-height:17px')
    expect(chip).toContain('font-weight:500')
    expect(chip).toContain('white-space:nowrap')
    // 宿主那颗**没有描边**；加了描边就与它并排的两颗不一致。
    expect(chip).not.toContain('border:')
    // 同理**不截断**：截成「限时免…」比不显示更糟。
    expect(chip).not.toContain('max-width')
    expect(chip).not.toContain('text-overflow')
    // 名字会省略号截断，胶囊必须不被压缩。
    expect(chip).toContain('flex:none')
  })
})

describe('QODER_CARD_CSS template literal', () => {
  /**
   * The stylesheet is a template literal, so a stray backtick inside it
   * TERMINATES the string early — and TypeScript does not complain, because
   * what follows still parses as valid syntax. The result is a silently
   * truncated CSS bundle: every rule after the backtick is gone, so those
   * elements fall back to browser defaults with no error anywhere.
   *
   * That is not hypothetical. It happened in the sibling plugin
   * (dsh-connect-workbuddy) while reworking the busy veil's colours: the new
   * comments quoted CSS tokens in backticks, the literal split at the first
   * one, and the veil block vanished. typecheck and the build both passed;
   * only the "every class is styled" guard noticed.
   *
   * So the check is on the SOURCE, not the extracted string: parse the file and
   * count its top-level statements. A regex or `toContain` against the
   * extracted string cannot catch this — truncation makes the extracted string
   * simply SHORTER, and every selector the guard knows about is still in the
   * part that survives.
   */
  it('leaves no stray statements behind, which is what truncation produces', () => {
    // A stray backtick inside the literal ends the string early, and the rest
    // of the stylesheet is then parsed as UNRELATED SYNTAX rather than as CSS.
    // Neither typecheck nor the build complains: the file is still valid TS,
    // it just exports a stub stylesheet and a pile of junk expression
    // statements.
    //
    // So count the file's top-level statements. A healthy styles.ts declares
    // its CSS exports and nothing else; truncation turns the remainder into
    // dozens of expression statements, one per token.
    const source = readFileSync(fileURLToPath(new URL('src/client/styles.ts', repoRoot)), 'utf8')
    const sf = ts.createSourceFile('styles.ts', source, ts.ScriptTarget.ESNext, true)
    const strays = sf.statements.filter(st => !ts.isVariableStatement(st))
    expect(strays.map(st => ts.SyntaxKind[st.kind])).toEqual([])
    expect(sf.statements.length).toBe(2)
  })

  it('still carries the veil rules the shared busy overlay depends on', () => {
    // Belt and braces for the same defect: if the literal is ever truncated
    // again, these selectors disappear from the extracted CSS.
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-veil{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-veil-card{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-veil-spinner{')
  })

  it('遮罩用的是宿主令牌，不是本文件的自造值（对齐 workbuddy 4.4.2）', () => {
    // 逐条钉在**规则自己的声明体**上，而不是 `toContain` 全文：这些令牌
    // （尤其 `--dsw-alias-bg-layer-2`）在文件别处大量出现，全文包含断言即使
    // 把遮罩退回自造值也照样通过 —— 那是空转。变异验证：把卡片底色改回
    // `--dsw-alias-bg-primary` 时，只有下面这种按规则取的断言会转红。
    const veil = ruleOf(QODER_CARD_CSS, 'dsm-qoder-veil')
    expect(veil).toContain('background:var(--dsw-alias-bg-mask-1')
    expect(veil).toContain('backdrop-filter:var(--dsw-mask-blur)')
    // 自造的黑幕与「没有主题意识的」写死值不许回来。
    expect(veil).not.toContain('rgba(0,0,0,.38)')

    const card = ruleOf(QODER_CARD_CSS, 'dsm-qoder-veil-card')
    expect(card).toContain('background:var(--dsw-alias-bg-layer-2')
    expect(card).toContain('box-shadow:var(--dsw-elevation-prominent')
    // `--dsw-alias-bg-primary` 在宿主令牌集里**根本不存在**，用它等于一路回退
    // 到近黑板子 —— 这正是用户看到「黑底看不清字」的根因。
    expect(card).not.toContain('--dsw-alias-bg-primary')

    const hint = ruleOf(QODER_CARD_CSS, 'dsm-qoder-veil-hint')
    expect(hint).toContain('color:var(--dsw-alias-label-secondary')
    expect(hint).not.toContain('label-tertiary')
  })

  it('spinner 是宿主同款弧线 + 1.5s 节奏，降级为静态弧线', () => {
    // 旧实现是 18px CSS border 环、`.7s` 匀速转 —— 比宿主自己的状态转圈快近
    // 一倍，放在一起明显不同拍。这条把「形状 + 节奏 + 降级」一起钉住。
    const spinner = ruleOf(QODER_CARD_CSS, 'dsm-qoder-veil-spinner')
    expect(spinner).toContain('animation:dsm-qoder-veil-spin 1.5s linear infinite')
    expect(spinner).not.toContain('border:2px solid')
    // 几何与 dash 呼吸在子元素上（track / arc）。
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-veil-spinner-track')).toContain('opacity:.25')
    expect(ruleOf(QODER_CARD_CSS, 'dsm-qoder-veil-spinner-arc')).toContain('stroke-dasharray:12 150')
    // keyframes 必须两条都在：只有 spin 没有 dash 就成了匀速硬转。
    expect(QODER_CARD_CSS).toContain('@keyframes dsm-qoder-veil-dash{')
    expect(QODER_CARD_CSS).toContain('@keyframes dsm-qoder-veil-spin{')
    // 静态弧线降级（reduced-motion），不能退成「animation:none 但留个环」。
    expect(QODER_CARD_CSS).toContain('stroke-dasharray:18 150;stroke-dashoffset:-3')
  })

  it('区域切换轨道是统一中性抬升面，未选中的国际版格不再透出半透明黑底', () => {
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-tabs{background:var(--dq-surface-1);border-color:var(--dq-line)')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-tab-cell{background:transparent}')
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-tab-cell:not(.dsm-qoder-tab-cell-active):hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#e6e6e6) 4%,transparent)}')
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-tab-cell-active,.dsm-qoder-tab-cell-active:hover{background:color-mix(in srgb,var(--dsm-qoder-accent) 11%,var(--dq-surface-2))')
  })

  it('区域切换行与活动摘要行之间保留 14px 呼吸间距', () => {
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-campaigns{margin-top:14px}')
  })

  it('勾选列的数据格与表头同轴居中', () => {
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-pool-table td.dsm-qoder-pool-check-cell{text-align:center}')
  })

  it('内嵌模式条标签不换行，长状态独占剩余空间并截断', () => {
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-embedded .dsm-qoder-pool-modebar-row > .dsm-qoder-pool-modebar-label{\n  order:0;flex:none;white-space:nowrap\n}')
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-embedded .dsm-qoder-pool-modebar-row > .dsm-qoder-pool-auto-checkin-status{\n  order:1;flex:1 1 auto;min-width:0\n}')
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-embedded .dsm-qoder-pool-modebar-row > .dsm-qoder-pool-modebar-state,\n.dsm-qoder-embedded .dsm-qoder-pool-modebar-row > .dsm-qoder-pool-dirty{order:1;min-width:0}')
  })

  it('内嵌成员表四角圆角、主按钮柔和蓝底、添加 PAT 弹窗走 portal', () => {
    expect(QODER_CARD_CSS)
      .toContain('border-radius:12px;border-top:1px solid var(--dq-line);')
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-pool-checkin-no-activity{color:var(--dsw-alias-label-secondary,#c6c9d0)}')
    expect(QODER_CARD_CSS)
      .toContain('.dsm-qoder-embedded .dsm-qoder-pool-members-head .dsm-btn-primary{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-addpat-portal{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-credits-popover{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-pool-credits-btn{')
    expect(QODER_CARD_CSS).toContain('.dsm-qoder-pool-probe-ok .dsm-qoder-pool-status-dot{background:#22c55e}')
  })
})
