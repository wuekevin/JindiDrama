---
title: 'E13 .81 默认分支同步审核'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'c0cb30c72f69d052d57d72af9a86c36e7755c136'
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

在本地准备默认分支的 .81 同步审核候选。保留已核对的默认分支和本地提交历史，使审核树与已验收的发行树一致，并逐条核对 GitHub 当前开放的依赖告警。正式打包仍从独立发行提交验收。

</frozen-after-approval>

## Implementation Notes

以已有默认分支审核候选及 .81 发行记录为合并父提交。隔离检出后核对无冲突合并、完整 Git 树、远端默认分支快进范围和依赖图。GitHub 查询使用只读命令。

## Plan Change Log

## Review Triage Log

- 已保存远端 HEAD、main 和三个指定本地引用的完整查询命令和只读返回。
- 已记录 GitHub 仓库、开放过滤条件、分页语义，第二次只读查询逐条比对相同。
- 证据锚定至 .81 验收发行提交 c0cb30c72f69d052d57d72af9a86c36e7755c136。

## Verification

- 核对远端默认分支、两条未发布的本地提交及审核分支的 Git 祖先。
- 核对默认分支审核树与 .81 发行树一致，并确认 .81 打包源提交之后只变更验收资料。
- 逐条比较 GitHub 当前告警范围与远端及审核候选的实际依赖版本。重建生产前端并与 .81 验收摘要比对，核对 GitHub 和发布分支边界。

## Build Result

完整树、祖先关系和 .81 前端摘要一致。远端依赖命中 35 条公开仓库的开放告警范围，候选依赖命中 0 条。166 项 Vitest、Go 全量和 vet、完整 npm 审计通过。审核引用在本机。远端默认分支使用原提交，正式打包仍须从通过独立历史检查的发行引用运行。证据在主工作区 `build/bin/qa-default-branch-sync-81/`。
