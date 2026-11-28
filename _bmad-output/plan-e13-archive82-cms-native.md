---
title: 'E13 .82 苹果 CMS 原生验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '4e94e0f174fa9cd464e53d7509facea9f00d9f77'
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

补齐 .82 苹果 CMS 的原生桌面证据。使用同一发行提交和相同的 69 个前端文件，验证年份筛选、年份内搜索联想与详情进入同年目录。另以原始 ZIP 核对不可用片源的错误和重试。实际授权公网片源仍需独立验收。

</frozen-after-approval>

## Implementation Notes

正向验证使用临时 Apple Silicon Wails 构建，仅替换苹果 CMS 的测试传输，使指定测试域名连到本机 HTTPS。逆向验证从原始 ZIP 解包，沿用成品的 DNS、地址检查及 Wails 桥。

## Plan Change Log

## Review Triage Log

- 已补验使用方向键选中联想项再提交，记录标题、年份和完结条件。原包三处错误状态均使用实际「立即播放」和详情按钮名称作排除断言。

## Verification

- 从 .82 原始 ZIP 及重建切片检查 69 个内嵌文件。测试前后复核原始归档的校验清单。
- 实际操作原生窗口并核对 HTTPS 请求。包含年份、完结、关键词组合，联想提交、错误年份与清除，以及详情进入同年目录。
- 实际操作原始成品验证片源不可用提示，不显示演示或伪造的片源结果，验证退出与 SQLite 完整性。

## Build Result

- 测试夹具使用与成品相同的编译标签及链接参数。首次链接缺少 UniformTypeIdentifiers 框架，补齐成品参数并重建后通过内嵌文件验证。
- 正向三组原生用例通过。联想首轮曾只输入一个中文字符，夹具改用 ASCII 并等待输入确认后重跑通过。
- 原包首轮在搜索框出现前操作，改为等待辅助功能树就绪并核对每次操作前后的解析记录。原包重试与六项 SHA-256 复验通过。
