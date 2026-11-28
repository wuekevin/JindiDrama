---
title: 'E13 公开下载完成后的发布状态复验'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '376fb6732ceec0f7f40420ed77130a2ed5a819ac'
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

公开下载验收在所有字节校验结束后，应重新确认 GitHub 频道仍指向同一发布、Git 标签仍对应构建提交，且现场附件仍是已实际下载的文件 ID。下载期间发生变化时，以失败退出。附件返回顺序变化可正常通过。草稿和仅核对元数据的验收仍使用各自原有路径。

</frozen-after-approval>

## Implementation Notes

复用当前线上发布与标签读取、交付元数据校验和 SHA-256 验收。完成阶段按名称比较附件 ID，逐项确认本轮下载与复验所见一致。本轮使用离线变更夹具，保留真实 GitHub 和本地测试包验收记录。

## Plan Change Log

## Review Triage Log

- 低，已修复。首次送审差异尚未收录实测状态，已将结论补入 `docs/STATUS.md`。
- 中，已修复。原回归只能证明发出全部下载请求，新增请求与 SHA-256 完成事件的顺序断言，确认 11 个附件全部通过后才发出两项复查请求。

## Verification

- Node 22 和 Node 26 运行 `node --test scripts/package-checksums.test.mjs scripts/assemble-release.test.mjs`。模拟在所有文件下载期间切换稳定频道、替换相同字节的附件、移动 Git 标签，以及最终页面不可访问。
- 保持原始成功用例，验证返回顺序不同但附件 ID 相同能够通过。重新复验 .67.2 原始 ZIP 与 .73 本地清单。


## Results

- 基线在 11 项附件 SHA-256 完成后仍错误报告通过。修复后，频道切换、同字节附件换 ID、最终频道 404 和标签移动均拒绝整体验收。附件顺序变化时正常通过。
- Node 22.23.5 与 26.8.2 各通过 19 项测试。真实 .67.2 两份 Actions ZIP 及其中 13 项、.73 本地两平台 13 项 SHA-256 复验通过。
- 真实 GitHub 稳定版端点返回 404，发布列表为空。签名版公开下载与桌面在线升级留待正式验收。
