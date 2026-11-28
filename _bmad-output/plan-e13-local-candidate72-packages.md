---
title: 'E13 .72 累计双平台本地候选'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '926d3ce57383c21437d188cd47acf3c1dda952cb'
route: oneshot
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent">

## Intent

集中生成含 Windows 数据库修复、Mac 初始工作区、苹果 CMS 异常页及演示播放器重试修复的 Windows x64 和 macOS Universal 测试包。归档后复算清单，检查安装器载荷与 Mac 双切片。以实际 Mac ZIP 验证原生窗口、活动 WAL 回滚和既有用户资料兼容。记录托管及正式发布验收范围。

</frozen-after-approval>

## Implementation Notes

使用同提交的独立 Git 检出、项目锁文件、Wails 和 NSIS。对照两套 431 项浏览器回归所用生产前端摘要。正式签名和外部业务仍按项目已有验收条件处理。

## Plan Change Log

## Review Triage Log

- medium，原检查分别查找路径字符串和文件字节，未证明同一个表记录的映射。改从 PE 和两个 Mach-O 切片读取 Go embed 文件表的映射、长度及字节，确认各有 69 文件和 5 目录且无额外记录。将源码夹具的 index.html 改动后，核对器拒绝。

## Verification

- 从最终目录独立核对 Windows 7 项和 macOS 6 项 SHA-256。探测 NSIS 载荷、Mac 两个 CPU 架构、最低系统和独立临时签名。
- 核对三种架构嵌入的生产前端路径与内容，匹配浏览器回归的文件摘要。
- Apple Silicon 从实际 ZIP 验证启动、正常退出和活动 WAL 回滚。用先前 QA 数据库副本验证旧资料续看及完整性。
- 运行发布脚本、本机 Go 回归、生产依赖和三种二进制扫描。记下实际未验收的旧系统与平台条件。

## Results

- 两平台共 13 项 SHA-256 两轮通过。Windows 安装器和卸载器归档通过，安装主程序及 WebView2 分别与便携版和 Wails 引导程序相同。Mac 两切片最低系统为 13.0。
- 三架构精确匹配 69 个生产前端文件，构建摘要与 Chromium 和 WebKit 各 431 项所用前端一致。Vitest 129、Go 全量及 vet、Node 19 项、Python 19 项和生产依赖检查通过。
- Apple Silicon 原生从实际 ZIP 启动和退出，活动 WAL 回滚通过。沿用 .67.2 的 SQLite 副本恢复第 80 集书签，完整性检查通过，原资料 SHA-256 未变。实测默认窗口适配可用区，原生 resize 验证最小 1180×720。
- 首次磁盘不足后保留 Windows 产物，仅补建 macOS。最新托管 .67.2 和当前待签名、原生及实际片源联调范围已写入状态。
