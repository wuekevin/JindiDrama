---
title: 'E00 macOS 首次窗口尺寸适配桌面工作区'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'cdab4c505a7d315f6eaf793379e9ecb706d78ea0'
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

Apple Silicon 上，.68 的主窗口以 1448×1086 打开，超出 1920×960 的系统可用工作区。创建 macOS 窗口时按主屏幕可用尺寸限制初始宽高，继续使用 1448×1086 的默认设计尺寸与 1180×720 的最小工作区。当前托管候选按已固定的发行提交独立验收。

</frozen-after-approval>

## Implementation Notes

在 Wails 创建原生窗口前读取 AppKit 主屏幕的可用宽高。主线程没有可用的屏幕结果时回退到默认值。逐轴将宽高限制在设计默认与 PRD 最小之间，避免缩小较大的维度或者改变窗口缩放限制。Windows 有单独的 DPI 和窗口边距语义，待其原生检查确定行为。

## Plan Change Log

## Review Triage Log

- medium，补上状态记录和 .68 前端摘要对照，生产前端逐字节一致。
- low，独立执行 `go vet ./...`，用隔离缓存完成并记录退出码 0。
- low，本机探针显式断言原版超出工作区、修复版完全包含，两者复跑通过。

## Verification

- 给定 1920×960 的可用工作区，启动独立 Apple Silicon 成品并通过系统窗口列表检查初始窗口完全位于工作区内。
- 给定足够大的工作区、缺失的测量数据、低于最低尺寸的工作区，单测核对初始宽高与最小限制。
- 在最小工作区打开设置并正常退出，SQLite 完整性通过。
- 运行 Go 全量测试、vet 和 Windows x64 生产目标交叉编译。对照 .68 前端生产构建摘要。

## Results

- .68 初始窗口 1448×1086，超出 1920×960 可用工作区。Apple Silicon .69 初始窗口 1448×960，完全位于工作区内。
- .69 支持 1366×768、1180×720，并将 1000×650 限制到 1180×720。最小窗口成功打开设置，正常退出后 SQLite 完整性通过。
- Go 尺寸测试六组、Go 全量和 vet、Windows x64 交叉编译通过。Windows 原生工作区与 Intel Mac 修复版待验证。
