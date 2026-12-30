# 历史底稿归档

这里放**已经完成、只作溯源**的文档，不随 npm 包发布（`package.json` 的 `files` 不含本目录）：

- `audit/`：早期与同族插件的逐模块对等审计记录（4 份）。
- `DSH-0.2.*-FOLLOWUP.md`：宿主 0.2.x 各次升级的逐包 diff 与实测证据（5 份）。结论已沉淀进 `pnpm-workspace.yaml` 的 overrides 注释与 `CHANGELOG.md`。
- `RELEASE_EXPERIENCE.md`：发布实操踩坑记录（2FA、暂存发布、代理缓存等）。现行发布规则以根目录 `RELEASING.md` 为唯一权威。

> 归档文档中的 `@dmh2002/dsh-connect-qoder` 是**历史 npm 作用域**；现行包名为 `@jiajie-dev/dsh-connect-qoder`。不要照抄归档里的安装命令。
