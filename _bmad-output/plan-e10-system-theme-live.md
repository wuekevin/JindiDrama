---
title: 'E10 跟随系统主题实时更新'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'c5d584e43d57502fcacf6a3d1baaf982ae6dcd9d'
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

用户选择跟随系统时，系统深浅设置变化后应用即时更新。用户选择固定浅色或深色时，仅按显式选择显示。系统变化不会写入应用设置。启动和重启按当前值正确呈现。

</frozen-after-approval>

## Implementation Notes

复用应用设置 store 已有的主题应用逻辑。监听浏览器媒体查询变化，并随 store 生命周期释放监听器。

## Plan Change Log

## Review Triage Log

- low，已补验。初版双浏览器回归只在系统变化期间选择固定深色。加入固定浅色，并等待媒体变化与渲染后检查。
- low，已补验。初版单测只核对调用解除接口。现在在 store 处于跟随系统时销毁，再发送外观变化，确认旧监听未更新页面。

## Verification

- Chromium 复现已经选中跟随系统时，系统配色变化不刷新主题。
- Chromium 和 WebKit 验证实际设置控件、系统变更为深浅两向、手动模式、持久化值和重启。记录截图对照。Apple Silicon 隔离构建通过 AppKit 改变测试窗口及 WebView 外观，并直接读取 WKWebView 媒体查询与当前应用主题。
- Vitest 检查 store 销毁后移除监听。生产构建与设置页回归通过。

## Build Result

- Chromium 和 WebKit 最终各通过 50 项，覆盖实时变化、固定浅色和深色、重启及设置持久化。类型检查、生产构建与 166 项 Vitest 通过。
- Apple Silicon 隔离应用响应 AppKit 为测试窗口与 WKWebView 设置的外观。双向变更与重启后均正确，原 SQLite 设置与时间戳一致。69 个内嵌文件完全匹配浏览器生产构建。
