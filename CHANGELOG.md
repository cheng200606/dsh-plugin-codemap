# Changelog

本文件记录值得用户注意的变更。格式参考 [Keep a Changelog](https://keepchangelog.com/)，版本号遵循 [SemVer](https://semver.org/)。

## [0.14.0] - 待发布

- 增量更新按源码内容、计划与页面证据判断是否重写，并修复缺失的正文。
- 中英文分别保存快照。页面、知识卡和索引写完后切换元数据；生成和导入共用输出目录锁。
- 导入校验路径、语言、条目和大小。面板显示工作区核验结果与检查时间。
- 清单写入失败或发布前取消时，可继续读取上一份完整产物。中文导入会保留旧布局中的英文地图。
- 面板请求后台生成时，在尚未接入任务队列的宿主上如实返回同步结果，不再标记为已提交后台任务。

## [0.13.0] — 2026-11-04

**主题：可推广性收口** —— 把「文档说的」和「代码做的」变成机器可校验的事实，让别人 clone 下来就能自己验证。本轮不发新功能面，全部改动围绕**质量闸门、自诊断、事实一致性与面板可用性**。评分口径见 [质量评分卡](docs/quality-scorecard.md)（总分 2.7 → 3.9 / 5）。

### Added

- **`/codemap doctor` 只读自检**：一条命令体检安装状态——版本三源一致（`package.json` / `src/version.js` / 浏览器端常量）、浏览器端产物是否陈旧、产物目录状态（新鲜/过期/待复核分列 + 引用有效率）、工作区信任、宿主注册计数（服务 1 / 工具 4 / 命令 1 / 提示词 1 / 路由 12）、配置面告警。`/codemap doctor` 子命令已加入命令帮助。
- **质量闸门自动化**：新增 `.github/workflows/ci.yml`（push/PR 主干自动跑 `npm run check` + `npm run verify:package`）与 `.github/workflows/release.yml`（打 tag 后依次校验 → 发布 → 生成 Release，幂等：npm 上已存在该版本则跳过发布）。
- **文档事实守卫** `scripts/check-docs.mjs`：三类检查——禁用旧标识（旧命令名 / 旧工具名 / 旧规划文件名 / 旧导出目录名 / 错误安装命令）、**实时事实**（测试条数、路由条数、工具数、命令子命令数、模块数、配置键数由源码实时计算后与文档比对）、版本串一致性（仓库版本 / 已发布版本 / tag / npm 包版本四种语境分别校验）。纳入 `npm run check` 与 `prepublishOnly`。
- **`docs/quality-scorecard.md`**：五维（功能完整性 / 性能 / 稳定性 / 易用性 / 文档与安装体验）× 每维 4 条判据的 0–5 分评分卡，含 0–5 分锚点、门槛规则、复评流程与下一轮方向及评估依据。
- **`docs/release-state.json`**：机器可读的发布状态（仓库版本 / npm 已发布版本 / 是否待发布），供守卫脚本与文档核对，避免出现「文档说已发布、npm 上还没有」。
- **错误提示双语**：服务端错误体新增 `i18n` 字段（`zh` / `en` 各带 `message` 与 `hint`），顶层 `message`/`hint` 仍保持中文以兼容旧客户端；面板按界面语言渲染，模型侧拿到的是可直接执行的下一步（例：仓库还没有代码地图 → 调 `codemap_generate`）。

### Changed

- **模型侧不再被误导**：4 个模型工具的描述补齐「前置条件」与「何时不要用」；搜索零命中时明确指向 `codemap_generate` / `codemap_status`；提示词不再断言「本仓库一定有代码地图」，改为让模型先用 `codemap_status` 自行判断。
- **配置面去虚构**：移除两个从未被读取的配置键（`concurrency`、`autoUpdate`）；修正 `panelFallbackPage` 的描述（它实际控制的是「是否注册独立降级页路由 `/api/codemap/app`」）；`cordis.patch.yml` 的可配置项从 8 个补齐到 12 个。旧配置行里的这两个键会被忽略，属兼容变更。
- **面板可用性修复**：对话框补焦点管理（打开移焦、Tab 约束、关闭还原、背景 `aria-hidden`）；「重试」现在重放**真正失败的那个动作**而不是重新加载整页；搜索失败不再清空输入框与结果；页面树 / 项目网格 / 空闲态三处空白补上说明文案；加载态加 `role="status"` + `aria-live`；三处被静默吞掉的失败改为一次性提示；窄屏下「重新生成全部」移入「更多」菜单，不再被 CSS 悄悄隐藏。
- **客户端文案同步**：面板帮助与错误提示中的旧命令名已更正为 `/codemap`；清掉 19 个从未被读取的界面文案键。
- **浏览器端产物拼接规则收敛为单一事实源**：新增 `src/client-bundle.js`，`scripts/build-client.mjs` 与运行时自检共用同一份拼接逻辑（产物字节级不变）。

### Fixed

- **文档漂移 129 处清零**：此前文档与代码不一致（旧命令名、旧工具名、旧规划文件名、旧导出目录名、过时测试条数、过时路由条数、坏链接、过时安装命令、已建仓库仍标「待建」等）现已全部修正，并由 `npm run check:docs` 在每次变更时强制复核。
- **安装路径纠正**：README 英文段的 `npm install -g dsh-plugin-codemap` 改为 DSH 实际安装方式 `dsh plugin add dsh-plugin-codemap`。

### Known limitations

- 本版本**尚未发布到 npm 与插件市场**（仓库版本 0.13.0 / npm latest 0.12.1），原因见 `docs/release-state.json`；市场索引在真正发布前保持不变。
- 长列表暂无虚拟化（数百页时 DOM 节点线性增长）；`?async=1` 后台生成分支仍为预留位（宿主作业服务契约未取证）；降级页 `src/panel-page.js` 仍是单语页面。以上均已登记在质量评分卡 §4，留待下一轮。

## [0.12.2] — 2026-11-03

### Added

- **源码更新提示**：面板头部现在会对比「生成时记录的分支 HEAD」与「当前分支 HEAD」，源码在生成之后又前进时显示可点击的「源码已更新」徽标，一键执行增量更新（与 `/codemap update` 同语义）。数据来自 `repoStatus.headChanged`（panel payload 新增字段，旧客户端忽略）。
- **UI e2e 纳入常规验证**：`DSH_WEB_URL=… node test/ui-e2e.mjs`，覆盖面板渲染、引用抽屉、图谱平移、导入弹窗等真机回归。

## [0.12.1] — 2026-11-01

### Fixed

- **弹出菜单透出下层内容**：工作区切换菜单、导入菜单与帮助浮层此前直接沿用宿主的一个背景色，遇到宿主把背景画在容器上（`body` 完全透明）时会把"透明"当成实心色返回，菜单文字与页面文字叠在一起。现在改为解析每个祖先的实际透明度并逐层合成，最终一定落在一个不透明、且与面板明暗一致的底色上。
- **弹层被正文盖住**：头部带 `backdrop-filter` 但没有层级，正文列（`position: relative`）绘制在其上方，导致下拉菜单里混入页面文字。已把头部提升到正文之上。

## [0.12.0] — 2026-11-01

更名版本：`dsh-plugin-repowiki` → **`dsh-plugin-codemap`**（显示名「代码地图 / CodeMap」）。

### Changed

- **包与命令全部改名**：npm 包名、`/wiki` → `/codemap`、`wiki_*` → `codemap_*` 工具、`repowiki:policy` → `codemap:policy`、HTTP 路由 `/api/repowiki/*` → `/api/codemap/*`、产物目录 `.dsh/repowiki/` → `.dsh/codemap/`。
- **页面规划文件** 改为 `codemap_plan.yaml`；旧 `wiki_plan.yaml` 仍会被读取（兼容期保留）。
- **仓库结构**：插件包从 `plugin/dsh-plugin-repowiki/` 提升到仓库根，作为独立开源项目发布。
- **视觉**：新图标、新封面、README 重写为社区版本。

### Added

- `market/index.json`：符合 DSH 插件索引 **format 1** 的索引，可直接添加为市场源（git 源，无需 npm）。
- `docs/publishing.md`：四条安装路径、社区目录收录流程、npm 发布、验证记录与检查清单。
- `scripts/verify-package.mjs`：打包 → 干净目录安装 → 真实加载 → 断言服务/工具/命令/提示词注册。
- `scripts/check-version.mjs`、`client/` 分段源码 + `scripts/build-client.mjs`。

### Fixed

- 修复 v0.11 遗留的面板缓存、引用抽屉与图谱新鲜度问题（详见 [v0.11 验收](docs/v0.11-closeout.md)）。

## [0.11.0] — 2026-10-31

- 安全：工作区信任边界（越界 `403`）、源码预览路径约束、导出/导入前自动备份。
- 内容：模块详情页、叙述层 v2（JSDoc / 导入 / 被引用 / 路由 / 配置键）。
- 阅读：引用点击直达源码抽屉、代码块复制、sticky 目录。
- 性能：面板 `sessionStorage` 缓存、图谱视口裁剪、布局 memo。

## [0.10.0] — 2026-10-31

- 图谱支持拖拽平移、滚轮缩放与键盘操作；整体 UI 重构与明暗主题一致性。
