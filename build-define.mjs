/**
 * 构建期常量的唯一来源（tsdown / vitest / preview 三处配置共用）。
 *
 * 三份配置各读一次 `package.json` 再各拼一份 define 时，改了其中一处就会
 * 让测试与产物看到不同的包名或版本；这里只读一次，三处一律 import。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const packageIdentity = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
)

export const buildDefine = {
  __DSH_QODER_VERSION__: JSON.stringify(packageIdentity.version),
  __DSH_QODER_PACKAGE_NAME__: JSON.stringify(packageIdentity.name),
}
