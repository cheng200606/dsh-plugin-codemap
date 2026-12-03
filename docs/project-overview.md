# dsh-repo-wiki

面向 DeepSeek Harness 的 CodeMap 插件设计与调研项目。

## 主文档

- [Qoder CodeMap 深度调研与 DeepSeek Harness 插件设计方案](docs/research-qoder-repo-wiki.md)
- [插件实现与交付报告（功能范围 / 安装步骤 / 测试结果 / 问题清单）](docs/delivery-report.md)
- [侧栏面板：入口结构、交互方式、功能模块与竞品分析](docs/panel-and-competitive-analysis.md)
- [v0.10 交互修复、UI 重构与潜在问题评估](docs/review-v0.10.md)
- [v0.11 P0/P1/P2 修复与验收（逐项改动 + 验证 + 未完成项）](docs/v0.11-closeout.md)

## 插件实现

| 路径 | 内容 |
|---|---|
| [`./`](./README.md) | 可安装的 Cordis bundle：`dsh-plugin-codemap` 0.14.0（零第三方依赖） |
| [`./src/`](./README.md) | 27 个源文件：扫描 / 索引 / 规划 / 证据 / 叙述层 / 渲染 / 校验 / 检索 / 服务 / 工具 / 命令 / 提示词 / 配置投影 / Markdown 解析 / 面板 DTO / 降级页 / 客户端自检 / 统一错误 / 版本 / Fetch 路由 / 客户端拼接事实源 / 自检命令 |
| [`./client/`](./client/README.md) | 浏览器半体源码：10 个分段（locale / helpers / styles / components / graph / markdown / request / panel / apply），由 `scripts/build-client.mjs` 拼接为 `client.js` |
| [`./client.js`](./README.md) | 生成产物：侧栏图标 + 主面板 + 左树/搜索/正文 + 图谱拖拽/缩放 + 源码抽屉 + 缓存 + 响应式 |
| [`./test/local-e2e.mjs`](./README.md) | 服务端端到端测试（52 项断言） |
| [`./test/client-graph.mjs`](./README.md) | 客户端半体自检单测：12 项降级分支 |
| [`./test/unit-config.mjs`](./README.md) | 配置面单测：10 项（默认值 / 钳制 / 死键 / 兼容） |
| [`./test/ui-e2e.mjs`](./README.md) | Playwright 浏览器回归：20 项交互/视觉断言（无 URL 时跳过） |
| [`./test/probe-coverage.mjs`](./README.md) | 覆盖率探针：统计每页引用数与去重被引文件数 |
| `.dsh/codemap/` | 本仓库自身的 Wiki（由插件在本机生成，可作为实跑产物查阅） |

## 文档包含

| 章节 | 内容 |
|---|---|
| 0 | 一页纸结论（可直接贴群） |
| 1–4 | Qoder CodeMap 产品解剖、工作原理、交互、场景边界、横向对比 |
| 5 | DSH 插件设计：定位、范围、架构、服务/工具/命令、生成流水线、数据模型、增量更新、检索、UI、互操作、安全 |
| 6 | 关键技术难点与应对 |
| 7–9 | M0–M4 里程碑、度量体系、风险登记 |
| 10 | 待确认决策与两周行动清单 |
| 附录 | 参考资料、术语表、`codemap_plan.yaml` 示例、插件骨架、页面模板 |

## 当前状态

- 版本：v0.14.0（v0.11 的 P0/P1/P2 修复之上，v0.12 完成改名与 npm 发布，v0.13 收口可推广性：质量闸门自动化 + `/codemap doctor` + 错误双语 + 文档事实一致性 + 评分卡）
- 日期：2026-11-04
- 本地回归全绿：local-e2e 48/48、client-graph 12/12、unit-config 10/10、UI e2e 20/20、版本三处一致、文档事实守卫 0 命中
- 真机交互（Playwright，1440×900 / 1080 / 720）：引用抽屉、图谱拖拽、节点→Wiki 联动、导入确认、缺失语言横幅、窄屏抽屉，0 console error
- 构建：`npm run build:client` 重新生成 `client.js`；`npm run check` 执行「陈旧检测 + 版本 + 文档事实 + 三套自检 + e2e」
- 待推进：见 [质量评分卡 §5 下一轮方向](quality-scorecard.md)（20 个模块补直接单测、后台生成 job、动态提示词、git HEAD 轮询、长列表虚拟化、降级页 i18n/a11y、needs-review 徽标、mermaid 真渲染、300 节点压测）
