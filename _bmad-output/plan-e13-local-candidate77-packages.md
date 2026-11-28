---
title: 'E13 .77 累计 Windows 和 macOS 本地包验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '5b8434d14a09a057ab6d46b48f2f293196d17810'
route: oneshot
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

用同一个发行源码和生产前端生成 Windows x64 安装版、Windows x64 便携版与 macOS Universal ZIP。累计验收演示账号和桌面设置恢复修复，检验安装内容、版本、架构、归档可运行性和 SHA-256，并记录尚待跨平台远端验证的项目。

</frozen-after-approval>

## Implementation Notes

使用隔离检出、上次已验收的 Wails 和 NSIS 工具及锁定依赖。保留 .76 原始产物。复用应用启动、异常退出 SQLite 回滚与旧资料续看探针，并将两项会话恢复修复放进 .77 归档做原生验收。浏览器测试使用打包时的生产前端。

## Plan Change Log

## Review Triage Log

- medium，已补测。初始归档探针重启后恢复的是新会话。原始交付 ZIP 再启动前预置历史格式的有效会话，页面正确恢复，SQLite 字节和时间戳未变。
- medium，已补测。初始探针在带标记缓存的第二次启动后直接登录。补充退出应用并读回 WebView 缓存，独立确认待写标记消失，数据库原值和时间戳保持不变，再启动验证主动登录。中途辅助工具漏填手机号首位，增加对实际输入值的读回后复验通过。

## Verification

- 项目校验工具与系统 `shasum` 检验同一双平台交付目录。
- NSIS 安装器可解包，内含主程序与同批便携版一致。两个 macOS 架构切片与 Windows 主程序的架构、版本、内嵌文件与打包输入吻合。
- Mac 原始归档通过 Apple Silicon 启动、正常退出、活动 WAL 回滚。保留旧版会话并验证损坏缓存清理、登录持久化与已有观看进度。
- Chromium 和 WebKit 使用相同生产前端重跑全部 17 份规格测试。记录源代码和成品漏洞工具结果及离线可复跑的发行测试。

## Build Result

- Windows 安装器和便携版、macOS 通用 ZIP 均已生成。三个架构的 69 个内嵌前端文件逐字节匹配。交付目录移入前后均用两种工具核对 13 项 SHA-256。
- Apple Silicon 原始 ZIP 的启动、退出、活动 WAL 回滚、损坏会话恢复、重启和旧资料续看通过。续看首次受同一测试标识的缓存影响，隔离测试缓存后用原始归档重跑通过。Windows 和 Intel Mac 原生运行仍待验证。
- 两种浏览器分别匹配 434 项，Vitest 151 项，Go 全量及 vet，Node 25 项和 Python 26 项通过。生产依赖及二进制的扫描未报告已知漏洞。
