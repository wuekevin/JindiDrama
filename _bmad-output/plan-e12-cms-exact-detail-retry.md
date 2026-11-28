---
title: 'E12 苹果 CMS 错误详情可重试'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '806b4ca9b66e1a5b37fc4d91aad67271ae52e330'
route: oneshot
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

苹果 CMS 单剧详情仅接受请求 ID 对应的唯一记录。响应给出其他剧目或多条记录时，详情应显示可重试的目录错误，且不能颁发播放票据。空列表及明确下架仍显示未找到。桌面桥收到错 ID 的成功响应也应检出并允许重试，正确响应恢复原短剧选集与播放。

</frozen-after-approval>

## Implementation Notes

复用 Go 现有目录错误与前端重试状态。详情保持原单请求，播放继续从同一详情响应核验剧目及分集。

## Plan Change Log

## Review Triage Log

- 快速评审无待修项。

## Verification

- Go 控制夹具覆盖错 ID、多项、空列表、下架及拒绝播放票据。
- Chromium 和 WebKit 控制夹具验证同一路由重试并恢复原剧目第 3 集真实媒体。


## Results

- 两种错误详情在旧 Go 实现被判为未找到，旧浏览器夹具进入空态。修复后可在原详情重试，错误记录不能获得播放票据。
- Chromium、WebKit 片源目录与播放各 93 项，无测试重试。前端类型检查和生产构建、Vitest 135 项、Go 全量、vet 和苹果 CMS 竞态通过。Chromium 首轮因磁盘空间不足退出，释放重复测试数据的磁盘块后用同一摘要复跑。
- Apple Silicon 隔离 Wails 构建用合成传输触发错 ID，恢复后实际点击第 1 集及播放，媒体请求成功，退出保存 3043 ms 且 SQLite 完整性通过。实际授权公网片源和当前跨平台成品仍待验收。
