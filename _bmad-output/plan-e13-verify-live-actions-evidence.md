---
title: 'E13 复验 GitHub 当前任务与交付归档记录'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '06aad384d0935a36f77853d11962cfcbca8a1b88'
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

正式草稿、公开发行元数据和公开下载复验，应从 GitHub 核实同轮任务及原始交付归档。现场失败、不可读、已过期或与本地认可的必要证据不符时拒绝发布验收，且不开始公开下载。离线 smoke 复验及原有参数保留。

</frozen-after-approval>

## Implementation Notes

复用 GitHub 无凭据只读请求。核对当前任务 ID、必要步骤和顺序，再核对指定 Artifact ID、归属、大小及 SHA-256。原始 ZIP 仍由现有工具验证。

## Plan Change Log

## Review Triage Log

- 低，已修复。发布后说明补充现场任务及 Artifact 的检查顺序和可读取期限，覆盖公开元数据与公开下载两个入口。

## Verification

- 控制夹具模拟当前任务失败、任务和步骤身份不一致、Artifact 不可用，以及摘要、大小、归属或 ID 不符。
- 对 .67.2 已知公开 API 路径取实况，并复验两份原始 smoke ZIP。


## Results

- 旧代码接受本地记录成功、现场任务失败的夹具。修复后任务失败、必要记录变化及 Artifact 404、过期或不匹配均拒绝。公开模式在失败时不发附件请求。
- Node 22 和 Node 26 各通过 20 项发行测试。用 .67.2 实际无凭据读取同轮任务和 macOS Artifact，确认线上字段并比对保存身份。离线复验两份原始 smoke ZIP 及内部 13 项均匹配。
- GitHub 上的实际正式签名交付和本批托管运行仍待验收。
