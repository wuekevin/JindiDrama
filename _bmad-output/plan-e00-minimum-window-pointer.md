---
title: 'E00 最小桌面窗口的鼠标操作'
type: quality
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: 'd695390c0e1abb6b72aefd1a46edb4fc2f55a8d6'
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

1180×720 最小工作区的十个界面，在 100% 和 220% 缩放下均能使用鼠标操作主要控件，并保留键盘焦点路径。点击到达控件后应产生与键盘一致的页面或状态变化。遇到实际布局或交互缺陷时修复，并保留对应浏览器的回归。

</frozen-after-approval>

## Implementation Notes

复用 `frontend/tests/e2e/16-minimum-window.spec.ts` 的十个场景和两档缩放。以实际点击及用户可见结果作为证据，区分控件遮挡、自动滚动和应用状态问题。

## Plan Change Log

- 首轮先验证鼠标操作。键盘结果与鼠标路径共用同一哈希页面时，Chromium 保留了播放、评论和收藏状态。改用独立页面验证两种输入。

## Review Triage Log

- 中，已修复。实际滚轮和鼠标坐标取代了测试工具的自动滚动。禁用内部滚轮后，220% 的评论输入可达性用例按预期失败。
- 中，已修复。两档缩放均执行键盘激活并验证结果，再以鼠标从独立页面执行同一场景。
- 低，已修复。设置的验收条件改为播放分类选中和标题进入视口。
- 低，已修复。弹幕设置返回同时核对入口消失及播放页可见。

## Verification

- 同一生产构建运行 Chromium 和 WebKit 的最小窗口专项，禁用重试。
- 复核窗内坐标、键盘焦点循环、真实鼠标点击和后续页面或状态。将结果写入 `docs/STATUS.md`。


## Results

- Chromium、WebKit 最终各 42 项无重试通过。两档缩放下核对滚轮、鼠标点击、键盘焦点、键盘激活和对应操作结果。前端生产构建及类型检查通过。
- Apple Silicon Wails 隔离测试窗口 1180×720，实际设置最大缩放 150% 后验证鼠标设置和播放路径，并正常退出及通过 SQLite 完整性检查。
- Go 生产源码及 npm 生产依赖扫描未报告已知漏洞。重新查询 GitHub Release、签名环境、仓库级 Secrets 和本机有效代码签名身份，数量均为零。
