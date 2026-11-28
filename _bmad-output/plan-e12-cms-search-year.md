---
title: 'E12 苹果 CMS 搜索年份筛选'
type: feature
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '3af06606a00ddfb92a0959736598f56fbfe3e6e6'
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

苹果 CMS 搜索接入公开的单年份筛选。用户可以和关键词、完结状态一起搜索或独立查看某年，清除年份时保留其他条件。年份变化回到第一页，浏览器历史恢复筛选。Go 校验返回记录的年份，保留由片源运营方固定的查询约束。旧桥、演示和本地文件继续使用现有搜索动作。

</frozen-after-approval>

## Implementation Notes

在搜索视图增加四位年份输入。独立 Wails 绑定复用现有目录分页、状态和授权边界。按完整筛选组合保留最近成功页面。

## Plan Change Log

## Review Triage Log

- 中，已修复。顶部搜索及最近搜索在已应用年份的上下文保留年份和完结状态，从第一页查询。
- 中，已修复。限定保留八组已核对的成功页，按片源搜索组合取回，回到发生错误的旧组合不混入其他结果。
- 中，已修复。路由变化总是用生效年份恢复输入草稿，即使两条历史记录年份相同。
- 低，已修复。Go 单独验证清除用户年份时保留关键词、完结和固定片源参数。

## Verification

- Go 夹具覆盖组合参数、年份不符、年份缺失、固定查询、非法值不上游、续页与取消筛选。
- Chromium 和 WebKit 验证关键词、完结状态和年份组合、换页、失败恢复和清除后的行为，检查 1448×1086 和 1180×720 220% 缩放。
- 生产构建、Vitest、Go 全量和 vet，记录旧桥兼容和原生待验收范围。

## Build Result

旧前端复现同年历史草稿和筛选组合回退缺口。修复后 Chromium、WebKit 各通过 47 项，生产构建和 166 项 Vitest、Go 全量、vet、CMS 竞态与 Windows x64 交叉编译通过。Apple Silicon 使用现有 transport 的隔离 HTTPS 夹具，组合筛选、年份不匹配、清除和 SQLite 完整性通过。证据位于主工作区 `build/bin/qa-cms-search-year/`。
