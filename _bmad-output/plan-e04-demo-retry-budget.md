---
title: 'E04 演示媒体自动重试次数边界'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '0efdb2ac402820e175a5b0a10c4b9fece72a63e6'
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

演示播放器遇到媒体错误时最多自动重载两次。每次重载只读到元数据就失败时也应显示可操作的失败界面。同一次媒体尝试的重复错误不消耗额外次数，手动重试或切换媒体后重新计数。

</frozen-after-approval>

## Implementation Notes

预算归当前加载。现有标志区分活跃媒体尝试与延迟重试。保留 0.5 秒、1 秒退避、播放偏好和书签写入流程。用真实演示媒体触发元数据事件后注入受控错误。

## Plan Change Log

## Review Triage Log

- low，补足手动恢复证据。浏览器断言视频真正播放并且时间推进。单测验证手动重载预算归零，以及切集取消上一集的排队重试。
- low，片尾状态可能收到迟到媒体错误的观察暂未复现。真实片尾、重播和自动续集用例通过，当前修复范围是活跃媒体尝试的重试边界。

## Verification

- 在 Chromium 与 WebKit 验证初次加载加两次重试后显示错误。清除注入错误后，手动重试恢复真实媒体。
- 单测覆盖同一加载重复错误、元数据不重置预算和进入下一集重新计数。保留已有无元数据失败、续看、切集及片尾回归。
- 前端构建、类型检查、Vitest 和 Go 回归。记录工作区实际测试范围。

## Results

- 基线 Chromium 在 6 秒内未出现终止错误。原单测重复错误及旧元数据会把次数回退到 0。修复版按 0.5 秒、1 秒退避，仅自动重载两次。两个引擎和原生 WKWebView 都验证第四次人工重载后时间确实推进。
- Chromium 431 项、WebKit 完整复跑 431 项、Vitest 129 项通过。WebKit 首轮磁盘空间不足，旧测试输出保留作证据。生产前端摘要在复跑前后相同。Go 全量、vet 和 Windows x64 生产交叉编译通过。
- Apple Silicon 以独立应用标识和受控错误探针完成真实媒体的验证。正常退出且 SQLite 完整性通过。跨平台托管成品留到集中验收。
