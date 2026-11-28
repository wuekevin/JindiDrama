---
title: 'E13 macOS 正式签名身份预检'
type: bug
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '682aca8cd2e11e6ad30aea9ec85073e3e780a132'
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

在 macOS 正式工作流构建前，用临时钥匙串辨别证书打不开、身份或私钥不可用、Developer ID 或 Apple Team ID 不匹配。复用生产签名和团队验证条件，清理证书、探针与钥匙串。正式签名、公证和最终验签仍按原流程执行。

</frozen-after-approval>

## Implementation Notes

使用本机代码签名工具在隔离目录签署一次性探针，省略时间戳。仅打印安全的阶段与退出码。使用同一规则核查预检探针与公证前的 App 签名。

## Plan Change Log

## Review Triage Log

- medium，已修复。用 exec 接续预检脚本，使 GitHub 发往步骤入口的取消信号直接进入脚本清理。用同样的入口方式复验。
- medium，已修复。删除临时钥匙串登记后，核对目录归属并清除整个临时目录，涵盖系统写入时动态生成的文件。模拟导入中取消的夹具由失败变为通过。
- low，已注明证据范围。macOS 系统工具实测失败输入，正确 Developer ID 路径使用命令夹具，正式证书与公证仍待实测。

## Verification

- 复现格式正确的无效 P12 能通过旧预检。实际 macOS 用合成材料复验导入失败、错误密码和身份不可用。
- 通过命令夹具验证正确 Developer ID 路径、签名条件、失败与取消清理。复验 Node 发行业务及工作流静态规则。

## Build Result

正式预检步骤用合成输入实测损坏 P12、错误密码、无私钥、无效身份和团队格式。日志未出现凭据，临时目录为空，系统钥匙串列表前后一致。29 项 Python、26 项 Node、actionlint 与发行历史测试通过。证据保存在主工作区 `build/bin/qa-macos-signing-preflight/`。
