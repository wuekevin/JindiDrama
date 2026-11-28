---
title: 'E13 识别正文中的 GitHub 二级限流'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '0a6774eada2ed9918dfea417a0205bdefe8ef916'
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

GitHub 的 403 若未提供可识别的限流响应头，但其 JSON 消息明确说明触发二级限流，检查更新和安装包下载应使用现有的共用等待和限流提示。普通拒绝、非 JSON、无效或过大的错误响应保持原有处理。读取错误正文应有大小限制，用户提示不包含上游正文。

</frozen-after-approval>

## Implementation Notes

在现有共用限流判定中解析小型 JSON 错误消息，复用已有截止时间与下载和检查的错误类型。

## Plan Change Log

## Review Triage Log

- 已修复。缺少限流头的 403 正文如果停滞，可能拖延下载并误报用户取消。正文读取使用两秒请求时限，区分限时探测终止和调用方取消。补充停滞及取消 HTTP 夹具。
- 已修复。追加预发布频道直接收到 403 二级限流和超长分块 HTTP 响应的回归。独立复查无待修问题。

## Verification

- Go 全量、vet、更新与 App 竞态。
- 受控 HTTP 夹具覆盖两个检查频道与下载入口，验证 403 二级限流、普通权限错误和读取上限。
- Apple Silicon 隔离桌面使用本机 HTTP 测试夹具、系统保存对话框和 .74 原始 macOS 归档。

## Build Result

- 基线把带二级限流消息的 403 当成普通 403。修复后稳定和预发布使用已有等待状态，下载入口也识别相同消息。普通错误与上游文案隔离。
- Go 全量、vet、更新与 App 竞态以及 Windows x64 App 测试交叉编译通过。停滞正文由受控 HTTP 夹具精确测得约两秒结束，主动取消即时返回。
- Apple Silicon 实际保存对话框在模拟 403 二级限流后阻止提前重试，61.36 秒后恢复并按原清单保存 .74 测试归档。应用正常退出，SQLite 完整性为 `ok`。
