---
title: 'E12 苹果 CMS 搜索完结筛选'
type: story
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'eb284be4ac0211cdec422a96272d6b9ed7432f74'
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

在苹果 CMS 搜索使用上游完结标志筛选和分页。切换筛选重置页码，保留同一筛选的失败页恢复。筛选只展示片源中状态已核对的剧目，旧桌面桥和其他片源可照常搜索。

</frozen-after-approval>

## Implementation Notes

复用目录分页和已有搜索控件，新增兼容的桌面桥入口。在 Go 投影前核对返回的显式完结标志。若运营方设置固定完结查询，校验结果前保留其设置。

## Plan Change Log

## Review Triage Log

- medium，已修复。先按现有规则过滤无效 ID、标题，再核对可展示记录的完结状态。Go 夹具保留混合列表的有效结果。
- medium，已修复。缓存同一筛选下核对成功的空页，后页失败时能返回原页，恢复空界面和下一页入口。两浏览器回归覆盖。
- medium，已修复。状态筛选启用后「全部」解除选中，点击恢复第一页、原关键词和本地片库混合结果。空态清除筛选也保留搜索词。

## Verification

- Go HTTP 夹具验证完结、连载、查询参数、未知状态与分页。
- Chromium 和 WebKit 验证筛选状态、分页、失败恢复、复用现有控件和旧桥兼容。复验前端类型、生产构建及 Go 全量。

## Build Result

Go 全量、vet、苹果 CMS 竞态测试、生产前端构建和 166 项 Vitest 通过。Chromium 44 项通过，WebKit 首轮 43 项通过，原有封面测试媒体加载超时后单独通过。Apple Silicon 实测筛选、打开详情、播放及保存进度，本地 HTTPS 两种筛选请求均通过。原生演练曾遇到默认启动等待不足，以及辅助功能按钮角色与脚本预期不同。调整夹具后通过。证据保存在主工作区 `build/bin/qa-cms-search-completion/`。
