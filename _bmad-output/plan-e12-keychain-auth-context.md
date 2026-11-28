---
title: 'E12 macOS 钥匙串非交互认证上下文'
type: fix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '63ebb5bed1c52df848dde91fa080b16c9c4ed2bc'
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

替换已弃用的 macOS 凭据查询非交互标志，使用 Apple 支持的 LAContext。保持文件型钥匙串、原有条目身份、非交互保护和错误行为。

</frozen-after-approval>

## Implementation Notes

新建每次查询的本地认证上下文并禁用交互。保留文件型钥匙串的进程级交互开关与恢复逻辑。锁定测试仅操作临时钥匙串和随机合成数据。

## Plan Change Log

## Review Triage Log

- 已补录严格编译的实际选项、命令和退出码，并重跑原生测试。
- 已在锁定读写失败后单独解锁比对旧值，再次锁定测试删除，确认失败的更新保留之前的值且未留下新增条目。

## Verification

- 复现旧版编译器弃用警告，替换后按 macOS 13.0 目标编译。
- 测试实际临时凭据的读写、替换、清理，以及锁定时读写失败、删除语义和交互状态恢复。
- 核对默认钥匙串和搜索列表。执行 Go、竞态检查、无 CGO 路径与 Windows 交叉编译。

## Build Result

- 已复现旧查询的弃用错误，新查询在同一选项下通过 macOS 13.0 目标编译。
- 原生合成读写、隔离旧查询兼容、实际锁定失败、钥匙串清理和交互恢复均通过。
- Go 全量、vet、凭据竞态、无 CGO 退回、Intel 测试交叉编译及 Windows 构建通过。正式签名应用和 Intel 原生运行另需验收。
