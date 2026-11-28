---
title: 'E13 正式打包版本写入顺序'
type: bug
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'c86f3ffaec0775fb4e35e3a50ba64fd873638524'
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

让正式打包在签名凭据齐备后能通过源码清洁检查并进入原生构建。继续尽早拒绝无效版本，前端及 Go 验收后再向 Wails 写入数字版本，供 Windows 和 macOS 成品元数据校验使用。

</frozen-after-approval>

## Code Map

- `.github/workflows/package.yml` 用 YAML 锚复用正式和 smoke 步骤。正式前端验收要求 Git 工作区干净。
- `cmd/validate-package-version` 支持只验证版本，也支持用 `-wails-config` 写入数字版本并输出版本核心。
- `scripts/assemble-release.test.mjs` 已在双平台 CI 检查发行交付规则。

## Implementation Notes

保留完整的工作区洁净检查。版本写入放在测试及依赖安装以后，Windows 与 macOS 共享写入步骤和现有元数据复验。

## Plan Change Log

## Review Triage Log

快速审查核对工作区检查、两种模式、两个平台的版本消费点，未发现待修复问题。

## Verification

- 执行实际工作流版本验证和工作区检查片段。旧版在隔离 Git 仓库复现误报。新版验证正式模式下测试阶段源码干净且保留真实变更拦截，随后写出正确版本。
- 复验 smoke 锚点、无效版本拒绝、Go 版本工具、发行脚本测试及静态工作流检查。

## Build Result

隔离 Git 仓库用工作流原命令复现默认版本导致的误拦截。新版在正式和 smoke 模式均拒绝无效版本且正确写入已验证的数字版本。正式模式仍拒绝意外文件改动。Node 发行测试 26 项、Go 版本工具、actionlint、发行历史专项通过。一次重验受磁盘空间不足中断，保留错误日志和原始归档，释放可重建的临时副本后重新运行。记录保存在主工作区 `build/bin/qa-release-version-stamp-order/`。
