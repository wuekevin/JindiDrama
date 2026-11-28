---
title: 'E13 发布后在线频道复验'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '4cfa4daa937d0ed7cdfbe8a4347d7f859f45229e'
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

公开下载复验必须确认 GitHub 当前公开频道对应拟验收版本。稳定版现场查询桌面应用使用的最新正式发布端点，预发布按准确标签现场查询。若现场版本不同、不可见或附件不匹配，应在下载附件前停止。既有草稿与发布元数据核对入口保留。

</frozen-after-approval>

## Implementation Notes

复用目前的 GitHub 无凭据 JSON 请求和发布元数据、附件验证。由当前公开响应提供实际附件 ID。保存的 JSON 继续作为发布记录，与当前响应核对版本身份。用现有本地发行夹具复现稳定版 `/latest` 仍指向旧版，再校验正确稳定版与预发布路径。

## Plan Change Log

## Review Triage Log

- `medium` · `patch` · 成功用例改为使用与保存记录不同的现场附件 ID。夹具拒绝旧 ID，并逐项核对实际请求。
- `medium` · `patch` · 失配用例直接断言附件请求次数为零。
- `low` · `patch` · 元数据专用用例的名称注明仍有 GitHub 标签复验。

## Verification

- Node 22 下运行 `node --test scripts/package-checksums.test.mjs scripts/assemble-release.test.mjs`。覆盖稳定 `/latest`、预发布按标签、版本不一致、404、附件变化和字节失配。
- 使用公开 GitHub API 只读检查当前仓库是否存在稳定版。发布工作流使用原有候选；正式签名、公开下载和桌面在线升级另有验收记录。

## Results

- 基线复现了稳定 `/latest` 指向旧版时仍下载并通过 11 项。修复后在旧版、404、发行 ID 不匹配或现场缺少附件时均停止，附件请求为零。匹配时以新的现场 ID 核对 11 项完整字节。
- Node 22 和 Node 26 的发行工具套件各 19 项通过。公开请求返回稳定端点 404，发布列表返回 200 且为空。重新验证真实 .67.2 GitHub 原始 ZIP 与 .73 两平台 13 项本地清单。
