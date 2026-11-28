---
title: 'E13 将正式交付清单绑定原生验收文件'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '1994f4c25c9823b2b22ed246953fec0ff4a18574'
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

Windows 安装器、便携程序和 macOS Universal ZIP 的正式交付清单必须对应原生验收所用的文件字节。缺少验收摘要、原生验收失败或文件在生成清单前发生变化时，发行工作流停止交付。普通 smoke 保持现有流程。

</frozen-after-approval>

## Implementation Notes

在既有原生验收步骤读出初始摘要，只在步骤成功时交给后续清单生成。复用现有文件哈希和清单生成，比较同一轮写入清单的实际摘要。下载验收继续独立比对清单。

## Plan Change Log

## Review Triage Log

- 中，已修复。原生步骤原先在读取摘要后重新按可变路径访问文件。Windows 验收期间保持只读共享句柄。macOS 对私有只读副本验收，回读同一副本后才传递摘要。
- 低，已修复。生成正式清单的正向夹具使用下载复验入口检查完整清单，再验证替换文件或缺失摘要时拒绝写入。

## Verification

- 离线用例验证双平台正式清单、缺失或无效的摘要、替换过的文件及预期文件集合。
- 复跑 Node 发行测试，静态验证工作流，使用真实本地 .74 文件验证生成与复验，不修改已交付归档。


## Results

- Node 22、26 各 20 项通过。原始 .74 文件副本生成相同清单并复验 13 项。工作流静态检查通过。
- 提取实际 macOS 工作流 Bash 验证只读快照、正常摘要、失败清理和普通 smoke 行为。Windows 共享句柄的行为留待托管签名原生验收。
