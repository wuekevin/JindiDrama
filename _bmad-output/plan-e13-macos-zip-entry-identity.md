---
title: 'E13 macOS 归档条目唯一性校验'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '77846733d6de88c88f6aaa1a53edd776c4640833'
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

macOS 冒烟在系统解包前确认每个 ZIP 条目对应唯一的文件或目录。拒绝重复名称、大小写或 Unicode 表示冲突、文件与目录冲突，以及无效的条目名称或类型。普通和正式模式共用同一检查。已有 Universal ZIP 可继续验收。

</frozen-after-approval>

## Implementation Notes

在原预检函数中检查 ZIP 条目的原始名称、类型和目录层级。保留 macOS 合法的元数据目录及按任意顺序出现的显式目录条目。

## Plan Change Log

## Review Triage Log

- 中，已修复。组合字符顺序在大小写折叠前先规范化，补充了对照失败和通过用例。本机 APFS 将对照名称识别为同一个文件。
- 中，已修复。验证中央目录后用 ZIP 库核对本地文件头名称，夹具覆盖两处名称不一致。
- 中，已修复。新增对 DOS 目录属性和名称终止斜杠不一致的检查。
- 中，已修复。实测 APFS 文件名边界为 255 个 UTF-16 代码单元。用逐层索引替换完整前缀副本，避免深层路径引起索引按层数平方增长。

## Verification

- 离线夹具覆盖重复、大小写和 Unicode 冲突及文件目录冲突，正常目录允许在子项之后出现。
- 验证已有原始 Universal ZIP 的清单及条目。用 Apple Silicon 验证系统实际解包和普通验签。


## Results

- Python 签名及桌面验收共 25 项通过。离线夹具覆盖重复与等价路径冲突、类型和长度矛盾、文件头名称不一致，以及允许合法父目录在子项后出现。
- .72、.73、.74 和 GitHub .67.2 的 macOS 原始 ZIP 通过预检、Apple Silicon 系统解包及普通验签。重新核对 .67.2 两平台原始 Actions ZIP 和内部 13 项 SHA-256。
- 当前批次 GitHub 原生测试和正式签名及公证仍待实际验收。
