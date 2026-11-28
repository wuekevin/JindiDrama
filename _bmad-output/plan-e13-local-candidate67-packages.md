---
title: 'E13 累计 .67 双平台归档回归'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '53f0f535b2d21737e4b7053a4f869c66d5904d75'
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

集中生成含 WebKit 搜索布局、片库焦点和演示视频快进修复的 Windows x64 与 macOS Universal 测试候选，复算两份 SHA-256 清单并检查安装器载荷与两种 Mac 架构。用最终 Mac ZIP 验证启动、退出、回滚及新版播放器的实际进度保存。记录托管、原生和正式发布验收边界。

</frozen-after-approval>

## Implementation Notes

按照隔离发行源码、锁文件和本机 NSIS/Wails 工具构建。用当前提交的全量浏览器日志及独立构建摘要复核最终归档的前端内容。

## Verification

- 两平台从最终目录校验清单。Windows 安装器解析并核对主程序。macOS 核对双架构最低系统、应用资源和隔离测试签名。
- 从最终 macOS ZIP 启动、正常退出、验证 SQLite 回滚。以临时本地资料完成播放进度读写验收。
- 生产源码、依赖及三种二进制架构的漏洞扫描。

## Results

- Windows x64 和 macOS Universal 共 13 项最终 SHA-256 通过，原生验收后再次复验。Windows 安装器主程序与便携版一致，两种 Mac 架构最低系统均为 13.0。
- 干净 Go 缓存重跑 macOS 随附说明生成，归档摘要保持一致。最终包的三个架构含与全量浏览器测试前端相同的 69 个文件。Vitest 128 项、Go 全量与 vet、Node 18 项及 Python 19 项通过。生产依赖及各架构测试二进制未报告已知漏洞。
- Apple Silicon 从最终 ZIP 启动、正常退出、验证活动 WAL 回滚及 SQLite。独立播放资料正常退出后第 80 集为 23960/24000 毫秒、99%。正式签名、托管与其他原生平台仍待验收。

## Review Triage Log

- 快速评审未发现需要修正的验收问题。
