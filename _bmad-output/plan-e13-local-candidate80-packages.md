---
title: 'E13 .80 累计测试包与本机验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '5f9c85da5552d870d94eb5a96053f5ac5315cd89'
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

将 .79 后的搜索与发布流程三项修复集中构建成 Windows x64 和 macOS Universal 测试包。以同一源提交和同一生产前端核对全量浏览器、原生与发行程序。复验包内 SHA-256、Windows 安装载荷和 Apple Silicon 原生启动。

</frozen-after-approval>

## Implementation Notes

使用隔离的发行工作树及已锁定的包工具，包证据保存在主工作区 `build/bin/qa-release-source-80/`。macOS 使用独立 QA 标识与临时签名，Windows 为未签名测试包。

## Plan Change Log

## Review Triage Log

- 已补齐候选摘要和产物入口，保留最新 GitHub 验收版本的独立记录。
- 已列出 Windows 原生安装与 WebView2、Intel Mac 原生运行和当前候选 GitHub CI 的验收边界。
- 已逐个核对 Windows x64 及 macOS 两个架构的 69 个内嵌文件与生产前端。

## Verification

- 复核 Chromium、WebKit 用例集合和生产前端摘要，Go 与发行脚本同一提交执行。
- 核对归档和程序内嵌文件、Windows 安装版与便携版的一致性、两平台共 13 项 SHA-256。
- Apple Silicon 以归档中的应用实际启动，验证 SQLite 回滚与旧资料断点续看。

## Build Result

- Chromium 和 WebKit 分别一次通过相同的 442 项端到端用例。各自运行前后的生产前端摘要一致，测试工作树干净。
- Windows x64 安装版和便携版、macOS Universal ZIP 均从指定提交构建。两平台共 13 项 SHA-256 由项目脚本和系统工具独立复验。
- Apple Silicon 从测试归档实际启动，验证 SQLite 活动 WAL 回滚和 .67.2 资料续看。正式验收入口在启动前拒绝临时签名的归档。
- Windows 和 Intel Mac 原生、当前批次 GitHub、正式签名与公证列于发行验收表。
