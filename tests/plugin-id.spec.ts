/**
 * 客户端 bundle 的模块 id 必须等于 `package.json` 的 `name`。
 *
 * 这一条在 2026-10-12 把插件整个搞挂过：包名从 `dsh-connect-qoder` 改成带 scope 的
 * `@dmh2002/dsh-connect-qoder`，而 `tsdown.config.ts` 里的 `PLUGIN_ID` 是**硬编码**的
 * 旧名。于是：
 *
 *   1. shell 的客户端模块花名册按**包名**（`resolveMeta` → `packageName`）给每一行
 *      建键；bundle 里声明的 id 却还是旧名 —— 两者对不上；
 *   2. 模块加载器靠「bundle 声明的 id ↔ 花名册行的 id」配对来记住 revision 并在重建时
 *      invalidate（`graphRows` / `reloadTargets` 都以它建键）。对不上就**永远不失效**；
 *   3. 于是 bundle 第二次执行时抛
 *      `client-modules: duplicate factory registration for "dsh-connect-qoder"`，
 *      整个 entry 激活失败（用户在设置页看到「启用失败 … failed to import」）。
 *
 * 这个 bug 单元测试完全看不见（所有测试都是绿的），只有真机激活才会暴露 —— 所以
 * 这里用一条**构建配置层**的守卫把它钉住：改包名就必须同时改 id，否则测试红。
 */

import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import configs, { PLUGIN_ID } from '../tsdown.config.ts'
import { QODER_PACKAGE_NAME } from '../src/version.ts'
import { QODER_SETTINGS_NS } from '../src/status-paths.ts'

/**
 * `lib/` is gitignored and `pnpm run check` runs tests BEFORE the build, so on a
 * clean checkout there is no bundle to inspect. The artifact assertions below are
 * skipped in that case rather than throwing — they exist to catch a *stale*
 * build, which only makes sense once a build exists.
 */
const BUILT_CLIENT = new URL('../lib/client.js', import.meta.url)
const HAS_BUILT_CLIENT = existsSync(BUILT_CLIENT)

function builtClient(): string {
  return readFileSync(BUILT_CLIENT, 'utf8')
}

const PACKAGE = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { name: string }

/** The client bundle config (the one whose entry produces `client.js`). */
function clientConfig(): (typeof configs)[number] {
  const found = configs.find(config => JSON.stringify(config.entry).includes('client'))
  if (found === undefined) throw new Error('tsdown config has no client bundle entry')
  return found
}

describe('client bundle module id', () => {
  it('equals the package name (the shell keys the client roster by package name)', () => {
    expect(PLUGIN_ID).toBe(PACKAGE.name)
  })

  it('is what the client bundle banner actually declares', () => {
    const banner = clientConfig().outputOptions?.banner
    expect(typeof banner).toBe('string')
    expect(String(banner)).toContain(`id: ${JSON.stringify(PLUGIN_ID)}`)
  })

  it('REGRESSION: the unscoped Loader entry id must NOT be used as the module id', () => {
    // `cordis.patch.yml` 的 entry `id` 故意保持不带 scope（它承担设置命名空间与
    // /plugins/<id>/… 路由，改名会孤儿化老配置）。那是**另一个**标识，不能拿来当
    // 客户端模块 id —— 一旦包名带 scope，这俩就不再相等。
    expect(PLUGIN_ID).not.toBe('dsh-connect-qoder')
    expect(PLUGIN_ID.startsWith('@')).toBe(true)
  })

  it.skipIf(!HAS_BUILT_CLIENT)('the built bundle declares the same id (guards against a stale lib/)', () => {
    const built = builtClient()
    // 只读前 200 字符：banner 在文件最前面，避免把 240KB 的 bundle 全量载入。
    expect(built.slice(0, 200)).toContain(`id: ${JSON.stringify(PLUGIN_ID)}`)
  })
})

/**
 * 配置入口的身份：配置正文嵌在主窗口左侧「插件」页的 bundle 详情里
 * （`plugins.bundle.config`），宿主按**构建期包名**寻址，不再注册系统设置分区。
 *
 * 设置命名空间 `QODER_SETTINGS_NS` 仍是不带作用域的 entry id：保存的配置、
 * `/plugins/<id>/…` 路由与 `settingsScope` 都靠它，不能改成包名。两套身份
 * 各司其职：
 *  - 配置正文槽位 key = `QODER_PACKAGE_NAME`（包名改名/写错会静默不渲染）；
 *  - 设置命名空间 = `QODER_SETTINGS_NS`（改错会让老配置变孤儿）。
 */
describe('plugin detail configuration identity', () => {
  it('the section id is the unscoped Loader entry id, not the package name', () => {
    expect(QODER_SETTINGS_NS).toBe('dsh-connect-qoder')
    expect(QODER_SETTINGS_NS).not.toBe(PACKAGE.name)
  })

  it('the build-injected runtime package name equals package.json name', () => {
    // 浏览器半侧运行时读的就是这个常量；它由构建期 define 注入（vitest 里由
    // vitest.config.ts 镜像注入），所以不可能与包名漂移。model label 与插件市场
    // 退路都按它寻址。
    expect(QODER_PACKAGE_NAME).toBe(PACKAGE.name)
  })

  it('配置正文挂在 plugins.bundle.config 的包名 key 上，系统设置分区注册已移除', () => {
    const source = readFileSync(new URL('../src/client/index.tsx', import.meta.url), 'utf8')
    expect(source).toContain("name: 'plugins.bundle.config'")
    expect(source).toMatch(/name: 'plugins\.bundle\.config',\s*\n\s*key: QODER_PACKAGE_NAME,/)
    expect(source).toContain("surface: 'embedded'")
    // 不再声明设置分区或导航图标注册，防止旧入口复活。
    expect(source).not.toContain("registerSection")
    expect(source).not.toContain("settings.section.icon")
  })

  it('does not fall back to a capability probe (a false probe is silent death)', () => {
    // 兄弟项目 2.1.16/2.1.17 的教训：`typeof ctx.slots.specOf === 'function'` 这类
    // 探测恒为 false（那个访问器不在 `ctx.slots` 上），整段注册被跳过，界面上没有
    // 任何痕迹也不报错。`slots.inject()` 本身就是探测 —— 宿主没声明槽位时它只等待。
    const source = readFileSync(new URL('../src/client/index.tsx', import.meta.url), 'utf8')
    // 注释里会提到那条教训（`typeof ctx.slots.specOf === 'function'`），所以断言
    // 的是「没有任何地方真的去调用它」。
    expect(source).not.toMatch(/slots\.specOf\s*\(/)
  })

  it.skipIf(!HAS_BUILT_CLIENT)('the built bundle carries the bundle-config registration and no settings-section entry (guards against a stale lib/)', () => {
    const built = builtClient()
    expect(built).toContain('"plugins.bundle.config"')
    // 系统设置入口已取消，旧字符串不能还在产物中。
    expect(built).not.toContain('"settings.section"')
    expect(built).not.toContain('"settings.section.icon"')
    // 同一份配置只保留一个编辑入口：不注册行级配置槽。
    expect(built).not.toContain('"plugins.row.config"')
  })
})
