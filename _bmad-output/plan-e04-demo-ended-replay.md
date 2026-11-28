---
title: 'E04 演示视频片尾后恢复重播'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '403f2d3eeaa938555a29fcefafbeb7556b2384a7'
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

已自然播完的演示视频在收到迟到媒体错误时仍保留完成状态及重播入口。用户主动重播时，失效媒体从零重新加载并可实际播放。健康视频继续原位重播，重播后的首次加载故障仍有自动重试预算。

</frozen-after-approval>

## Implementation Notes

保留现有完成书签写入、自然下一集、单集循环和媒体错误退避机制。将片尾失效与正在观看时的失败区分。用真实演示媒体达到片尾，再注入受控错误复现。

## Plan Change Log

## Review Triage Log

- `medium` · `patch` · 片尾拖动触发重载时会清除手动拖动标记。Vitest 先复现立即暂停并关闭仍只留下 100% 完成记录，再确认修复后写入 6 秒和 25%。
- `low` · `patch` · 浏览器探针原本只检查立即状态。延时覆盖首轮退避，再检查片尾显示及重载次数。

## Verification

- Chromium 与 WebKit 用真实媒体和片尾错误探针验证不自动重载、结束状态保留、明确重播从零重新加载且时间推进。
- 单测核对重播前完成书签、健康媒体重播不重新加载和随后报错使用新预算。
- 前端类型、生产构建、Vitest、播放器专项以及 Go 验收。记录原生与打包范围。

## Results

- Chromium 和 WebKit 播放专项各通过 55 项。旧版在首轮退避后重载，修复版的片尾继续可见。主动重播仅触发一次加载，视频从零开始推进。
- Vitest 132 项、前端类型检查和生产构建、`go test ./...` 及 `go vet ./...` 通过。生产构建摘要与两种浏览器复验使用的文件一致。
- Go 桌面生产源码扫描与前端依赖审计未报告已知漏洞。此修复的桌面成品验收留待集中批次。
