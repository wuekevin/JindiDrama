---
title: 'E12 苹果 CMS 固定筛选冲突显示空结果'
type: fix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '86e5813d6cee95ae957ee4e1ebcf8ce3a33dd7d1'
route: oneshot
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: [docs/ROADMAP-AND-STORIES.md]
---

<frozen-after-approval reason="human-owned intent">

## Intent

运营方在片源地址中固定单年份或完结状态时，用户选择互斥筛选应得到正常的空结果。保留固定参数和相容查询，继续把上游返回的错误年份或完结状态当作可重试错误。

</frozen-after-approval>

## Implementation Notes

提前识别固定值与显式筛选的互斥，只推断单个规范年份和单个 0/1 状态。保留未知、重复和范围参数及已有的响应校验。

## Plan Change Log

## Review Triage Log

- 中，已修复。PHP 将同名括号参数注册到同一字段，原冲突判断会提前返回空结果。已把可被 PHP 解析为同名的键排除出单值推断，并加回归。旧实现只保留这些参数，修复继续保留并校验响应。
- 中，已修复。原生夹具新增重复应用冲突年份、撤销并重选连载中、清除年份恢复等操作，逐次核对空态和请求计数。

## Verification

- 证明旧实现会发出无效请求并返回筛选错误。新实现对互斥条件返回当前页空数组，无下一页且不访问片源。
- 相容、无固定条件、范围和重复参数继续经过真实响应校验。
- 原生 Wails 通过隔离 HTTPS 夹具复验空态、同条件重选及恢复。核对前端产物和 SQLite 完整性。

## Build Result

- 旧实现的五种冲突均可复现。修复后返回正确页码、空数组且无下一页。测试逐项校验固定值的传输、真实响应和无网络请求。
- Go 全量、vet、App 与 Provider 竞态及 Windows x64 交叉编译通过。使用 69 个与 .82 原包完全一致的前端文件，原生 Apple Silicon Wails 验证正常空态和返回相容条件后的恢复。SQLite 完整性为 ok。
