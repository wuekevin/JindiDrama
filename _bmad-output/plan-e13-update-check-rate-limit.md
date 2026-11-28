---
title: 'E13 检查更新的 GitHub 限流提示'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'e217be22b9768171d3a913f880f2459b2b21f1cd'
route: oneshot
route_source: pinned
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

检查更新遇到 GitHub 429 或带限流响应头的 403 时，设置和更新通知应显示可理解的限流提示。普通拒绝及其他失败保留统一提示。失败时撤下旧下载入口，保留上一次成功检查时间，允许用户稍后手动重试。提示使用应用内文案。

</frozen-after-approval>

## Implementation Notes

检查和下载共用已有 GitHub 限流判定。沿用 Wails 检查更新的错误约定，在共享更新状态中只显示已知限流消息。覆盖字符串和 Error 两种桥接形式。

## Plan Change Log

## Review Triage Log

- `low` · `patch` · 浏览器验收同时核对成功时间的持久值与设置页面显示，覆盖失败将界面时间清空的回归。

## Verification

- Go 本地 HTTP 夹具覆盖稳定及预发布频道、429、两种明确 403 限流、普通拒绝与 503。现有安装包下载分类回归继续运行。
- Chromium 和 WebKit 的设置与通知回归覆盖限流提示、撤下旧发布链接、成功检查时间和再次检查。运行前端构建、类型检查、Vitest、Go 全量及 vet。

## Results

- 基线中，Go 的稳定与预发布检查把 429 和明确的 403 限流都回报为通用状态码，Chromium 显示通用错误。修复后两种频道均区分限流、普通拒绝和服务不可用。预发布后续分页失败时不返回先前候选。
- Chromium 和 WebKit 的设置专项各通过 47 项，复核后的时间显示回归在两种引擎各重复 2 次。Vitest 135 项、前端类型检查和生产构建、Go 全量、vet 和更新模块竞态测试通过。

## Apple Silicon 原生复验（2026-11-28）

- 从 `2efd8d7e5dd5161f72c0762b2d80486eda70bd4f` 和浏览器验收摘要一致的前端构建临时签名的隔离 Wails 应用。仅在测试应用内为固定 GitHub 路径注入响应，由真实 Go 检查逻辑通过 Wails 桥绑定进入 WKWebView。
- 设置页在首次成功后显示安装包入口。隔一秒以上再遇 429 时移除入口并保留原成功时间。通知面板显示同一限流提示，普通 403 继续显示通用错误。稳定版复查从 404 得到「暂无正式发布版本」并更新成功时间。
- 实际切换预发布频道。第一页已有候选且第二页返回带 `Retry-After` 的 403 时，通知面板显示限流且暂不显示候选。手动复查两页成功后恢复展示。应用正常退出，SQLite 完整性为 `ok`，预发布设置已写入。
