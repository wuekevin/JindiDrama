---
title: 'E13 .75 累计双平台本地测试候选'
type: chore
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'bcc3c8860aaeb721ffd0ecf74adad8757fb0006e'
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

从同一独立候选提交构建 Windows x64 安装器、Windows x64 便携程序与 macOS Universal 测试 ZIP。校验双平台清单，验证安装包、前端字节、Apple Silicon 原生启动和数据库回滚。跑与候选实质变化对应的目录、播放、设置和 Go 回归，并记录实际范围。

</frozen-after-approval>

## Implementation Notes

重复使用已验证 .74 打包工具及命令，版本升到 `v0.1.0-smoke.20261128.75`。复用当前独立发行工作树作为唯一源码。前端构建摘要比对 E12 苹果 CMS 详情修复的生产资源。

## Plan Change Log

## Review Triage Log

- 已修复。澄清 NSIS 安装包外层封装与内含的 x64 主程序，并区分 macOS Universal 双切片与已完成的 Apple Silicon 原生运行。

## Verification

- Windows x64 NSIS 安装器、便携版、macOS Universal ZIP 构建与校验清单复算。
- 核对 Windows 安装器文件、macOS 两切片及最低系统版本，逐字节比对三个架构的内嵌前端。
- Apple Silicon 从测试 ZIP 解包启动、正常退出并回滚数据库。
- Go 全量与 vet，生产类型检查、单测、Chromium 与 WebKit 的片源、播放和设置回归，以及发行脚本和依赖检查。

## Build Result

- Windows 安装器内含 x64 主程序，与 x64 便携版及 macOS Universal ZIP 同源。最终两平台 13 项 SHA-256 经两种工具复算，三个架构的 69 个内嵌前端文件匹配生产构建。
- Chromium、WebKit 设置、片源及播放专项各通过 140 项。Vitest 135 项、Go 全量与 vet、Node 20 项、Python 25 项及发行源码检查通过。依赖和二进制检测未报告已知漏洞。
- Apple Silicon 从原始 ZIP 正常启动和退出，验证活动 WAL 回滚、旧资料续看和实际 GitHub 更新检查。macOS 首次构建遇到磁盘不足，固定源码和前端摘要后续跑通过。
- Windows 和 Intel Mac 实机、托管验证、正式签名公证、签名版联网升级以及授权片源仍待实测。

## Subsequent Verification

- 使用成品的同一生产前端，Chromium 和 WebKit 分别补跑 294 项。将两次运行按测试文件、位置和用例标题与完整清单逐项比对，每个浏览器均覆盖 17 个文件的 434 项，未重试。
- 每个浏览器的 10 张默认截图与 20 张最小窗口截图通过尺寸和 SHA-256 回读，配套交互覆盖 100% 与 220% 缩放下的键盘和鼠标。原测试包的 13 项 SHA-256 保持一致。
- GitHub 只读预检确认 CI 和打包工作流启用，`.75` 构建提交无托管运行，测试分支尚未建立。Windows 与 Intel Mac 实机、正式签名和公证、签名版升级及授权片源验收待完成。
- 从最终 .75 成品再次解包核对演示媒体和第三方声明。12 个内置演示媒体与源文件一致，视频亮度逐帧和采样正弦音符合素材来源记录，三个架构的 Go 模块、前端许可与随包隐私说明均匹配。Windows 安装器的 NSIS 插件和 WebView2 引导程序与对应依赖字节一致。两平台 13 项 SHA-256 复算通过。
- Apple Silicon 以 .67.2 隔离桌面完成真实保存对话框的下载升级演练。取消没有请求，错误摘要不写出文件，正确摘要保存原始 .75 ZIP。用解包后的 .75 启动同一隔离资料目录，浏览收藏与历史并核对全部夹具记录和原资料字节，SQLite 完整性通过。真实签名版的公开升级仍待验收。
- Apple Silicon 增补苹果 CMS 直连生命周期验收。使用同源嵌入前端及仅替换连接目标和证书信任的本地 TLS 夹具，三次通过正常启动和退出，验证连接、保存、重启切换、搜索、详情、MP4 Range 206、清除后的演示目录及保留的观看历史。SQLite 完整性及成品 13 项摘要通过。公网授权端点待联调。
- Apple Silicon 用原始 .75 应用及 SQLite v2 历史桌面构建完成真实回滚和恢复。旧版读取两条收藏及原顺序、第 80 集和 50% 进度及浅色主题，旧版改动分别写入其副本。恢复原 v10 资料后，.75 界面显示原收藏、进度和主题，数据库精确进度、搜索、评论、弹幕及设置完整。原包的 13 项 SHA-256 通过。
- 原始 .75 在 Apple Silicon 实测本地片库目录选择、无效替换、重启启用、原生播放与按许可导出。同一集保存 4096 ms，重启从历史恢复到 4 秒。移除配置后收藏和进度仍在，源媒体和导出均通过 SHA-256 验证。两平台 13 项摘要及 SQLite 完整性通过。
- 原始 .75 在 Apple Silicon 通过设置页备份仍在活动 WAL 中的记录，文件权限为 0600。使用系统文件选择器验证取消、损坏备份、有效合并和重复导入。重启显示补回的收藏及断点，目标原进度和其他数据保留。原备份、SQLite 完整性及双平台 13 项摘要通过。
- 原始 .75 在 Apple Silicon 用 LaunchServices 实测无链接续看对照、冷启动打开分享分集并暂停、播放中重复打开同一链接暂停、无效链接不改变进度，以及从最小化状态唤回同一进程。SQLite 书签与成品 13 项摘要通过。
- 原始 .75 在 Apple Silicon 的隔离资料中分别于桌面就绪前后强制终止并重启。每种异常仅记录一次，已提交的第 80 集 15917 ms 断点可续看，正常退出后标记清理。SQLite 完整性、诊断竞态测试及双平台 13 项摘要通过。
