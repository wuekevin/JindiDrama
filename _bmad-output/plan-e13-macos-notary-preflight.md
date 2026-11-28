---
title: 'E13 macOS 公证凭据预检'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '8c00dec2e7006c3c6a2e70d28ec2653d9ad6ef69'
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

macOS 正式打包在开始构建前验证 Apple 公证凭据和团队服务连通性。预检只查询公证历史，输出固定诊断，超时或取消时结束查询。完成应用签名后再按现有流程提交和验证公证结果。

</frozen-after-approval>

## Implementation Notes

复用公证凭据读取、团队校验和可取消命令处理。预检在独立的 macOS 正式步骤运行，凭据仅限 Apple 公证所需变量。

## Plan Change Log

## Review Triage Log

- 中，已修复。取消命令可在 fork 后、设置 child 前到达。使用可控夹具在同一位置注入 TERM，原助手遗留子进程。修复后先登记 PID，再由退出清理终止并回收它。
- 低，已修复。超时断言精确匹配整行，凭据断言比较整个 env 块，覆盖额外变量和方括号形式的表达式。

## Verification

- 本机命令夹具验证预检请求参数、空历史响应、失败脱敏、团队 ID、本地无应用文件和取消。
- 工作流断言验证预检只在 macOS 正式打包执行且位于构建前，同时检查超时及凭据范围。
- 通过 macOS Python、Node 发行测试、工作流静态检查与发行历史校验。

## Build Result

原版的公证预检和取消竞态均复现。32 项 macOS Python、26 项 Node、工作流和发行历史检查通过。Apple 服务响应使用本地夹具，真实签名环境和 Release 尚未配置。证据位于主工作区 `build/bin/qa-macos-notary-preflight/`。
