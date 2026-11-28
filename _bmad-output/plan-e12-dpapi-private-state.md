---
title: 'E12 Windows DPAPI 密文的私有权限与安全替换'
type: fix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'be87645aac68550531e56fbfd56e160c9de34c80'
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

Windows 新建凭据目录和新写入的 DPAPI 密文使用受保护的访问列表。现有目录和旧密文可继续读取。替换失败时保留旧值并清理暂存密文。

</frozen-after-approval>

## Implementation Notes

复用文件隐私包，先在打开的文件上验证受保护 DACL，再写入并同步密文，通过同一文件句柄发布或清理。旧目录不在读取时迁移。应用读写绑定、DPAPI 熵、文件名和密文格式沿用原值。

## Plan Change Log

## Review Triage Log

- 中，已处理。原清理方式可能等待其他已打开句柄。先用扩展 POSIX 删除语义摘除暂存名，旧实现保留传统方式回退。新增仍有读取句柄时的 Windows 回归，已交叉编译，待原生执行。
- Windows App 测试的首次交叉编译遇到磁盘空间不足，释放本机验收缓存并单独重跑通过。当前 Go CI 工作流已包含凭据与 App 原生测试入口。

## Verification

- Windows 回归夹具覆盖共享父目录、旧可读密文、只读目标替换失败后的值和暂存清理，以及成功重试的权限。
- Windows x64/arm64 交叉编译、Go 全量与 vet。Windows 原生结果由同一仓库现有 Windows Go CI 取得。

## Build Result

- Windows x64/arm64 凭据、x64 App 测试及桌面程序交叉编译通过。Apple Silicon 上 Go 全量与 vet 通过。新增用例纳入现有 Windows Go CI。
- Windows 原生 DPAPI、ACL 与故障恢复仍待验收。
