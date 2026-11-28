---
title: 'E12 苹果 CMS 详情年份与同年浏览'
type: feature
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'de40264e95334c488691b95cd5eedacc4127e63c'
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

苹果 CMS 详情展示片源明确提供的四位年份。在支持年份分页的桌面桥上，点击年份可浏览同年短剧。数据缺失或无效时不显示年份，旧版桥仍可正常浏览并保留播放、集数和收藏等操作。

</frozen-after-approval>

## Implementation Notes

复用已有目录详情响应与同年搜索路由。年份解析与搜索响应校验使用同一规则。

## Plan Change Log

## Review Triage Log

- 中，已修复。宽布局的超长分类名会挤出年份。复现后允许 CMS 标签换行并约束分类文本宽度，两浏览器验证分类和年份都留在标签区域。
- 低，已补验。移除年份桥后仍可显示有效年份，并实测通过收藏、选集及播放跳转。

## Verification

- Go 夹具验证年份取值、空值、格式与四位界限及字段省略，继承已有详情和播放规则。
- Chromium、WebKit 验证详情展示、进入同年第一页、返回详情、缺失或异常年份、旧桥仅显示年份。对照默认及 220% 布局。
- 运行生产构建、Vitest 和 Go 全量及 vet。原生隔离配置验证详情至同年目录的实际桥接。

## Build Result

两次独立生产构建摘要一致。Chromium 和 WebKit 分别通过 93 项，166 项 Vitest、CMS 竞态和最终 Go 全量、vet、Windows x64 生产交叉编译通过。首次 WebKit 有一项循环播放用例超时，最终完整回归通过。隔离 Apple Silicon Wails 实际从详情点击年份，通过本机 HTTPS 读取同年第一页，SQLite 完整性通过。对照 03 详情设计稿的标签位置核对默认及 220% 布局。证据在主工作区 `build/bin/qa-cms-detail-year/`。
