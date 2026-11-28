---
title: 'E13 .78 累计候选验收准备'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '60f870ea57748740b18575c97348ccf520b51f0b'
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

把弹幕设置恢复、缩放恢复与实时跟随系统主题合并到一个候选。验证实际提交、生产前端、GitHub 入口及相关回归。获得测试分支授权后，集中执行 Windows、Apple Silicon 和 Intel Mac 冒烟打包，下载并核对产物校验清单。

</frozen-after-approval>

## Implementation Notes

本地测试引用固定到包含三项修复的独立发行提交。保持 .77 原始本地成品的记录。已检测到本机空间不足，复用相同提交的生产前端进行合并回归和本地打包尝试。发布候选成品和 SHA-256 的验证范围以实际产物为准。

## Plan Change Log

## Review Triage Log

- 已补齐推送前的 Chromium 全量证据。保留同一摘要已通过的用例，磁盘中断后从未完成的位置继续，逐项匹配 439 个用例。
- 已重新运行 Go vet 并留存同一提交、实际命令和成功退出记录。
- GitHub 工作流和下载复验仍待测试分支授权。

## Verification

- 核对独立发行历史、候选 Git 提交与树、系统可用的版本元数据、生产前端摘要及打包工作流配置。
- Chromium 全量及 WebKit 的设置、弹幕、最小窗口累计回归。Go 全量和 vet、Vitest 与发行脚本复验。
- 本地 .77 原始成品清单复验。GitHub .78 的 Windows、Apple Silicon、Intel Mac 任务和下载产物校验均需实际运行才记为通过。

## Build Result

- Chromium 全量 439 项、WebKit 专项 97 项、166 项 Vitest、Go 全量及 vet 通过。Node 发行验证分两次覆盖全部 25 项，Python 26 项通过。原始 .77 的 13 项清单复验通过。
- .78 的 Windows x64 安装器和便携版已生成。用项目工具与系统工具核对 7 项，NSIS 载荷与便携版逐字节一致。便携版内嵌文件匹配 69 个生产前端文件。Windows 实际运行待验收。
- macOS 本地首次在链接阶段写满磁盘，重试在隔离源码检出阶段写满磁盘。Windows 验收记录与浏览器回归均已保留。
