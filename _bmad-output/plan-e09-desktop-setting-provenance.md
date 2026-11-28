---
title: 'E09 区分数据库设置和客户端待保存标记'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'eb1cf5e142f13885ad13dd735b311262b44ee738'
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

应用从 SQLite 读取设置时，记录里的同名字段不应触发客户端重试，也不应改写已保存记录。真正的客户端待写入记录仍按原顺序恢复，旧版播放器待写标记仍有效。用户主动重新登录后可以正常替换异常会话。

</frozen-after-approval>

## Implementation Notes

启动先调用 `primeDesktopStorage` 将 SQLite 读值放进 WebView 缓存，随后调用 `readPendingSetting` 恢复待写设置。修复在记录进缓存的边界移除保留的待写标记，复用现有快照处理。覆盖应用、播放器、演示账号使用的共同路径。改动范围适合 oneshot。

快速评审后补上升级场景。只将与当前 SQLite 值完全一致的标记缓存认定为旧版读值副本。数据库读值的保留字段一律清理，重试检测仍要求布尔值 `true`。

## Plan Change Log

## Review Triage Log

- medium，已修复。旧版可留下与 SQLite 原值完全相同的标记缓存。初版回归在预置缓存时复现三次误写。修复后先核对 SQLite 原值，识别并清理这个已存在的副本。隔离原生 WebView 重现同样的升级状态。
- low，已修复。初版保留值为 `false` 或字符串的同名字段，可能干扰会话结构校验及应用设置确认。启动缓存入口现在去除任何类型的保留字段，两个测试夹具均通过。

## Verification

- 在 Vitest 对三类数据库设置注入布尔值和字符串标记，并预置旧版遗留的完全相同的缓存。连续两次启动均不调用保存，正常字段可读。
- 用现有桥接回归核验本机失败重试、旧播放器待写标记、关闭动作及保存与读取竞态。
- 生产前端重新构建，运行 Chromium 和 WebKit 的登录及设置场景。Apple Silicon 隔离 SQLite 在重新登录前逐字节核验原设置值，成功登录后验证正常写入及重启。

## Build Result

- Apple Silicon 原生启动验证数据库读值和旧 WebView 缓存副本均不改写 SQLite 原始值或时间戳。主动登录成功写入会话，重启恢复。实际应用的 69 个内嵌文件全部匹配前端构建。
- 生产前端构建成功。Vitest 151 项通过，Chromium 与 WebKit 各 64 项通过。Go 全量测试及 vet 通过，原始 .76 安装包中的 13 项 SHA-256 通过。最终 WebKit 日志见 `build/bin/qa-desktop-setting-provenance/webkit-final.log`。
