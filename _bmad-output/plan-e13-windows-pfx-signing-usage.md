---
title: 'E13 Windows 签名证书用途预检'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'dc75a849e2f78fe8eac7b1b559cbb492c4c36292'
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

Windows 正式打包在构建前识别 PFX 中明显无法用于应用签名的证书。拒绝有效期以外、明确禁止数字签名、用途限制不含代码签名以及证书颁发机构的私钥证书。已有 PFX 清理、证书链兼容性和最终 SignTool 验签步骤继续生效。

</frozen-after-approval>

## Implementation Notes

扩展现有 PFX 构建前检查，只检查唯一带密钥的证书。使用合成证书覆盖边界，保留未设用途扩展的证书和公共证书链兼容性。

## Plan Change Log

## Review Triage Log

- 中，已修复。评审发现旧版 2.5.29.10 基础约束可跳过 CA 检查。增加该扩展的 SubjectType 读取，用合成证书验证旧版 CA 拒绝、旧版终端证书通过。
- 低，已修复。写入原版过期证书复现、本机回归和 Windows 临时密钥模式待验收的记录。

## Verification

- 证明原版预检会接受一把过期或用途受限的私钥。
- 覆盖有效签名证书、刚过期、尚未生效、仅 TLS、禁用数字签名和 CA 证书，并复验缺少密钥、错密码、多个密钥和公共证书链。
- 运行现有 PowerShell 模拟签名测试、Node 发行测试、工作流和发行历史检查。记录本机与 Windows 原生验收范围。

## Build Result

旧预检在过期证书测试中以成功返回。修复后的全部合成 PFX 证书用例通过，macOS 夹具仅替换 Windows 临时密钥标志为系统默认密钥模式。两次系统钥匙串列表一致。现有 PowerShell 模拟签名、26 项 Node 发行测试、actionlint 及独立发行历史检查通过。真实 Windows 流程仍待验收。证据位于主工作区 `build/bin/qa-windows-pfx-signing-usage/`。
