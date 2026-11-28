---
title: 'E06 为弹幕屏蔽词输入提供可访问名称'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '9acbea42a0511ca38dd87781c0e4b42054a52dbc'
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

在弹幕设置展开「添加」后，读屏用户通过键盘聚焦输入框时能够识别用途。保持现有占位提示、交互和筛选规则。

</frozen-after-approval>

## Implementation Notes

修复 `frontend/src/components/player/DanmakuSettings.vue` 的共享关键词输入。在既有弹幕端到端用例中用角色和名称查找输入，覆盖已有校验和添加流程。改动范围适合 oneshot。

## Plan Change Log

## Review Triage Log

- 已修订。原始 .75 验证分集隔离。新编译的隔离应用验证键盘焦点名称、关键词阻止发送和重启保留。

## Verification

- 原始 .75 原生窗口复现无名称。浏览器既有用例用名称查找时，旧构建复现失败。
- 新构建 Chromium 和 WebKit 弹幕设置通过。用 Apple Silicon 隔离 Wails 验证输入名称、添加、屏蔽和重启。用原始 .75 验证评论和弹幕的分集隔离。

## Build Result

- 原始 .75 原生输入取得焦点时无名称，旧前端的角色和名称查找失败。修复后 Chromium、WebKit 各通过 19 项，Vitest 135 项通过。
- 隔离构建内嵌与浏览器相同的 69 个前端文件。实际 Tab 聚焦取得名称，重启保留屏蔽词，被拒绝的弹幕保持零条。App 互动竞态和 .75 双平台 13 项 SHA-256 通过。新前端仍待累计打包。
