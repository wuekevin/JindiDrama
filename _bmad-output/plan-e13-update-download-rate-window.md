---
title: 'E13 更新下载共用 GitHub 限流等待'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'fa931328655ebdb8a8a90c90c82f1d6d82883e78'
route: oneshot
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

GitHub 限流下载后，当前桌面进程的下载和检查都遵守同一等待时间。若用户在等待期间再试下载，不打开保存对话框，不请求网络。使用有效服务端截止时间，缺省一分钟。到期可手动重试，取消及文件校验沿用原行为。已核验发布页面仍可按原有状态打开。

</frozen-after-approval>

## Implementation Notes

下载返回带截止时间的限流错误，保留原提示。桌面复用检查模块已有截止时间，并在打开对话框及实际下载前核对。增加受控下载和原有保存流程的集成夹具。

## Plan Change Log

## Review Triage Log

- 已修复。审核发现限流可在允许的 CDN 重定向前生效。检查和下载现在共用逐请求检查期限的传输层。回归验证收到重定向后不再发请求也不写暂存内容。独立复查无待修问题。

## Verification

- Go 全量、vet，以及 App 和更新模块竞态。
- 回归覆盖 HTTP 限流的显式及缺省截止时间，等待期间的重复点击和重新检查，以及到期恢复、取消和暂存目录清理。
- Apple Silicon 隔离 Wails 构建以本机 HTTP 服务器请求测试，系统保存对话框、归档校验及正常退出使用桌面真实路径。

## Build Result

- 旧逻辑在限流后仍调用对话框和下载函数，受控 Go 回归复现。修复后，同进程内检查与下载共享截止时间。
- Go 全量、vet、App 与更新模块竞态以及 Windows x64 App 测试程序交叉编译通过。构建曾因磁盘不足中断，清理可重建缓存后重跑通过。
- Apple Silicon 真实保存对话框覆盖取消、429、提前重试、恢复和下载校验。保存 .74 原始测试归档，复算 42,967,934 字节及 SHA-256，保留 macOS 隔离标记。应用正常退出，SQLite 完整性为 `ok`。
