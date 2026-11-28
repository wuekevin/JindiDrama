---
title: 'E13 .76 累计双平台本地测试候选'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '43ad1112acace31778c0d2c931193abf7f74a505'
route: oneshot
route_source: auto
risk: medium
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

保留累积修复并从同一发行提交构建 Windows x64 安装器、便携版和 macOS Universal ZIP。使用一致的生产前端验证三种架构的内嵌资源。核对双平台校验清单、浏览器全量和 Apple Silicon 原生使用。

</frozen-after-approval>

## Implementation Notes

复用 .75 已核对的 Wails、Node、NSIS 和 Go 工具链。使用匹配摘要的生产前端和独立浏览器结果目录。按清单记录已通过的用例并补跑余项。原生验收使用隔离资料及测试签名。

## Plan Change Log

- 首次原生烟测在低可用空间时系统解包失败。释放可重建的隔离缓存后，复算原归档并续跑。
- 第一次浏览器任务随执行环境中止，完整归档和构建摘要已保留。并跑也遇到磁盘空间不足。保留已通过日志，按同一前端摘要串行分批补跑缺项。

## Review Triage Log

## Verification

- Windows 安装器内主程序与便携版逐字节匹配，验证卸载器和 WebView2 引导程序。macOS 双切片最低 13.0，原始 ZIP 可从系统工具完整解包。核对三个架构的 69 个内嵌文件。
- Chromium 和 WebKit 各运行 17 个文件中的全部 434 项，按用例位置和名称与各自完整清单比对。
- Apple Silicon 实际启动、退出、回滚活动 WAL、读取 .67.2 资料并从第 80 集续看。屏蔽词名称与关键词重启保留、GitHub 更新频道实读通过。
- Go 全量和 vet、Vitest、发行工具与依赖扫描通过。原始文件移到交付目录前后，各用项目脚本和 shasum 验证两平台 13 项。

## Build Result

- .76 从 `43ad1112acace31778c0d2c931193abf7f74a505` 构建，Windows 安装器 22.59 MiB、便携版 32.48 MiB，macOS 通用 ZIP 40.98 MiB。
- Windows 成品为未正式签名测试包，macOS 使用独立测试标识和临时签名。当前候选的 GitHub 三架构验收、正式签名及公证、签名版在线升级和授权公网片源仍待实测。

## Subsequent Verification

- Apple Silicon 使用原始 .76 及隔离 SQLite 在 1180×720、220% 缩放下验证演示手机号与扫码登录。实际覆盖隐私说明焦点、明确确认、错误代码、二维码过期刷新、两种会话重启恢复和退出重启。原数据逐项一致，完整号码和验证码未入库或日志，双平台 13 项摘要及官方 Provider 禁用和脱敏专项通过。
