---
title: 'E13 正式打包 WebKit 全量回归'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'f900fe73d7798d4fd2e0523b8a59c6a0574d215f'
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

在 Apple Silicon 实际执行正式打包要求的 WebKit 全量浏览器测试。定位阻塞，并用产品路径复验修复。记录生产前端摘要、实际测试总数及发布所需的其余验收。

</frozen-after-approval>

## Code Map

- `.github/workflows/package.yml` 在 macOS 正式打包中使用同一生产前端执行 Chromium 和 WebKit 全量。
- `frontend/playwright.config.ts` 使用单 worker，并支持生产前端预构建。
- 浏览器测试会生成对照截图。隔离工作树承载输出，保留主工作区及发行工作区的原始设计截图。

## Implementation Notes

复用已锁定的 Node 22、Chromium、WebKit 和前端依赖。两浏览器分别在相同提交的隔离工作树执行，从相同生产前端摘要本地构建 .79。测试日志和 JSON 结果保存在主工作区 `build/bin/qa-release-webkit-full/`。

## Plan Change Log

## Review Triage Log

- low，已澄清。macOS 归档使用独立 QA 应用标识与临时签名。旧资料验收覆盖 SQLite 历史续看，正式应用标识对应的 WebView 配置迁移仍待实测。
- low，已补齐。按发布说明列出签名交付包、远程标签、发行草稿、公开附件复验和签名版在线升级。

## Verification

- 从明确的发行提交建立临时工作区，重建生产前端，执行 439 项 WebKit 测试并记录结果。
- 按正式门槛核对浏览器测试前后生产前端摘要，恢复临时工作区的生成截图后检查 Git 状态。

## Build Result

- Chromium 与 WebKit 各 439 项通过，报告核对用例完全匹配，零重试或跳过。恢复生成截图后两个工作树均干净。
- Go 全量、vet、模块校验、前端类型检查、166 项 Vitest 通过。npm 依赖、Go 源码和二进制审计均未报告已知漏洞。
- 同一发行源码构建 .79 的 Windows 测试包与 macOS 独立 QA 归档，13 项 SHA-256 与三套 69 个生产前端内嵌文件通过。Apple Silicon 原生启动、回滚和 .67.2 资料续看通过。Windows、Intel Mac 原生运行待验收。正式签名和公证后需核对签名交付包、标签、草稿、公开附件 SHA-256 和签名版在线升级。
- 初次 WebKit 被磁盘空间打断。清理可重建缓存后重新执行完整测试。Go 编译在缓存清理时遇到缺失中间文件，使用当前测试的独立缓存全量重验通过。Windows 交叉打包产生的四个临时路径归档到证据目录，源码工作树退出时干净。
