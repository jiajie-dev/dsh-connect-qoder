# 仓库守则（AGENTS.md）

> 给**在本仓库里干活的人（和 AI 助手）**看的一页。只管两件事：
> **别把私货带进仓库**、**改完必须验证**。其余流程见 `RELEASING.md`。

## 一、隐私：这是硬约束

**动手前先读 [`docs/PRIVACY.md`](docs/PRIVACY.md)。** 一句话版本：

> 凡是进了仓库的东西，用户装一次包就落到他的磁盘上，也永远留在 git 历史与
> npm 的每一份 tarball 里。**发出去就收不回来。**

写代码、写文档、拍截图时，以下内容**一律用假值**（完整清单见 `docs/PRIVACY.md` §1）：

- 真实邮箱 / 手机号 / 上游昵称 → `account-a`、`account-a@example.com`
- 真实账号显示名 → `acct-demo`
- **账户财务状态：积分余额、套餐档位、到期时刻** → `888`、`01/01/2027`
- **凭据本体**：PAT（`pt-…`）、`access_token`、`ghp_…`、npm `_authToken`、私钥 → 一律不写
- 凭据指纹 `pat-<16 位 hex>` → `pat-0123456789abcdef`
- 本机绝对路径 → `~` 或 `os.homedir()`
- 凭据库键名 → `QODERCN_ACCOUNT_EXAMPLE`
- 设备标识取值 → `<43 字符，设备身份，已脱敏>`

> **财务数值为什么单列**：这是本项目唯一一次真实泄露的主体，而它**最难被自动化挡住**
> ——「余额 + 到期时刻」这样的数字在测试夹具里到处都是（`{ credits: 100, nearestExpiryMs }`），
> 写一条正则就满屏误报。
> 所以这一类只能靠人：**改图必须同时改正文里引用那张图的数字**，两处一起换。
> 1.19.2 第一版就是图改了、正文与注释里的原样留着，被独立审查判回。

**截图必须先造数据再拍**，遮挡一律用不透明白块或直接换成假值；
**模糊 / 马赛克 / 半透明色块都不算脱敏**——它们保留了字符宽度与亮暗分布。

> 例外：`dingminhua` 与 `@dmh2002/` 是**公开身份**（GitHub 仓库、历史 npm 作用域、
> MIT 版权人），必须留在仓库里；`@dmh2002/` 只出现在历史记录与归档里，现行 npm 作用域
> 是 `@jiajie-dev/`。规则挡的是「它们之外」的账号数据。

**提交前跑**：`pnpm vitest run tests/privacy.spec.ts`（CI 也会跑）。
它挡住的是「又把一个真实邮箱写进 CHANGELOG」这类回退；图片内容它读不了，
**新增或替换 `docs/assets/` 下的图，必须自己打开看一眼实际像素**。

## 二、验证：改完要证明它是对的

- `pnpm run check`（typecheck + test + build）必须绿。**本地绿不等于 CI 绿**：
  CI 跑 ubuntu 与 windows 两条线，Windows 上的文件权限断言与路径分隔符都栽过。
- 修 bug 时**先写一条会失败的测试**，确认它失败，再修到它通过。只加「修完之后
  能过」的断言，证明不了原来的 bug 存在过。
- 涉及 `lib/` 的改动跑一次 `pnpm run build`——注释会随构建进产物，别让
  `lib/` 里留着一份和源码不一致的说明。

## 三、文档：写「为什么」，不只写「什么」

- **CHANGELOG** 记结论与依据（当时的实测数字、失败过的做法），不是 diff 的复述。
- 注释里解释**取舍**：试过什么、为什么没选它、哪条路是错的。这个仓库的
  很多坑只有一次机会被发现，写下来才有价值。
- 不要写「详见第 N 步」这类悬空引用——`RELEASE_EXISTING` 出过一次（当时那个
  文件根本没有第 10 步）。

## 四、发布

完整流程见 [`RELEASING.md`](RELEASING.md)，两条不能忘：

1. **`npm login` 与 `npm publish` 交给维护者在自己终端跑**，AI 不代跑
   （2FA 授权窗口只有约 5 分钟，转述链路必然赶不上）。AI 负责跑检查、改版本号、
   写 CHANGELOG、commit、打 tag、push、核验结果。
2. **发包前必须有人（或一次独立的代理审查）把「本次 diff 里有没有私货」过一遍**，
   并且核验 `npm pack --dry-run` 的清单里没有 `tests/`、`scripts/`、`docs/archive/audit/`。

## 五、目录速查与规则单一来源

| 目录 / 文件 | 职责 |
| --- | --- |
| `src/` | Host 侧运行时（入口 `index.ts`、上游、浏览器路由、账号池逻辑） |
| `src/client/` | 浏览器客户端组件与样式；`locales.ts` 是 **UI 文案** |
| `locale/*.json` | **宿主包元数据**（`meta.title` / `meta.detail`），不是 UI 文案 |
| `lib/` | `pnpm run build` 生成的**只读产物**，不要手改；注释会随包发布 |
| `tests/` | Vitest 规格与夹具；`tests/fixtures/pi-ai-modern/` 需 `fixture:pi-ai-modern` |
| `scripts/probes/` | 上游探针与夹具提取工具（`*.mjs`），不进发布包 |
| `scripts/previews/` | 视觉预览（`*.preview.tsx`）及其 vitest 配置，不进发布包 |
| `docs/` | 用户文档；`docs/archive/` 是历史底稿，**不随包发布** |
| `icons/` `screenshots.json` | 插件图标与商店截图清单 |
| `market/` | dsh-market 收录用的插件元数据（`jiajie-dev__dsh-connect-qoder.yml`） |

**规则的单一来源**（改规则只改这一处，别在别处再抄一份）：

| 规则 | 权威位置 |
| --- | --- |
| 隐私与脱敏 | `docs/PRIVACY.md` + `tests/privacy.spec.ts`（唯一脱敏实现 `src/redact.ts`） |
| 发布流程 / Release 格式 | `RELEASING.md` §9 |
| 宿主兼容范围 | `package.json` 的 `engines.dsh` + `peerDependencies`，由 `tests/dsh-line.spec.ts` 钉住 |
| 打包内容 | `package.json` 的 `files`（不要用手写清单） |
| 界面设计与交互 | `docs/DESIGN.md` |
| 变更记录 | `CHANGELOG.md`（新版本统一 `### 变更` / `### 验证`，历史不回改） |

> **两个容易混淆的版本号**：本地 typecheck 的宿主基线停在 `0.2.2-rc.5`（见 `pnpm-workspace.yaml`），
> 而 `package.json` 的 `engines.dsh` 放行 `0.4` 整条线；前者只是类型检查用依赖版本，不是兼容上界。
