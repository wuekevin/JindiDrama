---
title: 'E12 苹果 CMS 年份内搜索联想'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'e98030a8f49b704aac7824b26d264026e65624b4'
route: oneshot
route_source: pinned
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: [docs/ROADMAP-AND-STORIES.md]
---

<frozen-after-approval reason="human-owned intent">

## Intent

应用年份筛选后，顶部联想与搜索提交使用相同的年份、完结状态和第一页查询。联想来自已校验的片源结果。筛选变化须重新查询并忽略旧响应。清空关键词后提交可回到所选年份目录，保留完结状态。其他搜索的联想和空关键词处理沿用现有行为。

</frozen-after-approval>

## Implementation Notes

复用已接入的 CMS 年份分页。顶部搜索的联想和提交由同一生效年份推导，按关键词和条件使旧查询失效。

## Plan Change Log

## Review Triage Log

- 中，已修复。必须识别实际启用的苹果 CMS；其他 Provider 即使暴露同一绑定，仍使用自己的联想。
- 中，已修复。只有完结桥存在才传递完结条件，单年份桥的联想和提交参数一致。
- 低，已修复。独立验证仅改年份、仅改完结两种情况下的重新查询和迟到响应。

## Verification

- 浏览器先复现年份内出现本地片库和普通目录建议。修复后校验相同年份、完结状态、迟到响应、选择建议、清空关键词及旧桥和演示搜索。
- Chromium 和 WebKit 跑搜索和片源目录专项，执行生产构建、Vitest。检查默认及最小窗口的联想位置，记录真实原生跨平台验收范围。

## Build Result

旧前端两项回归失败。修复后 Chromium、WebKit 各 52 项，Vitest 166 项，生产构建通过。默认和 220% 窗口核对联想位置与年份标题。隔离 Apple Silicon Wails 使用本机 HTTPS 确认联想与提交各发送同一组合参数，最终生产前端的 69 个文件均已核对，SQLite 完整性通过。证据位于主工作区 `build/bin/qa-cms-year-suggestions/`。
