---
title: 'E04 片尾换画质保留重播'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '11b6360086bbf8d12b94b20697e3746c4ac155a7'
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

真实演示视频自然播完后，换画质应保留片尾界面、最后一帧和 100% 完成记录。用户主动重播时从零加载最新选择的画质。主动拖动时以选定位置为起点。桌面截图仍使用当前展示的已加载画质。播放和暂停时按原规则立即换画质并保留位置。

</frozen-after-approval>

## Implementation Notes

播放 composable 在每次实际加载时记录当前画质，供浏览器源列表和桌面截图使用。片尾优先沿用既有失效媒体重播和拖动逻辑。桌面测试核对播放票据的获取时机和新画质选择，浏览器验证真实解码尺寸。

片尾遮罩会挡住鼠标点击画质按钮。让片尾遮罩位于现有播放控件下方，保留居中的重播和下一集。加载与错误遮罩沿用原层级。

## Plan Change Log

## Review Triage Log

- `medium` · `patch` · 片尾拖动加载期间再次选择画质时，原加载存档意图会丢失。单测复现退出时仍保留 100%，改为沿用显式拖动标记。
- `medium` · `patch` · 浏览器用例补齐换画质前后解码帧逐字节比较及实际完成记录读取。
- `low` · `patch` · 通过实际截图按钮调用桌面桥接夹具，检查发送的是当前展示的高清画质。
- `low` · `patch` · 比对播放页设计参考和实际片尾画质菜单截图，将视觉复验和命令结果写入状态。

## Verification

- `npm run typecheck`、`npm run build`、Vitest 全量、Chromium 与 WebKit 的真实演示播放专项。
- `go test ./...`、`go vet ./...`。

## Results

- Chromium 与 WebKit 播放专项各 56 项。末帧、完成记录与截图参数的最终用例每种引擎重复 2 次。WebKit 观察到结束事件和最后一次解码帧更新间有间隔，复验等最后一帧呈现后比较 Canvas 像素摘要。
- Vitest 135 项，前端类型检查、生产构建、Go 全量和 vet 通过。同一份生产前端用于两个浏览器。
- 1448×1086 播放页对照显示控制条、画质菜单与片尾重播入口同时可见。截图参数通过桌面桥接测试夹具验证，原生截图与桌面成品留待累计批次。

## Apple Silicon 原生复验（2026-11-28）

- 从 `e57bd8f954140f36437a6e5cf3d241b528e9b4de` 的已验证前端构建 Apple Silicon 隔离 Wails 测试应用。两次运行独立隔离 WebKit 数据和 SQLite。通过实际桌面按钮及系统保存面板写出 360×640 PNG，分别实测 Canvas 通路和受控 Canvas 安全错误后的 AVFoundation 取帧。
- 片尾选「流畅」后仍保留高清画面和 100% 记录。实际重播从零解码为 240×426。第二次自然结束后注入迟到的媒体错误，无后台重载。主动再次重播后加载次数增至三并从零推进。
- 两次正常退出，SQLite 完整性为 `ok`，最后的续看记录均更新为 2%。桌面测试应用含观测夹具并使用临时签名，成品跨平台验收单独记录。
