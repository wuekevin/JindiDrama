---
title: 'E13 Windows 正式打包 PFX 私钥预检'
type: bug
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '63dd172dad5c2d1e4285fccb1e19c97deb2f6f20'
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

在 Windows 正式打包前发现无法打开的 PFX、错误密码和带关联私钥的证书数量不符。保留签名阶段已有的证书、签名与时间戳检查。预检不向文件或证书库写入私钥，日志仅含通用错误和配置名。

</frozen-after-approval>

## Implementation Notes

在现有 Base64 和必填项检查后，用 .NET 临时密钥存储标志读取同一份证书包。就地擦除解码字节，释放证书对象。Windows CI 签名测试增加实际生成的合成证书用例。

## Plan Change Log

## Review Triage Log

- low，已澄清。预检核对临时加载后具有关联私钥的证书，与现有签名阶段的身份要求对应。原始包中未关联的密钥条目未纳入计数。
- low，已补验。Windows 夹具新增双关联私钥证书拒绝、一张带私钥证书加公开证书链通过。用 macOS 临时钥匙串验证相同合成样本的读取分支。
- low，已修复夹具输出捕获。任何 PowerShell 输出流的信息均归入检查，异常消息要求准确匹配。
- low，已增加工作流顺序、Windows 正式条件及 Node 失败出口断言。提取实际 PowerShell 步骤验证三种失败输入。

## Verification

- 复现旧预检接受 Base64 合法但不能作为 PFX 打开的数据。核对 PowerShell 行为、Windows CI 夹具、正式工作流顺序与 smoke 条件。
- 核对无有效 PFX 或密码时保留安全失败，诊断不输出证书内容或密码。运行既有发布工具测试和 actionlint。

## Build Result

在 macOS PowerShell 用实际工作流片段和损坏、错误 Base64、缺失证书三种合成输入复验安全失败。PowerShell 沿用原签名工具模拟测试，并用 macOS 临时钥匙串复验五种实际合成 PFX。Node 发行测试 26 项、actionlint 和发行历史夹具通过。Windows 原生临时密钥加载与签名证书仍待验收。证据保存在主工作区 `build/bin/qa-windows-pfx-preflight/`。
