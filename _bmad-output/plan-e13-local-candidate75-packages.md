---
title: 'E13 .75 累计双平台本地测试候选'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'bcc3c8860aaeb721ffd0ecf74adad8757fb0006e'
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

从同一独立候选提交构建 Windows x64 安装器、Windows x64 便携程序与 macOS Universal 测试 ZIP。校验双平台清单，验证安装包、前端字节、Apple Silicon 原生启动和数据库回滚。跑与候选实质变化对应的目录、播放、设置和 Go 回归，并记录实际范围。

</frozen-after-approval>

## Implementation Notes

重复使用已验证 .74 打包工具及命令，版本升到 `v0.1.0-smoke.20261128.75`。复用当前独立发行工作树作为唯一源码。前端构建摘要比对 E12 苹果 CMS 详情修复的生产资源。

## Plan Change Log

## Review Triage Log

- 已修复。澄清 NSIS 安装包外层封装与内含的 x64 主程序，并区分 macOS Universal 双切片与已完成的 Apple Silicon 原生运行。

## Verification

- Windows x64 NSIS 安装器、便携版、macOS Universal ZIP 构建与校验清单复算。
- 核对 Windows 安装器文件、macOS 两切片及最低系统版本，逐字节比对三个架构的内嵌前端。
- Apple Silicon 从测试 ZIP 解包启动、正常退出并回滚数据库。
- Go 全量与 vet，生产类型检查、单测、Chromium 与 WebKit 的片源、播放和设置回归，以及发行脚本和依赖检查。

## Build Result

- Windows 安装器内含 x64 主程序，与 x64 便携版及 macOS Universal ZIP 同源。最终两平台 13 项 SHA-256 经两种工具复算，三个架构的 69 个内嵌前端文件匹配生产构建。
- Chromium、WebKit 设置、片源及播放专项各通过 140 项。Vitest 135 项、Go 全量与 vet、Node 20 项、Python 25 项及发行源码检查通过。依赖和二进制检测未报告已知漏洞。
- Apple Silicon 从原始 ZIP 正常启动和退出，验证活动 WAL 回滚、旧资料续看和实际 GitHub 更新检查。macOS 首次构建遇到磁盘不足，固定源码和前端摘要后续跑通过。
- Windows 和 Intel Mac 实机、托管验证、正式签名公证、签名版联网升级以及授权片源仍待实测。
