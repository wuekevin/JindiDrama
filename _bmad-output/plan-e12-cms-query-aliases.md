---
title: 'E12 苹果 CMS 保留参数别名'
type: fix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '0fc41530d69bee546ef100f539367c75b35a7465'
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

由应用生成苹果 CMS 的动作、输出格式、关键词、分类、剧目 ID 和页码。启动片源地址中的 PHP 同名写法也不能覆盖这六个参数。保留其他运营参数，并让相同配置继续识别原有的收藏和观看记录 ID。

</frozen-after-approval>

## Implementation Notes

保留旧的片源指纹算法。发请求前移除归入保留参数的别名。继续校验片源响应和查询结果。

## Plan Change Log

## Review Triage Log

- 中，已修复。PHP 可能在检查右括号前处理或删除同名保留键。请求净化覆盖缺少右括号的同名前缀，同时保留无关的不完整键。Go 与原生夹具均覆盖该例。

## Verification

- 用受控 HTTP 响应核对首页、搜索、分类清单、分类分页和详情的精确查询。
- 覆盖 PHP 数组、前导空格和 NUL 键。保留普通参数、范围和同名非保留查询。核对旧片源收藏 ID 可读取。
- 在原生 Wails 的隔离 HTTPS 测试中进行搜索、按分类浏览和详情查询。

## Build Result

- 旧 Provider 在五种操作中均向上游发送保留键的 PHP 同名参数。修复后只发送各操作生成的键，旧剧目 ID 与原配置按相同指纹解析。
- Go 全量、vet、竞态和 Windows 交叉编译通过。原生 Apple Silicon Wails 使用与 .82 一致的 69 个前端文件，在本机 HTTPS 完成搜索、选择分类和详情查询。首轮键盘只打开分类菜单，改用 AX 菜单项操作并核对选中状态、实际请求后通过。SQLite 完整性为 ok。
