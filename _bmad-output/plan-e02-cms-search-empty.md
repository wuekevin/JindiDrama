---
title: 'E02 片源搜索空结果引导'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '38aa49679223503fedce955140492a19746cde9f'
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

搜索结果为空时只显示当前片源能够执行的操作。CMS 用户可清除完结筛选、退出本地片库筛选并保留关键词，或在普通搜索中回到完整目录。演示目录继续提供已有热搜提示。

</frozen-after-approval>

## Implementation Notes

复用 SearchView 的来源、目录和筛选状态，使用现有的 EmptyState、清除筛选和导航逻辑。所有业务请求仍经现有桌面桥。

## Plan Change Log

## Review Triage Log

- 中，已修复。直接打开同时带有本地片库和完结参数的链接时，原实现退出本地筛选后仍保留完结参数。旧生产前端复现，修复后双浏览器验证一次清除并保留关键词。
- 低，已修复。空结果夹具分页与 Go 投影一致，无条目且未跳过下架记录时不显示下一页。
- 低，已修复。两张截图使用同一搜索词、同一空态，并与 02 搜索设计稿对照搜索标题、强调色、筛选栏、最近搜索及主内容区。220% 下按钮可完整滚动到视口并点击。

## Verification

- 使用浏览器夹具复现 CMS 关键词无结果仍提示热搜。修复后验证普通 CMS 搜索、完结筛选清除及本地片库回退，确认后两者保留关键词。
- 对比默认布局和最小窗口高缩放截图，核对演示搜索热搜和未筛选目录空态。运行 Chromium、WebKit 搜索和片源目录回归。

## Build Result

类型检查和生产构建通过，Chromium、WebKit 分别通过 45 项，Vitest 166 项通过。第一次回归误用首个结果核对 CMS 剧目，夹具含优先显示的本地片库条目，已改为同时核对两个来源。回归日志及两种窗口截图保存在主工作区 `build/bin/qa-cms-search-empty/`。
