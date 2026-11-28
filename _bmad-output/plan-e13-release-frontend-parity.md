---
title: 'E13 正式交付校验两平台前端构建一致'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '140377cddaa21cd66157a42bf4a60a437dd77468'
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

正式打包各平台独立通过浏览器回归，交付时必须核对 Windows 与 macOS 的已测前端目录一致。缺失、格式错误或不同的摘要要中止正式交付，且保留摘要来源供发布前检查。

</frozen-after-approval>

## Implementation Notes

复用现有从前端文件路径及内容计算的 SHA-256。原生构建后对照已通过回归的摘要，再由正式候选说明携带。校验原始平台清单后、创建统一输出目录前比较摘要。正式交付沿用原文件集合与 GitHub 版本来源验证。

## Plan Change Log

## Review Triage Log

- medium，修正等价 Markdown 列表语法可重复声明摘要的问题。规定格式仍只允许第 5 行，额外空白或不同列表标记的第二条声明也使校验失败。追加不同摘要与额外空格的夹具，19 项复跑通过。

## Verification

- 两个有效原始清单含不同前端摘要时，基线复现错误允许组装。
- 正式说明缺失、错误或不一致的前端摘要时拒绝交付，匹配时产出一份完整清单并保留摘要。
- 原生构建后工作流校验允许一致目录，拒绝目录变化与无验收摘要。
- Node 发行脚本全量、工作流语法及正式候选证据检查。smoke 和已有 smoke 清单继续通过。

## Results

- 两份有效平台清单含不同摘要时，原版错误地完成组装，修复版拒绝。修复版同时拒绝缺失、非摘要文本和重复字段。
- 直接运行 YAML 中提取的正式步骤。当前前端和受控未变目录通过，缺失验收值与构建后内容改变均停止。
- .67.2 的真实测试二进制作为说明与交付脚本夹具，使用合成构建来源。两平台说明与交付说明摘要相同，完整交付清单 10 项。原始 .67.2 双平台 smoke 归档复验通过。
- Node 19 项及 actionlint 通过。真实正式 workflow、签名与托管端前端目录一致性仍待相应环境验证。
