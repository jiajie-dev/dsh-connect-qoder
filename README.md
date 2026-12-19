# dsh-connect-qoder

把 Qoder（通义灵码国内版 / 国际版）模型接入 DeepSeek Harness，提供多账号池、每日签到、积分读数与模型管理。

[English](README.en.md) · [更新日志](CHANGELOG.md) · [PAT 说明](docs/PAT.md) · [隐私规则](docs/PRIVACY.md) · [问题反馈](https://github.com/jiajie-dev/dsh-connect-qoder/issues)

<img src="docs/assets/dsh-connect-qoder-usage-card.png" width="640" alt="Qoder 插件界面示意（早期版本）：国内版 / 国际版、账号池、签到与模型管理" />

> 上图为早期版本界面示意。当前配置已嵌入插件详情页（深色主题），在「国内版 / 国际版」tab 下直接设置，不再在插件列表卡片里展开。

## 功能

- 国内版 / 国际版分开管理，配了 PAT 才显示对应模型。
- 多 PAT 账号池：按可用性、临期积分与用户手动顺序排序，失败时自动换号；也可逐个测试、签到。
- 积分与活动：显示余额与临期提示（不显示具体到期时刻）；活动原样展示，不混加专属积分包。
- 模型管理：刷新目录、勾选模型、查看倍率 / 上下文 / 思考档位，逐模型测试。
- 本地安全：PAT 只在本机使用；对外请求走本地 shim 与 cosy 会话，不进入 pi-ai。

## 安装

当前仓库版本尚未发布 npm，请从本仓库安装：

```bash
git clone https://github.com/jiajie-dev/dsh-connect-qoder.git
cd dsh-connect-qoder
pnpm install
pnpm run check
dsh plugin --profile desktop add .
```

安装后的包名是 `@jiajie-dev/dsh-connect-qoder`；DSH 内的设置命名空间与路由仍是 `dsh-connect-qoder`，已有配置不会丢。重启 DSH，打开主窗口左侧导航的「插件」，进入「已安装」中的 Qoder 详情/介绍页，配置区会直接显示在说明下方；在「国内版 / 国际版」两个 tab 里添加 PAT，再从 Qoder 刷新模型。

## 配置要点

- PAT：国内版用 `QODERCN_PERSONAL_ACCESS_TOKEN`，国际版用 `QODER_PERSONAL_ACCESS_TOKEN`；插件详情页里保存的 PAT 优先。详细步骤见 [docs/PAT.md](docs/PAT.md)。
- 账号池：开启后按可用性、临期积分、用户排序决定服务账号；失败时依次换号。签到与测试是手动动作，池为空时不执行。
- 自动签到：`autoCheckin` 默认关闭；按 10:00 窗口先读活动状态（claimStatus / 先读活动状态）再领取，进度写入 `.qoder-auto-checkin.<region>.json`（issue #36）。
- 窗口时刻：签到窗口写入 `.qoder-pool.<region>.json` 的 `windows` 字段；重启后仍可恢复。
- 重试预算：`regions.<region>.retry` 配 `maxRetries`、`initialDelayMs`、`maxDelayMs`；`queueWaitMs: 0 = 关掉`。上游排队时插件最多等申报时长一次再重发（issue #29）。
- 两种排队：`serviceAvailable: true` 表示排队等待、换号有意义；`serviceAvailable: false` 表示上游整体拒服务，换号也无效。
- 配额：套餐到期（`planExpiresAtMs`）不等于积分包 / credit-package 到期，排序只看积分包临期（issue #31）。
- 冷却：上游未给出恢复时刻时记为 `unknown-cooldown`，插件按 30 分钟重试（issue #32）。

## 诊断

```bash
cd ~/.dsh/profiles/desktop
pnpm exec dsh-connect-qoder doctor
pnpm exec dsh-connect-qoder status
```

`doctor` 纯本地；`status` 会读取上游模型目录与用量，需要 PAT。

## 说明

- 本项目仅供个人学习和研究使用，需遵守 Qoder 服务条款。
- 截图与文档使用假数据，规则见 [docs/PRIVACY.md](docs/PRIVACY.md)。
- 致谢与第三方声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- MIT © LaoDing，详见 [LICENSE](LICENSE)。
