---
title: 'E12 苹果 CMS 固定年份区间筛选'
type: fix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '553dc7e3f568ec58f9ae9b641890459eb1596aef'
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

运营方配置苹果 CMS V10 年份区间后，搜索和联想可精确筛选区间内的一年。区间外返回空结果且不请求。清除筛选回到原配置，接受的查询范围不得超出源端约束。

</frozen-after-approval>

## Implementation Notes

识别单值标准年份区间和反向区间。遵守 V10 的 1900 年下限与服务端当年加三年上限。在跨年时区可能有歧义的上限附近，保留原查询并校验响应。未明确识别或重复的参数保持原行为。

## Plan Change Log

## Review Triage Log

- 中，已修复。V10 在校验范围下限前先将四位端点转成整数。区间端点允许前导零与零，再按 1900 下限处理。增加正反向回归与原生夹具。
- 中，已补验。区间外输入并提交新关键词，检查无联想、无请求及空态。清除年份恢复双年份结果并保留新关键词。重跑按动作后的请求集合验证，允许其间的联想请求交错。

## Verification

- 复现区间内未收窄导致的错年错误。验证筛选、分页、完结、关键词、清除、区间外空态与保留运营查询。
- 验证 V10 下限、上限及跨年时区窗口。检查重复或不明确配置，以及上游仍返回错误年份的情况。
- 使用原生 Wails 与本机 HTTPS 夹具验证范围内筛选、范围外空态和恢复。核对前端摘要、Go 检查和 SQLite 完整性。

## Build Result

- Go 测试覆盖正反向区间、分页、区间外不发请求、清除恢复、V10 日历边界及重复参数。
- Go 全量、vet、App 和 Provider 竞态、Windows x64 交叉编译通过。Apple Silicon 上使用 69 个相同生产前端文件的 Wails 构建复验区间内搜索和联想、区间外空态与恢复。SQLite 完整性为 ok。
