---
title: 'E13 .74 累计发行候选双平台验收'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'f4bd6bb738555774b52f82cc46fc5b69deaf9b0b'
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

把 GitHub .67.2 之后的累计改动作为同一候选验证。以干净发行提交构建 Windows x64 和 macOS Universal 测试包，核对同一生产前端、两平台 SHA-256 和可在本机执行的原生行为。候选源码与包、测试结果可逐项对应。若获得本批公开测试授权，以同一提交执行 GitHub 双平台与 Intel Mac 冒烟验收。签名、公证、公开正式版升级和授权上游以各自实际证据记录。

</frozen-after-approval>

## Implementation Notes

复用 .73 的隔离打包、整套浏览器回归和产物核验脚本。锁定 Node 22、Go 及 Wails。逐个校验 Windows 安装器内容、两种 Mac 架构和程序内嵌前端。以原始 Mac ZIP 复验 Apple Silicon 启动、回滚和旧资料。若托管打包获得授权，下载原始 Windows 与 Mac Actions ZIP 并核对官方摘要、内部清单、作业记录和提交。

## Plan Change Log

- macOS 初次链接和 WebKit 两次写截图时出现 ENOSPC。保留失败日志，清理可再解包的文件，并在保留旧截图路径、内容和时间戳的前提下合并相同磁盘块。随后在原提交、原前端摘要上完成重跑。

## Review Triage Log

- 中，已修正。Windows 证据来自安装器解包、卸载器归档验证和二进制比对。状态改为明确记载解包范围。
- 中，已修正。追加本批 GitHub 双平台打包、原生回归和 Actions 下载复验的授权状态。
- 低，已修正。明确证据目录及对应的提交、生产前端摘要、内嵌文件校验和回归结果。
- 低，已修正。明确 macOS 原生证据使用交付 ZIP 的独立应用标识及临时签名。

## Verification

- Node 22 构建及类型检查、Vitest、全量 Chromium 和 WebKit、Go 全量、vet、发行脚本和依赖扫描。
- 双平台包 SHA-256、程序嵌入的构建文件、Apple Silicon 原生启动及隔离资料回读。
- 托管验收以实际工作流和原始下载 ZIP 为证据。


## Results

- 本地交付 Windows 安装器和便携版，以及 macOS Universal ZIP。发布目录内 Windows 7 项、macOS 6 项 SHA-256 经两种工具复算一致。Windows PE 与两种 macOS Mach-O 架构包含完全匹配的 69 个前端文件及 5 个目录。
- Chromium 与 WebKit 各 434 项、Vitest 135 项、Go 全量及 vet、Node 发行工具 19 项、Python 19 项和发行源码夹具通过。Go 源码及成品和 npm 依赖扫描未报告已知漏洞。
- Apple Silicon 从本批原始 ZIP 验收启动、回滚、.67.2 资料续看、片尾重播和截图。GitHub 公开稳定与预发布频道实读均正常显示暂无版本，应用正常退出且隔离 SQLite 完整性通过。
- 候选仍为本地测试包。该批托管验收待测试分支授权。正式签名、公证、签名版在线升级和授权上游联调尚待实际验收。
