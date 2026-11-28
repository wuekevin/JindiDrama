---
title: 'E13 macOS 正式归档逐架构签名复验'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '977ab4518baca0a992c18f064a491f997734407e'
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

Apple Silicon 和 Intel Mac 在验证同一份解包后的正式应用时，核对 Developer ID Application 签名、两个架构的加固运行时和安全时间戳。异常在启动及公证票据检查前报告。票据和系统分发策略仍必须通过。临时签名测试包使用普通冒烟路径。

</frozen-after-approval>

## Implementation Notes

在现有 macOS 归档冒烟脚本内使用系统 codesign。复用签名脚本的 Developer ID 证书要求。显示签名时明确选择两个架构，将系统输出写入诊断文件，区分安全时间戳与本地签名时间。

## Plan Change Log

## Review Triage Log

- 中，已修复。成功时临时诊断文件会删除，失败报告只保留尾部。逐架构通过时立即输出摘要，后续检查失败也保留已通过的架构记录。夹具验证 Intel 切片失败时保留 Apple Silicon 结果，票据或系统策略失败时保留两个结果。

## Verification

- Python 离线夹具覆盖两个架构、缺少加固运行时、本地签名时间、票据及系统分发策略失败。
- 用 .74 原始临时签名 ZIP 在 Apple Silicon 对照普通与正式验证路径。


## Results

- 基线离线夹具模拟 Intel 缺少加固运行时或用本地签名时间，旧代码均未拒绝。修复后两个场景在票据检查前失败。
- Python 签名及冒烟 20 项、Node 发行工具 19 项通过。Apple Silicon 实际读取 .74 原始 ZIP 两种签名，普通模式通过，正式模式按预期拒绝临时签名。双架构原生夹具验证加固运行时输出及缺失安全时间戳的拒绝路径。
- 实际 Developer ID 签名、Apple 公证票据和签名后的上线验收仍待正式环境。
