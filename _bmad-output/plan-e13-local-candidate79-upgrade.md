---
title: 'E13 Apple Silicon .78 至 .79 本地升级演练'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '0fae9e4be1da4014df94a050f1ba294b14c4b879'
route: oneshot
route_source: pinned
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: [docs/ROADMAP-AND-STORIES.md]
---

<frozen-after-approval reason="human-owned intent">

## Intent

在 Apple Silicon 用 .78 的更新界面发现并校验保存 .79 原始测试归档。解包替换独立测试应用后，复用 SQLite 和 WKWebView 资料并核对历史、设置和实际播放入口。

</frozen-after-approval>

## Code Map

旧版复用 `internal/app/update.go`、`internal/app/update_download.go` 和 `internal/update/download.go` 的现有流程，测试构建只重定向查询及保存起始路径。用实际 .79 归档的测试标识进行隔离。

## Implementation Notes

从 .78 精确发行提交构建隔离客户端，核对 69 个前端文件。基础数据库来自 .67.2，已由原始 .78 测试归档打开和写入。补种在 SQLite 副本上进行。新版从保存得到的原始 .79 归档解包，保存两者的日志和校验清单。

## Plan Change Log

## Review Triage Log

- low，已明确旧版是 .78 同源重建的测试应用，发布和附件查询重定向。应用内运行标记确认版本；新版为实际解包替换。
- low，已缩准 WebView 证据范围。一个 QA 应用标识下比较同一 LocalStorage 的三个键。保留升级演练缓存后已恢复先前 QA 缓存。
- low，已补充 SQLite 来源、补种记录及对照时点。两个应用退出后才比较，另用副本执行播放写回。
- low，已记录摘要核对来源。原包、已有清单、保存下载文件分别校验，两个候选共 26 项复验通过。
- low，已补验播放推进和保存。副本打开第 80 集，从 12 秒推进至 15 秒，退出后读取到 15,483 毫秒。

## Verification

- 用本机发布夹具验证保存取消、错误摘要拒绝、正确归档摘要和隔离标记。
- 核对下载解包的主程序及 Info.plist 与 .79 归档一致，实际启动前后核对 SQLite、会话、播放器及应用设置。
- 检查分集续看、界面倍速和音量。复验 .78 和 .79 两平台全部 SHA-256。

## Build Result

Apple Silicon 本机发布夹具通过取消、错误摘要拒绝、正确保存及下载包解包和替换。两个版本正常退出后的 SQLite 和三项 WebView 本地存储键一致。播放副本确认续看与持久化。正式签名版 GitHub 升级待联调。证据保存在主工作区 `build/bin/qa-release78-upgrade79/`。
