---
title: 'E13 .73 累计双平台本地候选'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'ae88a7250fb77f025ff241c26a78405eaf129a22'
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

集中生成含两项片尾修复的 Windows x64 和 macOS Universal 测试候选。两平台使用同一 Git 提交和已测生产前端。复算最终 SHA-256 清单，验证 Windows 安装器载荷和 Mac 两个架构。用实际 macOS ZIP 验证启动、退出、回滚和升级资料兼容，记录本地、GitHub 与正式发布各自的验收范围。

</frozen-after-approval>

## Implementation Notes

独立检出发行提交。使用锁定的 Wails、NSIS 和 npm 依赖。延续已验证的安装器载荷、Go embed 表和 SQLite 回滚核对脚本。无需注入探针即可检查打包应用的启动与资料续看。

Wails 在隔离目录生成四个 Windows 资源，打包后移入证据目录并复核源码检出为空。版本、架构和 Wails 版本由三份二进制的 Go 元数据核对，提交号由独立检出及构建前后日志确认。成品暂存在验收目录，完成验证后一次移入交付目录。

本机空间不足时先复算 .62 和 .72 最终归档，再清理可从源码或保留归档重建的中间副本。保留原归档、日志和测试截图。

从原始 Mac ZIP 的应用读取 .67.2 旧资料。另用 .72 测试资料副本设置一个 22.2 秒的书签，验证实际视频自然到片尾、换画质、系统保存面板截图与再次重播。独立验证前后两份旧资料及成品摘要。

## Plan Change Log

## Review Triage Log

- `medium` · `patch` · 片尾截图脚本原先仅断言 PNG 格式和尺寸。补充对照原始归档的实际 PNG 与原生验收已确认的高清末帧，两份图像逐字节相同。
- `low` · `patch` · 记录 Windows 安装器已解包，释放出的卸载器通过 NSIS 归档完整性检查。
- `medium` · `patch` · 先校验暂存成品、浏览器结果和其余证据，再移入交付目录。移动后独立复算，结果不一致时把当前交付目录退回暂存区。

## Verification

- 比较构建前后和源码回归使用的前端摘要。运行 Chromium、WebKit 全量、Vitest、类型检查、Go 测试和 vet，以及发行工具测试。
- Windows 安装器解包、卸载器的归档完整性、主程序及 WebView2 载荷核验。macOS 两种架构、系统最低版本、ZIP 结构及本机临时验签。
- 核对三种成品的内嵌前端路径、字节和安全扫描结果。最终目录的 Windows 7 项与 macOS 6 项 SHA-256 复算。
- 从实际 Apple Silicon ZIP 启动、退出并验证 SQLite、回滚与旧版本资料。检查当前候选的托管状态和正式发布依赖。

## Results

- Windows 安装器通过解包，释放的卸载器通过归档完整性检查，安装器载荷与便携程序匹配。Mac 两个 CPU 切片的最低系统版本均为 13.0。三架构精确内嵌同一前端的 69 个文件与 5 个目录。
- Apple Silicon 从原始 ZIP 启动、活动 WAL 回滚及 .67.2 数据续看均通过。另一份 .72 资料副本从近片尾继续，完成回放并从系统面板获得 360×640 截图。截图与此前原生验收确认的高清末帧逐字节一致。再次重播后写入 1522 毫秒进度，SQLite 完整性通过，旧资料与归档未改动。
- Chromium 和 WebKit 全量各 433 项，Vitest 135 项，Go 测试和 vet，Node 与 Python 发行测试各 19 项通过。Go 生产源码、三种成品和 npm 依赖扫描未报告已知漏洞。
- 最终 Windows 7 项和 Mac 6 项 SHA-256 由项目核对器和 `shasum` 双重复算。候选为本地测试包，Mac 临时签名，Windows 未正式签名。当前源码的 Windows 和 Intel Mac 原生、GitHub 托管及正式发布门槛分别记录。
