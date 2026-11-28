---
title: 'E13 .82 累计测试包与本机验收'
type: chore
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '19ad5aad6a7779f82d412396822997619f8fa24b'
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

集中验收苹果 CMS 的年份筛选、筛选内搜索联想和详情页同年浏览。使用同一提交和生产前端运行双浏览器回归、两平台构建、SHA-256 校验和本机原生验证。

</frozen-after-approval>

## Implementation Notes

打包、Chromium 和 WebKit 分别使用独立工作树。Windows 本机交叉构建，macOS 使用独立 QA 标识及临时签名。

## Plan Change Log

## Review Triage Log

- 快速复核确认三次 E12 原生 HTTPS 夹具的前端摘要与 .82 不同。已注明 .82 浏览器使用模拟绑定，原始 ZIP 的本机验收范围为启动、回滚和续看，.82 的授权公网 CMS 端到端联调仍待完成。

## Verification

- 核对冻结源提交、依赖锁、前端摘要和双浏览器用例集合。
- 构建 Windows x64 安装版、便携版和 macOS Universal ZIP，核对安装负载、架构、内嵌资源和两平台校验清单。
- Apple Silicon 从归档启动，检查 SQLite 活动 WAL 回滚和旧资料续看。核对正式签名验收入口拒绝测试签名。
- 在 STATUS.md 记录本轮结果与正式发布仍需完成的验收。

## Build Result

- 两平台三种架构从同一源码和生产前端构建，各自核对 69 项内嵌前端文件。两平台校验清单共 13 项，分别通过两种工具。
- Chromium 和 WebKit 分别一次通过相同的 451 项。Apple Silicon 通过成品启动、活动 WAL 回滚、旧资料续看和临时签名边界检查。
- Go 全量、vet、竞态、模块验证及发行脚本测试通过。三架构二进制、Go 源码和 npm 依赖审计未报告已知漏洞。
- Windows 和 Intel Mac 原生运行、GitHub 打包、正式签名公证和授权公网源待验收。
