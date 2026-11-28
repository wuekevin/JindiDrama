---
title: 'E09 损坏的本地演示会话可重新登录'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'f0a1d6742ae5045168e57b987fec3ea75029dd74'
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

启动读取本地演示会话时，只有应用历来生成的有效会话能直接恢复。缺失、结构损坏或类型错误时显示未登录表单，并允许重新登录。保留已保存的收藏、历史和其他设置。

</frozen-after-approval>

## Implementation Notes

在 `frontend/src/stores/auth.ts` 校验缓存的状态和显示名，复用现有设置读取及保存入口。演示会话恢复逻辑保持只读，重新登录继续覆盖当前会话。修改范围适合 oneshot。

## Plan Change Log

## Review Triage Log

- low，已修复。评审确认旧版写入固定的两个字段，缓存待写标记经绑定层剥离。现校验字段数量，并在 Vitest 和原生应用中验证额外字段的异常记录可重新登录。
- low，登记后续修复。SQLite 误含 `__jindiPendingSetting: true` 时，既有桌面启动逻辑会把它解释为客户端未完成写入。专项修复需区分数据库读值和客户端重试。

## Verification

- 在原始 .76 用 SQLite 注入 `null`、字符串 `"false"` 复现，并用旧版有效结构验证仍可恢复。
- Vitest 覆盖无效 JSON、非对象、错误类型、非法名字及两种老会话。Chromium 和 WebKit 重跑登录交互。
- 隔离 Apple Silicon 构建确认异常记录显示登录表单、重新登录写入正常会话并保留独立 SQLite 数据。

## Build Result

- 原始 .76 复现两种异常。修复后的 Apple Silicon 原生运行确认 `null`、字符串状态、非法名称和额外字段四种记录可重新登录，旧版有效会话可恢复。测试期间保留其他本地数据。
- 前端构建成功，Vitest 147 项和两种浏览器各 17 项通过。原生测试应用内嵌的 69 个文件与前端构建逐一匹配。原始 .76 的 13 项 SHA-256 通过。
