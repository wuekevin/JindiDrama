---
title: 'E13 检查更新遵守 GitHub 限流等待时间'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'e1ffd13e0a28ba2c696f74fabd6cdfde603a0ac3'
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

更新检查遇到 GitHub 限流且响应明确给出未来重试时间时，客户端在限流期内应复用限流提示并跳过网络请求。切换稳定或预发布频道仍遵守该等待时间。到期后用户可手动复查，成功时间和候选仍按现有状态管理规则更新。

</frozen-after-approval>

## Implementation Notes

Go 使用检查更新的限流错误传递结构化截止时间，Wails 继续使用固定的用户提示。当前 App 进程内共用截止时间。按 GitHub 公布的 `Retry-After` 和额度清零时的 `X-RateLimit-Reset` 解析，忽略过期或无效值。使用本地受控响应复现限流后提前复查仍发请求。

## Plan Change Log

## Review Triage Log

- `medium` · `patch` · 仅在 App 入口检查等待窗口时，已开始的预发布检查可在另一请求限流后继续发第二页。互相阻塞的 HTTP 夹具复现了一次第二页请求。改为在每个发布请求即将发送时核对共享截止时间。

## Verification

- Go 本地 HTTP 测试覆盖提前再次检查、切换频道和到期恢复。解析测试覆盖秒数、HTTP 日期、额度重置、无效值、过期及同时存在的响应头。
- Go 更新和 App 竞态测试、Go 全量、vet。桌面桥仍沿用此前已复验的限流提示。发布成品集中验收。

## Results

- 本地 HTTP 基线共发四次请求。修复后截止前两次，忽略的操作包括同频道复查与改到预发布。测试将时钟边界移到过期后，预发布恢复网络访问并授权新结果。
- 并发基线在窗口内继续请求了一次预发布第二页。逐请求检查后，第二页请求为零。两种响应到达顺序均保留较晚截止时间。
- Go App 和更新模块竞态、Go 全量与 vet 通过，复核未发现剩余问题。

## Apple Silicon 原生复验（2026-11-28）

- 从 `38afc8b76a0f5037fe3b7b95d19a5dbc9c4c1a10` 和上轮已验收的同一前端摘要构建隔离的临时签名 Wails 应用。测试传输仅对固定 GitHub 路径提供受控响应，真实 Go、Wails 绑定和 WKWebView 执行检查与显示。
- 稳定版 429 声明等待 8 秒。实际设置页提前复查和切换到预发布后通过通知复查，均得到限流提示且传输层无新增请求。预发布到期后成功请求两页，第二页受控 403 声明等待 4 秒。再次提前复查无新增请求。
- 第二个窗口结束后，通知面板手动复查两页并恢复候选。验收中三次提前检查对应零次网络请求。应用正常退出，SQLite 完整性为 `ok`，预发布选择已保存。
