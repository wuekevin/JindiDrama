---
title: 'E10 恢复损坏的界面缩放'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '66426b7452abe98ed8c33a4765dbfb27b55680da'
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

启动读取界面缩放时，异常值不会把用户困在无法操作的页面。保留曾支持的有效缩放，包括旧版 220%。保留同一记录内其他设置，用户可以从设置页调整、保存并在重启后继续使用。

</frozen-after-approval>

## Implementation Notes

只在 Pinia 应用设置恢复处校验已保存的界面缩放值。应用现有控件选项为 80% 至 150%，原生及浏览器验收要求保留已有的 220%。读取不写回记录。

## Plan Change Log

## Review Triage Log

- medium，已补验。原浏览器用例直接打开设置路由并写入滑块值。改为从首页实际点击设置和外观，并用 End 与方向键操作滑块。异常 800% 和旧 220% 两条路径均覆盖。
- medium，已补验。原生对照的 AXPress 不代表控件能被鼠标点到。重跑用窗口和按钮的 AX 位置与尺寸核对：原始 .77 的按钮中心在窗口外，修复版落在窗口内，并完成实际鼠标和键盘操作。

## Verification

- Vitest 检查异常类型及范围、合法边界、其他设置保留及读取不写回。
- Chromium 与 WebKit 在 1180×720 验证异常及旧版 220% 的页面启动、缩放编辑及重启。生产构建后运行设置与十个界面的最小窗口回归。
- Apple Silicon 隔离数据库中预置异常值，在原始 .77 和修复构建确认界面可达性与持久化。

## Build Result

- Apple Silicon 1180×720 测得原始 .77 在 800% 时设置按钮中心位于窗口外。修复后恢复到 100%，从首页点击设置，以键盘调整为 130%，原生重启保持。单独的 220% 记录和值没有改写。
- Chromium 与 WebKit 在最终版本分别通过 69 项。Vitest 165 项、生产构建和类型检查通过。旧版 220% 的 Chromium 设置截图逐字节匹配，原生应用内嵌的 69 个生产前端文件也逐字节匹配。原始 .77 双平台 13 项 SHA-256 复验通过。
