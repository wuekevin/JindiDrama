---
title: 'E13 Apple Silicon .77 至 .78 本地升级演练'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '190ecc61f0ed25f696a8e906ba2ed59ead6e0857'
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

在 Apple Silicon 从 .77 的更新界面下载并校验实际 .78 归档，使用同一隔离资料启动 .78，核对旧版数据与应用设置。更新状态页及本地证据。

</frozen-after-approval>

## Implementation Notes

旧版取自 `5b8434d14a09a057ab6d46b48f2f293196d17810`，仅在隔离构建中重定向发布查询、附件和保存对话框，并与 .78 使用同一测试应用标识。与原始 .77 的 69 个内嵌前端文件一致。由本机夹具提供正确及错误的发布摘要。新版直接从 `60f870ea57748740b18575c97348ccf520b51f0b` 的原始 .78 归档解包。

## Plan Change Log

## Review Triage Log

- 已补验播放器。完成升级数据库对照后单独打开第 80 集，检查界面倍速和系统辅助功能音量值。
- 已明确重跑方式。使用证据根目录下的全新子目录，复制原有 `BeforeUpgrade.app` 为初始 `JindiDrama.app`，并复制最终演练脚本。清出该测试标识对应的隔离 WebView 缓存后重跑。保留之前解包的应用和证据。
- 已核对数据库日志。植入资料后确认没有待合并的 WAL 数据。两个应用正常退出后，快照均确认没有 SQLite sidecar 文件。

## Verification

- 取消保存后没有附件请求。错误摘要不产生下载文件。正确摘要的下载核对大小、SHA-256 和 macOS 隔离标记。
- 下载包的应用签名结构检查通过。解包后可执行文件和 Info.plist 与原始归档一致。
- 两个版本使用同一 SQLite 文件及 WebView 缓存。新版展示旧演示会话、收藏、历史和更新频道，SQLite 的 9 张表全部字段与结构一致，WebView 的会话、播放器和偏好一致。
- 两版 Windows 和 macOS 原样清单合计 26 项通过。正式签名版 GitHub 更新联调仍待验收。

## Build Result

- .78 的 ZIP 为 42,974,918 字节。SQLite 完整性为 `ok`，原始测试数据库摘要不变。最终日志保存在主工作区 `build/bin/qa-release77-upgrade78/final/roundtrip.log`。
