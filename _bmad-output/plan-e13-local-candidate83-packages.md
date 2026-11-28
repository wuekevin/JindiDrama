---
title: 'E13 .83 累计测试包与本机验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'ee7087647a24d8428d51bc23d874e5111ef5a18c'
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

集中构建苹果 CMS 固定筛选冲突与保留参数别名两项修复。使用同一发行提交生成 Windows x64 与 macOS 通用测试包，复验 SHA-256、前端文件和 Apple Silicon 成品启动与回滚。

</frozen-after-approval>

## Implementation Notes

打包使用隔离工作树与锁文件；macOS 使用临时签名和独立标识。前端与 .82 逐字节一致时，沿用其双浏览器回归证据。以当前提交补验 Go、打包及原生验收。

## Plan Change Log

## Review Triage Log

- 已强化续看测试，限制首个播放采样时间并验证实际向前播放，排除从零开始自然走到旧进度的误通过。原始归档重跑通过。

- 已补存 vet 与 actionlint 的命令和退出码，便于复核无标准输出的成功。
- 已注明原始 .83 归档的 CMS 证据覆盖片源不可用和重试。两项修复的成功路径在当前 Go 回归及各自隔离 Wails 夹具中验证，授权公网原包仍待联调。

## Verification

- 证明前端源码、锁文件、构建摘要与已测输入一致。核对三个可执行切片中的前端资源。
- 核对安装器负载、架构和两平台校验清单。Apple Silicon 从归档启动，检查活动 WAL 回滚与旧资料续看。
- 执行当前提交的 Go 测试、依赖审计和发行脚本检查，并记录仍需正式验收的环境。

## Build Result

- Windows x64 安装版和便携版、macOS 通用 ZIP 从指定提交生成。13 项清单分别用两种工具复验，三个切片各验证 69 个内嵌前端文件。
- 重新生成的 .83 前端与 .82 两套浏览器各 451 项的输入相同。Windows 安装负载、macOS 架构与临时签名边界检查通过。
- Apple Silicon 通过原包启动、活动 WAL 回滚、旧资料续看和 CMS 不可用时的重试。Go、Vitest、发行脚本和依赖检查通过。
- 首轮 Go 测试避开与 Wails 打包生成文件的并发后通过。全量竞态构建遇到空间不足，清理重复产物后先完成 App 竞态测试，再执行全量。
- Windows 和 Intel Mac 原生、GitHub 当前批次、正式签名、授权公网源及签名版更新另需验收。
