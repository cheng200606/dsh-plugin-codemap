# 上线检查清单 · dsh-plugin-codemap

> 2026-12-03 · 0.14.0 候选包。当前验收进度见 [迭代记录](v0.14-iteration-plan.md)，三版 DSH 的候选包安装和关键 Web 路径已验，DSH 0.2.2-rc.5 的 0.13.0 → 0.14.0 → 0.13.0 回退已验。正式发布和市场安装仍未执行。下文保留 0.13 的历史检查结果。

> 面向 DeepSeek Harness 插件社区发布。逐项打勾，全部通过再发布。
> 当前状态（0.13.0）：**本地全部通过**——质量闸门 `npm run check` 全绿、文档事实守卫 0 命中、打包演练通过；**发布动作待凭据**：本会话 `npm whoami` 返回 `ENEEDAUTH`（无法登录 npm），且本机无法连通 `github.com`（`git ls-remote` 连接失败），因此代码已提交到本地（`d04345d`）但**尚未推送**；GitHub 仓库已存在并已填好 owner。

---

## 1. 清单与打包配置

| # | 检查项 | 状态 | 证据 |
|---|---|---|---|
| 1.1 | `package.json` 的 `name` 为 `dsh-plugin-codemap`（npm 可用名） | ✅ | `npm view dsh-plugin-codemap` 可查到，npm latest 0.12.1（0.13.0 **待发布**） |
| 1.2 | `version` 单调递增（0.14.0） | ✅ | `package.json` / `src/version.js` / `client.js` 三处一致，`scripts/check-version.mjs` |
| 1.3 | 不含 `private: true`（否则无法发布） | ✅ | `npm pack --dry-run` 成功 |
| 1.4 | `dsh.bundle.patch` 指向 `./cordis.patch.yml` | ✅ | `verify-package.mjs` 断言 |
| 1.5 | `cordis.patch.yml` 的 patch 行 `id: codemap` / `name: 'dsh-plugin-codemap'` | ✅ | 同上 |
| 1.6 | `dsh.client.platform: "web"` | ✅ | 同上 |
| 1.7 | `engines.dsh` 给出区间 `>=0.2.1-rc.5 <0.3.0-0` | ✅ | 市场用它做兼容性判定 |
| 1.8 | `dsh.compatibility.dshReleases` 列出已实测版本 | ✅ | 0.2.1-rc.5 / 0.2.2-alpha.2 |
| 1.9 | `keywords` 含 `dsh-plugin` 与 `deepseek-harness`（市场检索依据） | ✅ | 同社区包（`dsh-meme` 等）一致 |
| 1.10 | `files` 白名单包含 index.js / client.js / client / src / scripts / locale / icon / LICENSE / README | ✅ | `npm pack --dry-run` 51 个文件、解包 867.6 kB、打包 222.9 kB |
| 1.11 | `publishConfig.access: public` | ✅ | `package.json` |
| 1.12 | `icon` 字段指向包内图标 | ✅ | `icon.svg`（知识图谱图形） |
| 1.13 | `locale/{zh,en}.json` 提供市场展示的标题与描述 | ✅ | 标题「代码地图」/ CodeMap |
| 1.14 | 无 `peerDependencies`（插件不 import 宿主包） | ✅ | 市场兼容缓存显示 `peerDependencies: {}` |
| 1.15 | `prepublishOnly` 自动校验陈旧、版本、文档事实并演练打包 | ✅ | `npm publish` 会先跑 `check:client` + `check:version` + `check:docs` + `verify:package` |
| 1.16 | 配置面无死键（`concurrency` / `autoUpdate` 已删除） | ✅ | `src/config.js` 12 键，`test/unit-config.mjs` 断言 |

## 2. 产物完整性（社区安装演练）

| # | 检查项 | 状态 | 证据 |
|---|---|---|---|
| 2.1 | `npm pack` 能产出 tarball | ✅ | `scripts/verify-package.mjs` |
| 2.2 | tarball 在**空目录**中 `npm install` 成功 | ✅ | 同上（干净 consumer 目录） |
| 2.3 | 安装后包含 index.js / client.js / cordis.patch.yml / icon.svg / locale | ✅ | 同上逐项断言 |
| 2.4 | 安装后 `src/`、`client/` 源码齐全 | ✅ | 同上 |
| 2.5 | 从安装产物加载插件：服务、4 个工具、`/codemap` 命令、`codemap:policy` 全部注册 | ✅ | 同上（假宿主上下文启动） |
| 2.6 | 安装产物中的 `client.js` 可编译且带正确版本号 | ✅ | `new Function(bundle)` |
| 2.7 | 零运行时依赖 | ✅ | `dependencies` 为空 |
| 2.8 | 持续集成在每次 push / PR 上跑同一套闸门 | ✅ | `.github/workflows/ci.yml`（`npm run check` + `npm run verify:package`） |

## 3. 功能回归

| # | 检查项 | 状态 | 证据 |
|---|---|---|---|
| 3.1 | `npm run check`（陈旧检测 + 版本 + 文档事实 + 三套自检 + e2e） | ✅ | local-e2e 52 项、client-graph 12 项、unit-config 10 项全绿 |
| 3.2 | 真实 DSH Web 实例加载插件并渲染面板 | ✅ | 面板 10 页 / 10 卡 / 155 引用 / 100% fresh |
| 3.3 | 浏览器回归（Playwright） | ✅ | `test/ui-e2e.mjs` 20 项，0 console error |
| 3.4 | 生成产物落在 `.dsh/codemap/`，路由为 `/api/codemap/*` | ✅ | 实机生成结果 |
| 3.5 | 模型工具名与命令名与清单一致 | ✅ | `codemap_search/read/generate/status`、`/codemap`（含 `doctor` 子命令） |
| 3.6 | 自检命令能定位安装/配置问题 | ✅ | `/codemap doctor` 六项检查：版本三源 / 客户端陈旧 / 产物状态 / 工作区信任 / 注册计数 / 配置面 |

## 4. 文档与素材

| # | 检查项 | 状态 |
|---|---|---|
| 4.1 | README 含定位、截图、安装、用法、安全边界、开发、兼容性、License | ✅ |
| 4.2 | README 中英文双版（社区搜索友好） | ✅ |
| 4.3 | 封面图 + 三张功能截图 | ✅ `docs/assets/cover.png` 等 |
| 4.4 | LICENSE（MIT） | ✅ |
| 4.5 | `.gitignore` 排除 `.dsh/`、`.qoder/`、`node_modules/`、日志、测试产物 | ✅ |
| 4.6 | 技术文档随包外发布（`docs/`） | ✅ 随仓库发布（`files[]` 只含运行时资产，文档在仓库与 GitHub 上） |
| 4.7 | 文档内无 v0.12 改名前的旧标识残留（旧斜杠命令名 / 旧工具名 / 旧规划文件名 / 旧导出目录名） | ✅ `npm run check:docs` 0 命中（禁词 + 实时事实 + 版本串三类规则） |
| 4.8 | 版本号在仓库 / npm / 市场三处一致 | ⏳ 仓库 0.13.0；npm 已发布 0.12.1（**待发布** 0.13.0）；市场索引仍指向 0.12.1，见 `docs/release-state.json` |

## 5. 发布动作（需要账号凭据）

| # | 动作 | 命令 | 状态 |
|---|---|---|---|
| 5.1 | 创建 GitHub 仓库（公开） | `gh repo create dsh-plugin-codemap --public --source . --remote origin --push` | ✅ 已完成（`github.com/cheng200606/dsh-plugin-codemap`） |
| 5.2 | 回填 `package.json` 的 owner | `homepage` / `repository` / `bugs` | ✅ 已填 `cheng200606` |
| 5.3 | 提交并推送 0.13.0 | `git commit -am "feat: v0.13 可推广性收口"` → `git push origin main` | 🟡 **已提交本地**（`d04345d`，36 个文件），⏳ 待推送（本会话无法连通 github.com） |
| 5.4 | 打 tag 并推送 | `git tag -a v0.13.0 -m "CodeMap 0.13.0"` → `git push origin v0.13.0` | ⏳ 待执行（tag 未创建，避免本地 tag 与未发布的 npm 版本对不上） |
| 5.5 | npm 登录 | `npm login`（registry 需切到 `https://registry.npmjs.org`） | ⏳ 本会话无凭据（`npm whoami` → `ENEEDAUTH`） |
| 5.6 | 发布到 npm | `npm publish --access public`（或推 tag 触发 `.github/workflows/release.yml`） | ⏳ 待凭据；workflow 已就绪（需仓库 secret `NPM_TOKEN`） |
| 5.7 | 更新市场索引与社区条目 | `market/index.json` 的 `versions` 追加 0.14.0 + `market/community-entry.yml` | ⏳ 待 npm 发布后执行（先发布再改索引，避免索引指向不存在的版本） |
| 5.8 | 社区搜索验证 | 搜 `codemap` / `dsh-plugin-codemap` → 安装 → 面板出现「代码地图」 | ⏳ 待发布 |
| 5.9 | 打 GitHub Release（附 CHANGELOG 摘要） | `gh release create v0.13.0` | ⏳ 待发布 |

> 发布顺序固定：**提交 → 打 tag → npm publish → 市场索引 → GitHub Release**。索引必须晚于 npm 发布，否则市场会把用户引到一个不存在的版本。

## 6. 发布后回滚

```bash
npm deprecate dsh-plugin-codemap@0.12.1 "存在严重问题，请升级到 0.13.0"
npm unpublish dsh-plugin-codemap@0.12.1     # 72 小时内可撤回
git tag -d v0.12.1 && git push --delete origin v0.12.1
```

## 7. 已知遗留（下一轮处理）

| # | 遗留 | 影响 | 计划 |
|---|---|---|---|
| 7.1 | 27 个模块中只有 7 个有直接断言（其余仅经服务间接覆盖） | 回归防护偏薄 | v0.14 补模块级单测，见质量评分卡 §5 |
| 7.2 | 后台队列尚未接入；当前返回真实的同步执行状态 | 大仓库生成请求仍为同步 | 等提交、取消与插件卸载契约验收后再接入 |
| 7.3 | 降级页 `src/panel-page.js` 单语且无障碍不达标 | 客户端半体不可用时体验降级明显 | v0.14 补 i18n + a11y |
| 7.4 | 主面板长列表未虚拟化 | 数百页时 DOM 膨胀 | v0.14 虚拟化 |
| 7.5 | 本轮未做 Playwright 真机键盘/读屏验证（焦点陷阱等改动只经代码审查） | 无障碍改动缺真机回归 | 有 `DSH_WEB_URL` 环境时跑 `node test/ui-e2e.mjs` |

## 8. 本轮门禁结果（A1–A8）

| # | 门禁 | 结果 |
|---|---|---|
| A1 | `npm run check` 全绿 | ✅ local-e2e 48 / client-graph 12 / unit-config 10 / 文档守卫 0 命中 / 版本三源一致 |
| A2 | `npm run verify:package` 通过 | ✅ 23 项断言全绿（打包 → 空目录安装 → 真加载 → 断言注册） |
| A3 | `npm run check:docs` 0 命中 | ✅ `docs facts ok (67 files, 11 live facts)` |
| A4 | `client.js` 与 `client/` 一致 | ✅ `client.js is up to date (10 parts)` |
| A5 | 版本三源一致 | ✅ `package.json` / `src/version.js` / `client.js` = `0.13.0` |
| A6 | 质量评分卡复评 | ✅ 总分 3.9（目标 ≥3.6）、稳定性 4.0（≥3.5）、文档 4.3（≥4.0）；⚠️ 总分未达「优秀」线 4.0 |
| A7 | npm / 市场与仓库版本一致 | ⏳ **未达成**：仓库 0.13.0、npm latest 0.12.1、市场索引 0.12.1（无凭据，待发布） |
| A8 | CI 首跑结果 | ⏳ 本地无法运行 GitHub Actions；工作流已就绪，首次推送后由 CI 产出结论 |
