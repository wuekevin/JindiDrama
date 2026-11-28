---
title: 'E13 .81 累计测试包与本机验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'a2fecc522583e0c753c83134247d49e21ce7e379'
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

集中构建 .80 之后的片源搜索空态、Windows 签名证书用途预检和 macOS 公证凭据预检。以同一提交和相同生产前端运行双浏览器回归、各架构打包、SHA-256 校验及本机原生验证。

</frozen-after-approval>

## Implementation Notes

创建相互隔离的构建与测试工作树。使用已有锁文件和发行工具，macOS 使用独立 QA 标识与临时签名。Windows 为本机交叉构建测试包。

## Plan Change Log

## Review Triage Log

- 已补齐平台清单、报告、原生和升级证据的入口，也记录 Go 模块与 npm 锁文件的构建前后核对。
- 已区分使用三个 Go overlay 的 .80 升级夹具和原始 .81 ZIP，并区分升级样本与独立的活动 WAL 回滚。
- 已在 .81 重跑本机 PowerShell 夹具及合成 PFX 专项，Windows 临时密钥模式和真实签名仍待 Windows CI 与正式凭据。

## Verification

- 核对冻结源提交、依赖锁、生产前端摘要、Chromium 与 WebKit 用例集合。
- 构建 Windows x64 安装版与便携版、macOS Universal ZIP，核对内嵌前端、架构、安装载荷和两平台 SHA-256 清单。
- Apple Silicon 从归档启动，检查关闭、SQLite 活动 WAL 回滚和旧资料断点续看。核对正式 macOS 验收入口拒绝临时签名。
- 执行 Go、前端、发行脚本和依赖检查，将实际结果和正式发布门槛记入 STATUS.md。

## Build Result

- Windows x64 安装版和便携版、macOS Universal ZIP 均从指定提交构建。13 项 SHA-256 两次通过，三架构分别与生产前端核对 69 个文件。
- Chromium 和 WebKit 分别一次通过相同的 443 项，运行前后摘要一致。原生 Apple Silicon 启动、SQLite 活动 WAL 回滚和 .67.2 资料续看通过。
- .80 至 .81 本机更新演练验证取消、错误摘要、正确归档保存和升级，9 张 SQLite 表与三个 WebView 设置键一致。旧版演练启动前需将复制的通用可执行文件移出测试包，保持原始归档不变。
- Windows、Intel Mac、GitHub、正式签名与公证仍待平台或凭据验收。
