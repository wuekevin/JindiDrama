---
title: 'E13 复验 GitHub 原生摘要与上传步骤'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'ec038a82007fc51aba2c92feecf38b7a59d01db9'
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

草稿及公开发行复验必须确认两平台工作流均在原生检查后成功生成与验收文件绑定的正式清单，然后成功上传。普通 smoke 的通用清单步骤不作为正式证据。缺失、跳过、失败、重复或顺序错误的正式步骤必须拒绝交付。

</frozen-after-approval>

## Implementation Notes

给正式清单独立步骤，仅执行已有的原生摘要比较。工作流为上传步骤命名，发行复验按同轮 GitHub 任务步骤核对。普通 smoke 继续使用原来生成方式。

## Plan Change Log

## Review Triage Log

- 低，已修复。公开元数据和公开下载入口新增缺少正式清单步骤的拒绝断言，并核对不发出公开附件请求。
- 低，已修复。双平台原生启动步骤纳入异常矩阵，直接验证正式清单在原生启动之前生成也会失败。

## Verification

- 正式发行离线夹具覆盖双平台正常和异常顺序，旧的通用清单名称、缺失、失败与跳过。
- 工作流静态检查，重新验收实际 .67.2 smoke ZIP 和内部 SHA-256。


## Results

- 对照验证旧的通用摘要步骤曾被正式复验接受。修复后，两平台均须先完成原生步骤，再生成正式清单并上传。旧步骤、缺失或异常记录被拒绝。
- Node 22、26 各通过 20 项发行测试。GitHub 工作流静态校验和模式分支检查通过。
- .67.2 的两份原始 smoke ZIP 和附件 13 项 SHA-256 匹配。实际签名包与本批远端验收仍待运行。
