---
title: 'E13 macOS 持续集成与正式打包的 WebKit 回归'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'c6cf002b3e8f49413239abd9b590ed30b0d41e2e'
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

macOS 持续集成与正式打包须在同一预构建前端上分别运行 Chromium 和 WebKit 全量回归。正式打包只有两套测试和前端摘要核对均成功后才继续。Windows 继续使用 Chromium，并保持签名、产物校验及原生验收的现有顺序。

</frozen-after-approval>

## Implementation Notes

复用前端锁文件和 Playwright 测试入口。macOS 的正式打包沿用现有发行校验步骤和已验证前端摘要，供后续打包及交付复核。

## Verification

- 静态校验两个工作流和 Bash 脚本。验证 macOS 运行 WebKit、Windows 跳过 WebKit。模拟浏览器失败时打包门槛停止。
- 在本机运行 macOS 正式打包的实际前端门槛命令，确认两浏览器全量通过、工作区清理和摘要一致。保留托管运行待验收状态。
- 运行 Node 释放验证工具测试。

## Results

- 本机从工作流提取的 macOS 正式前端步骤执行成功。Chromium 和 WebKit 各 410 项通过，Vitest 128 项和类型检查通过。与 .67 相同的前端摘要在截图复原和工作区检查后写出。
- Actionlint 和 18 项 Node 发行工具测试通过。模拟 WebKit 失败及摘要变化均阻止写出验收摘要。Windows 路由通过模拟检查。GitHub 上的新工作流和签名打包仍待执行。

## Review Triage Log

- 验收证据，已关闭。评审开始时本机步骤仍运行 Chromium，之后原进程完成了两套浏览器、工作区检查与最终摘要写入。
- 仓库要求，已关闭。实际结果和托管待验收状态已记入 `docs/STATUS.md`。
