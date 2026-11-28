---
title: 'E00 1180×720 最小桌面工作区'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '4787457bf3c3b6928d28379f6d36c4f57513ba98'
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

让桌面窗口符合 PRD 的 1180×720 最小工作区，并能缩到 1366×768 屏幕所需的高度。十个主要界面的关键控件在最小工作区可通过键盘和鼠标操作。验证 220% 放大场景并保留默认设计基线。

</frozen-after-approval>

## Implementation Notes

原 .67 的 Apple Silicon 窗口对 1366×768、1180×720 和 1000×650 的系统请求分别收敛为 1366×860、1280×860 和 1280×860。将桌面最小宽高与 PRD 一致，浏览器检查内层可滚动页面和实际控件。

## Verification

- 在 Chromium 和 WebKit 检查工作区与键盘、指针可达性。校对默认视觉基线。
- Apple Silicon 实际窗口验证 1366×768、1180×720 和系统最小边界，进入设置并正常退出。
- Go 测试、vet 和 Windows x64 交叉编译。Windows 原生及托管状态单独记录。

## Results

- 旧版和最终 Apple Silicon 构建复验三个系统尺寸请求。最终工作区可达 1366×768 与 1180×720，系统把 1000×650 收敛至 1180×720。设置可打开、正常退出且 SQLite 完整性通过。
- Chromium 与 WebKit 全量各 430 项一次通过。每个引擎 21 项专项通过。十张默认截图对照逐字节一致。
- Go 全量、vet、Windows x64 交叉编译、类型检查、生产构建、Vitest 128 项通过。Windows x64 与 Intel Mac 原生及 GitHub 托管仍待运行。

## Review Triage Log

- medium，修正首页小窗轮播。对照 Chromium 和 WebKit 的原始 220% 截图复现标题、下一张与圆点重叠。窄布局限制文案宽度，箭头留两侧，分页与按钮有独立空间。
- medium，加强真实交互。按引擎使用 Tab 和反向 Tab，回到实际控件；默认缩放用鼠标，220% 用键盘，逐页断言操作结果。同时核查内层有无横向裁切及轮播控制的几何分离。
- low，更新证据。最终源码的两个专项各 21 项，首次测试快照未计入最终结果。十张 1448×1086 默认截图均与 .67 同引擎截图逐字节一致。
