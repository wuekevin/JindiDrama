---
title: 'E12 苹果 CMS 分类刷新保留已验证选择'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'c418ee7893a6346b29364040a52911241e892859'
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

损坏的苹果 CMS 分类响应不能导致应用删除已验证的分类。不完整响应遗漏已有分类时报告可重试错误并保留缓存。首次请求仍兼容省略 class 的无分类片源，可以使用有效的混合列表。完整列表可确认删除，包括明确的空数组。全坏的非空数组报告错误。

</frozen-after-approval>

## Implementation Notes

在已有的分类快照中记录是否读完整列表。刷新时在同一缓存锁下核对已验证的 ID，再决定能否替换。沿用前端分类重试和原分页保存逻辑。

## Plan Change Log

## Review Triage Log

- 快速审查发现展示上限会误判大列表的完整性。修复后校验所有响应条目，展示和筛选仍限于前 500 个有效且不同的分类。增加回归夹具，复审无待修问题。

## Verification

- Go 控制夹具覆盖有效、全坏、缺失或 null、部分损坏、明确删除与重试恢复。
- 浏览器复验分类失败、重试和删除的现有路径。

## Build Result

- 修复前的回归测试确认全坏列表被当作空列表，缺失 `class` 会覆盖已有缓存。
- Go 全量、vet 和苹果 CMS 竞态通过。全量初次因磁盘不足未完成，清理可重建缓存后串行重跑通过。
- Chromium 和 WebKit 目录专项各 20 项通过，使用既有生产前端和受控夹具。
- Apple Silicon 使用包含相同 69 个生产前端文件的隔离桌面构建作实机对照。旧版 Go 目录逻辑误报分类删除并清空第 1 页。本次修复保留原分类和第 1 页，重试进入第 2 页，随后由完整列表正确确认删除。两次运行均正常退出，隔离 SQLite 完整性为 `ok`。
