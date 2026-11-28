---
title: 'E13 .77 的 GitHub 验收与默认分支同步准备'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '77d491b0c5dc3e8c06aaa317d789a2d4131aa928'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

核对已验收的 .77 精确打包源码，为下次集中 GitHub 验收建立本地测试引用。另准备默认分支同步的本地审核候选，保留本地 main 的两条提交和现有历史。核对 GitHub 默认分支上开放告警的版本范围，并保留独立发行源码检查。

</frozen-after-approval>

## Implementation Notes

将测试引用固定到实际 .77 本地包对应的源码。默认分支的审核提交由本地 main 与当前独立发行源码作父提交，文件树直接取独立发行源码。正式构建仍基于通过历史检查的独立发行源码。使用单独检出重建前端与运行扫描。

## Plan Change Log

## Review Triage Log

- low，已修订。摘要比较覆盖已跟踪文件差异、暂存差异和路径状态。记录按这三项限定。补存前后摘要和核对结果。
- 额外保留两个独立发行历史检查各自的提交及树标识，以及远端三个引用的查询范围与读回结果。

## Verification

- 核对 GitHub 当前默认分支基线、两个本地引用、审核候选的父提交、祖先关系及文件树。通过摘要核对建立本地引用前后的已跟踪差异、路径状态和暂存区。
- 审核候选重新构建的前端与 .77 生产摘要一致。Go 全量、vet、Vitest 151 项和两种 Go 构建标签扫描及 npm 完整审计通过。
- 核对 GitHub 当前 35 条开放 Dependabot 告警，旧版本命中 35 条，候选命中 0 条。检查范围限于读取到的开放告警。
- 复验 .77 双平台 13 项 SHA-256。两个本地引用建立后重新读取 GitHub，默认分支和两个候选引用的远端读回与之前一致。

## Build Result

- `codex/smoke-20261129-77-ready` 固定在 `5b8434d14a09a057ab6d46b48f2f293196d17810`。`codex/default-branch-sync-review-20261129` 固定在 `d744da84ae75f4401edf6788bf3ebf8833b14760`。远端仅返回原有默认分支。
- 最新生产前端摘要与 .77 安装包输入一致。13 项 SHA-256 通过，35 条开放告警的版本范围逐项对照完成。证据位于主工作区 `build/bin/qa-default-branch-sync-77/`。
