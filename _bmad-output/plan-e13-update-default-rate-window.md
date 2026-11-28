---
title: 'E13 检查更新的缺省限流等待'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '8106d783a484a4a98d92352228de35e79f71380b'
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

桌面检查更新收到 GitHub 限流响应且没有未来重试时间时，应在本进程内至少等待一分钟再发请求。已有明确等待时间仍优先使用；稳定和预发布共用等待，期限结束后可手动再试。用户看到现有限流提示，普通 HTTP 错误仍按原有方式处理。

</frozen-after-approval>

## Implementation Notes

让已识别的限流响应始终提供截止时间。复用现有 App 级最长等待时间追踪。

## Plan Change Log

## Review Triage Log

- 已修复。配额未耗尽时的服务端重置时间改为 90 秒，夹具仍只接受缺省 60 秒，确保测试能检测错误采用重置时间。Go 更新模块专项复验通过。

## Verification

- Go 更新模块测试覆盖截止时间优先级、未提供或无效的截止时间和普通拒绝。
- Go 应用回归用受控 HTTP 服务器覆盖两个频道共用缺省等待、旧候选失效及冷却结束恢复。
- Go 全量、vet 与应用和更新模块竞态。
- Chromium 和 WebKit 各执行 2 项既有设置回归。Apple Silicon 隔离桌面通过本机 HTTP 夹具验证实际冷却，运行期间只替换更新请求目标。

## Build Result

- 旧逻辑在无截止时间的限流后立即请求下一频道，并返回成功。新增受控 Go HTTP 夹具证实修复后等待保留、到期恢复和旧候选未重现。
- Go 全量、vet、App 与更新模块竞态通过。Chromium 与 WebKit 设置专项各通过 2 项。
- Apple Silicon 隔离桌面通过 429、切换频道与同进程 61.53 秒后恢复。内嵌前端 69 个文件与浏览器产物逐字节一致，正常退出后 SQLite 完整性为 `ok`。
