---
title: 'E13 macOS 归档先验证签名再检查启动资料'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '59fe241022cdd3f13424f904f114eebb14d9405b'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

正式验签可以先报告归档本身的签名问题，即使对应的 WebView 资料已经存在。验证通过后，只有启动资料满足现有隔离要求时才允许原生启动。保留归档结构、标识、版本、签名和启动的既有检查。

</frozen-after-approval>

## Implementation Notes

`scripts/smoke-macos-desktop.py` 中将只读签名检验移到 WebView 资料锁之前。调整一个入口的顺序，使用 oneshot。回归覆盖签名失败时不会接触启动资料，以及已有资料时即使签名通过仍不能启动。

## Plan Change Log

## Review Triage Log

- 快速评审未发现需修复的问题。STATUS 增补于评审期间，随本次提交一同记录。

## Verification

- 对一份本机已运行过的原始 .75 ZIP，正式模式给出系统签名拒绝，普通模式签名检查通过后仍拒绝复用资料。记录日志并复算原归档和两平台 SHA-256。
- Python macOS 签名和桌面验收套件通过。用另一份尚无资料的测试包验证正常启动、退出、SQLite 回滚。

## Build Result

- 旧版回归同时复现签名错误被遮蔽和签名检查被跳过。修复后原始 .75 ZIP 的正式模式报告系统 Developer ID 拒绝，普通模式维持启动资料隔离。
- Python 26 项及 Node 26 的发行工具 25 项通过。使用新标识和临时签名的同源归档完成 Apple Silicon 原生启动、正常退出和 SQLite 回滚。原 .75 双平台 13 项摘要通过，实际正式签名和公证仍待凭据。
