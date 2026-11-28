---
title: 'E13 Apple Silicon .76 至 .77 本地升级演练'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '6eb44a982311c98e014552e9123bdcee57fcb76b'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

验证 .76 在更新界面发现、校验并保存实际 .77 Mac 归档。使用同一份隔离资料启动下载取得的 .77，核对旧会话、收藏、历史、设置和 SQLite。更新状态页顶部的候选与验证证据。

</frozen-after-approval>

## Implementation Notes

复用现有原生更新演练。在 .76 隔离构建中替换发布查询和附件地址、指定保存对话框起始目录，并让旧版使用 .77 的测试应用标识。升级前后通过同一个隔离 SQLite 与 WebView 目录验证数据。两个 .76 可执行文件的 69 个内嵌前端文件一致。新版使用原始 .77 ZIP 中的可执行文件与 Info.plist。在本地 HTTP 夹具中提供足以检验取消、错误摘要及正确下载的发布元数据。

## Plan Change Log

## Review Triage Log

- medium，已补验。初版查询仅选部分字段，改用完整 schema 和全部 9 张表的行值快照，以原始归档重跑通过。
- medium，已补验。初版的两个测试标识使用各自的 WebView 缓存。重跑时隔离旧缓存，并将旧版标识匹配 .77 原始归档，确认新旧应用读取同一个 WebView 文件，三类缓存值一致。
- low，已修复。发行源码状态页改用主工作区路径，开发工作区保留可点击文件链接。

## Verification

- 系统保存对话框取消后无附件请求。故意使用错误摘要时显示校验失败且目标目录为空。
- 正确摘要保存后复核 ZIP 大小、SHA-256 及 macOS 隔离标记。解包后复核应用签名结构、主程序和 Info.plist。
- 同一测试资料在两个版本中显示有效的旧演示会话，新版可见两条收藏、第 80 集历史及预发布频道。比较所有 9 张 SQLite 表的全部字段及结构。两版使用同一测试应用标识，WebView 的演示会话、播放器及应用偏好缓存回读一致。
- 两批原始 Windows 与 macOS 文件的 SHA-256 共 26 项复验通过。正式签名版 GitHub 更新仍需正式交付物。

## Build Result

- 原始 .77 ZIP 保存 42,974,244 字节，校验通过。SQLite 完整性为 `ok`，原测试资料数据库摘要保持一致。证据位于 `build/bin/qa-release76-upgrade77/`。
