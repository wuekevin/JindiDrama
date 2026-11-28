---
title: 'E13 在构建前检查正式签名凭据格式'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '4f97a32aba35d0835b553d6cd0175cfda0a5d057'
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

正式打包在构建前拒绝缺少凭据、证书文本 Base64 格式无效或 Apple Team ID 格式错误的任务。日志仅包含出错变量名和错误类型。保留平台签名、公证和真正证书校验，普通 smoke 无需凭据。

</frozen-after-approval>

## Implementation Notes

两个正式打包平台共用 Node 的格式检查，通过既有工作流步骤运行。证书、密码和账户仍只由平台签名工具进行实际验证。

## Plan Change Log

## Review Triage Log

- 已修复。macOS 系统解码器会拒绝非零填充位。预检增加重新编码比对，保留系统支持的空白。在本机解码器和预检中验证正反例结果一致，独立复核无待修问题。

## Verification

- 用受控环境复现旧工作流把格式错误当作成功。
- Node 22 和 Node 26 覆盖合法格式、分行形式、缺失与格式错误，并核对不打印凭据值。
- Actionlint 与工作流步骤顺序和条件；复验 .75 两平台 SHA-256。

## Build Result

- 用原工作流的两个步骤复现格式错误仍通过。修复后执行实际步骤，均在构建前拒绝该输入，且不打印任何凭据值。
- 合成 PKCS#12 文件的 Base64 在两个入口通过。Node 22 和 Node 26 各通过 25 项发行测试，Actionlint、步骤条件与顺序检查通过。
- .75 的 Windows 与 macOS 清单共 13 项 SHA-256 复验通过。真实证书、签名及公证待正式授权环境验收。
