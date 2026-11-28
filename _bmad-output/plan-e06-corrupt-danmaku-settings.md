---
title: 'E06 播放器恢复损坏的本地弹幕设置'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '5cd4be5148c0ca8c6c31f00729917dc62b5192f9'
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

本地弹幕设置字段损坏时，播放器、弹幕侧栏和设置页仍可使用。恢复有效设置和关键词，异常字段回到正常范围。用户主动修改后保存有效配置并可重启恢复。

</frozen-after-approval>

## Implementation Notes

在播放器 Pinia store 恢复设置的一处校验弹幕字段。弹幕数值的范围和步长取自当前两个界面的控件。保留空的屏蔽词清单及数组内仍有效的词。读取不主动更新缓存。

## Plan Change Log

## Review Triage Log

- medium，已修复。初版会保留滑块无法选择的小数，导致实际弹幕速度和界面显示不一致。数值在有效范围内时对齐控件步长，并增加 0.99 等值的回归。
- low，已补验。合法速度上下界 0.5 与 2 均有单测。
- low，已补验。双浏览器从全局设置页读取异常记录并核对滑块值，再进入弹幕侧栏。

## Verification

- Chromium 预置空屏蔽清单类型错误和字符串速度，确认原版弹幕侧栏或渲染失败。
- Vitest 验证恢复值、正常选择、空清单、部分坏条目和合法的速度边界。完整生产构建后重跑 Chromium / WebKit 弹幕和全局设置回归。
- Apple Silicon 隔离应用用异常 SQLite 设置验证侧栏、添加关键词、重启及持久化。

## Build Result

- 原始 .77 的异常配置在 Chromium 和 Apple Silicon 原生复现。最终生产前端构建、155 项 Vitest 和两个浏览器各 74 项回归通过。苹果 CMS 本机弹幕与分集隔离各通过 1 项。Go 全量与 vet 通过。
- 隔离原生修复构建与浏览器的 69 个前端文件一致。SQLite 保留未主动编辑的原值，新增词后正常持久化并在重启后恢复。原始 .77 双平台 13 项 SHA-256 复验通过。
