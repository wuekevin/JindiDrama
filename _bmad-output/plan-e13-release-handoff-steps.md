---
title: 'E13 核对 GitHub 双平台交付的完整步骤'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '18598be3a6d7a0277974899a7910200ac068633e'
route: oneshot
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

正式发行草稿和公开复验需要确认同轮交付任务依次成功下载 Windows 和 macOS 产物、组装交付包和上传成品。缺失、失败、跳过、重名或顺序不符时应拒绝验收。公开下载在这一核对通过后才请求附件。原有烟测复验与公开现场附件 ID 规则继续适用。

</frozen-after-approval>

## Implementation Notes

为交付工作流的两个下载和最终上传设置固定步骤名，复用已有的 GitHub 步骤身份、结果与顺序核对。覆盖保存记录和现场记录。

## Plan Change Log

## Review Triage Log

- 独立快速审查无待修问题。

## Verification

- Node 22 和 Node 26 运行 `node --test scripts/package-checksums.test.mjs scripts/assemble-release.test.mjs`，夹具覆盖保存和现场交付步骤异常及正常流程。
- 工作流静态检查，核对步骤名称、顺序和引用。复验已下载的 .67.2 烟测归档。

## Build Result

- 修复前，缺少 Windows 下载步骤的草稿夹具仍以退出码 0 通过。
- Node 22.23.5 与 Node 26.8.2 各通过 20 项。保存记录及现场记录中，失败、跳过、缺失、重复和顺序错误都被拒绝。公开下载遇到这些现场异常时未请求任何附件。
- Actionlint 和工作流输入、输出与同轮引用检查通过。重新校验了 .67.2 两份原始 Actions ZIP 和内部 13 项 SHA-256。正式签名版的实际托管交付待运行。
