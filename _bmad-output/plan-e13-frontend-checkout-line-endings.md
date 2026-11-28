---
title: 'E13 统一前端生产构建输入的检出行尾'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '3ccbaeb8071e2a82bdbf4900a61e6794977d5cd5'
route: oneshot
route_source: pinned
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

同一候选在 GitHub 的 Windows 和 macOS 上曾生成不同前端文件摘要。统一 Git 检出的相关文本行尾，使同一锁文件构建不受 CRLF 设置影响，并保留演示媒体原字节。

</frozen-after-approval>

## Implementation Notes

前端构建输入包括直接复制的 public 资源、原样载入的隐私说明和仓库中的演示目录 JSON。由 Git 路径属性统一这些文本文件的行尾，继续让 Git 自动识别前端二进制资源。保留 Windows 安装脚本和其他项目目录当前的检出规则。

## Plan Change Log

## Review Triage Log

- 无需要处理的发现。快审核对了外部构建输入、媒体类型、脚本范围和现有验证记录。

## Verification

- 从基线的相同 Git 索引模拟两种检出，构建并复现前端目录摘要不同。
- 在新目录应用属性后重复两种检出和生产构建，逐文件核对，并与原 LF 构建一致。
- 核对受版本控制的前端媒体与原始 Git 文件一致。校验签名相关脚本路径的属性保持默认。

## Results

- 两个基线检出分别生成 `d1e050608e50db289ff7fc9236853353417eedf429879a6d1bd01aba4dc8bccc` 与 `fb734350dc8055c2ee692adf149b4157889b4c20f4a4cc59594f1f8fed8ad750`。应用属性后，两种检出的摘要均为后者，69 个生产文件逐一与原 LF 构建匹配。
- 13 个媒体文件在所有变体中匹配索引原始字节。签名与安装器路径的行尾属性仍为默认。Node 发行工具 18 项通过。
