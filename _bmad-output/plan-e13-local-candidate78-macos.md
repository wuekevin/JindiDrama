---
title: 'E13 .78 macOS 通用包本地恢复与双平台验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '2d6693aa027840089e162fcb39d39567500452c0'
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

对与 Windows 成品同一提交的 .78 生产前端打包 macOS Universal ZIP，在 Apple Silicon 验收原始归档。将双平台产物保存在项目目录，复算清单，并更新当前本地发行候选。

</frozen-after-approval>

## Implementation Notes

使用专用临时内存卷承载检出、Go 临时文件和 Mac 成品。原生回滚首次仍使用磁盘上的用户缓存而失败。复验为该测试进程指定隔离 HOME，保持原始归档字节一致。产物写回项目后两种工具复算清单，保留可重复验证的日志。内存卷路径已消失，并清理了失效的临时检出登记。

## Plan Change Log

## Review Triage Log

- low，已写明 Mac 归档使用独立测试应用标识。另记录续看测试用的是 .67.2 的 SQLite 资料副本。
- low，已更新准备阶段的时态。当前状态表指向双平台均已生成的 .78。

## Verification

- 两份成品均来自 `60f870ea57748740b18575c97348ccf520b51f0b`，Windows 可执行文件与 macOS 两个切片内嵌的 69 个前端文件与已有浏览器全量及专项回归的生产前端一致。
- Mac 归档是 arm64 和 x86_64，最低目标 macOS 13，使用独立 macOS 测试应用标识，临时签名验证成功。原始归档实际 Apple Silicon 启动、正常退出及活动 WAL 回滚。以旧 SQLite 资料副本验证续看。
- Windows 与 macOS 共 13 项 SHA-256 用项目工具和系统工具在临时目录及项目目录复验。GitHub 当前批次、Windows 与 Intel 原生以及正式签名、公证、签名版在线升级和授权片源仍待验证。

## Build Result

- Mac Universal ZIP 40.98 MiB，已写回项目目录。Windows 7 项与 macOS 6 项 SHA-256 通过两种工具复验。正式 GitHub 三架构任务的最新成功记录仍为 .67.2。
- Apple Silicon 原始归档的启动、退出、活动 WAL 回滚及旧 SQLite 副本第 80 集 12 秒续看通过。所有原生测试及校验证据已保留在主工作区 `build/bin/qa-release-source-78/`。
