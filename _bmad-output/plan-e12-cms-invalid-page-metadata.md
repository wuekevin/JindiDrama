---
title: 'E12 苹果 CMS 无效上架列表支持重试'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'c3fb298d269404e49fa4cdeb18d3ef3ca95651a9'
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

苹果 CMS 目录返回上架条目，但所有可见条目因无效 ID 或空标题无法展示时，应显示目录暂不可用并沿用原重试流程。真实空页、只含未上架条目的页面、含可用条目的混合页保持原分页行为。

</frozen-after-approval>

## Implementation Notes

首页、搜索和分类复用 Provider 的列表入口。现有 Wails API 直接转发目录错误，Vue 使用已有错误与重试流程。改变列表语义，保留分类匹配、页码核对、详情和播放校验。

## Plan Change Log

## Review Triage Log

- 无需要处理的发现。核对页码与分类优先级、首页和搜索重试入口、设置保留旧地址及测试覆盖。

## Verification

- Provider 测试覆盖无效 ID、清洗后为空的标题、混合页、空页和已验证的未上架页。
- Go 桌面桥对同一关键词和页码返回目录错误。合成上游恢复后重试得到正常数据。
- Go 全量、vet、App/CMS 竞态和 Windows amd64 交叉 vet。现有浏览器专项验证错误、分页和重试。

## Results

- 基线用例复现三类无效页和 Wails 搜索绑定误报空结果。修复后目录、搜索、分类及设置覆盖通过。可用记录、空响应、已验证下架和分类不符的处理保持预期。
- Chromium 与 WebKit 专项各 5 项，Go 全量与 vet、App/CMS 竞态和 Windows x64 交叉 vet 均通过。
- Apple Silicon 原生 .70 使用合成传输，验证首页加载失败、实际重试按钮、恢复剧目和正常退出，隔离库完整性为 ok。本机直接链接补充 UniformTypeIdentifiers 后通过。
