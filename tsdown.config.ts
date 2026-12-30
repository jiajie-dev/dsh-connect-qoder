import type { UserConfig } from 'tsdown'
import { buildDefine, packageIdentity } from './build-define.mjs'

/**
 * Read the package identity once. Both the browser bundle's module id and the
 * injected version derive from it, so a rename cannot leave one of them behind.
 */
const PACKAGE = packageIdentity as { name: string, version: string }

/**
 * The browser bundle's `window.__ModuleLoader__` id.
 *
 * **It must equal `package.json` `name`** — NOT the Loader entry id. The shell's
 * client module roster keys every row by the package name it reads out of the
 * package manifest (`resolveMeta` → `packageName`), and the module loader pairs
 * a bundle's *declared* id with that row to remember its revision and to
 * invalidate it on rebuild (`graphRows` / `reloadTargets` are both keyed by it).
 *
 * Declare anything else and the registration can never be tied back to its row:
 * the stale factory is never evicted, and the next execution of the bundle
 * throws `client-modules: duplicate factory registration for "<id>"`. That is
 * exactly what a rename to the scoped `@dmh2002/dsh-connect-qoder` broke — the
 * package name moved, this constant did not, and the plugin stopped activating.
 *
 * The Loader entry id (`cordis.patch.yml`'s `id:`) is a DIFFERENT, deliberately
 * stable identifier: it backs the settings namespace and the `/plugins/<id>/…`
 * routes, and is not this value.
 */
export const PLUGIN_ID: string = PACKAGE.name

/** The npm version, injected into `src/version.ts` at build time. */
const PACKAGE_VERSION = PACKAGE.version

/**
 * Build-time constants injected into the source (`src/version.ts`), shared by
 * all three configs via `build-define.mjs`.
 */
const BUILD_DEFINE = buildDefine

/**
 * Client-side packages must stay external: the shell registers them in its
 * module loader. Bundling `react-dom` inlines CJS builds that throw
 * `process is not defined` at module-evaluation time in the browser.
 */
const CLIENT_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-locale/client',
  '@deepseek-ai/dsh-client-ui-settings-plugins/client',
  '@deepseek-ai/dsh-client-ui-primitives',
] as const

export default [
  {
    entry: { index: 'src/index.ts', bin: 'src/bin.ts' },
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: true,
    clean: true,
    define: BUILD_DEFINE,
    deps: {
      neverBundle: [
        '@earendil-works/pi-ai',
        '@deepseek-ai/schemastery',
        '@deepseek-ai/cordis',
        '@deepseek-ai/dsh-atomic-write',
        '@deepseek-ai/dsh-attachment',
        '@deepseek-ai/dsh-home-paths',
        '@deepseek-ai/dsh-host-webserver',
        '@deepseek-ai/dsh-llm',
        '@deepseek-ai/dsh-llm-pi-ai',
        '@deepseek-ai/dsh-settings',
      ],
    },
  },
  {
    entry: { client: 'src/client/index.tsx' },
    outDir: 'lib',
    format: ['cjs'],
    platform: 'browser',
    dts: false,
    clean: false,
    define: BUILD_DEFINE,
    deps: { neverBundle: [...CLIENT_EXTERNALS] },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
] satisfies UserConfig[]
