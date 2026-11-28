---
title: 'E12 苹果 CMS 详情完结状态'
type: story
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '664b75c92627f0be1eaff9f28e3ca662726f81c4'
route: oneshot
route_source: pinned
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: [docs/PRD.md]
---

<frozen-after-approval reason="human-owned intent">

## Intent

在苹果 CMS 的短剧详情显示上游明确提供的连载或完结状态。字段缺失或无效时保留集数展示，不从集数、海报或可播范围推断剧目是否完结。剧目上架或分集播放权限沿用独立判断。

</frozen-after-approval>

## Code Map

- Go 的绑定 `CatalogDetail` 一次返回剧目、选集和详情元数据。苹果 CMS 使用 `ac=detail` 的 `vod_isend`。[苹果 CMS V10](https://github.com/magicblack/maccms10/blob/f29bb61e052af248241871a06f30d4d751708a00/application/api/controller/Provide.php#L59-L63)
- TypeScript 桥已有详情元数据透传，详情视图复用现有「更新状态」位置。

## Implementation Notes

仅识别接口定义的整数标志 0 和 1。接受去除两端空白后的对应字符串，其他 JSON 字面格式视为未知。元数据为空即不显示两类标签。保留旧版桌面桥、安全状态、集数和播放校验。

## Plan Change Log

## Review Triage Log

- low，已澄清字段协议并补验。整数 0/1 和去空白后相同的字符串是已知状态。测试覆盖空字符串、任意文本、布尔、对象和小数拼写，未知值不写入桌面桥。
- low，已补验播放入口。已完结时核对选集和「立即观看」可用，连载中时点击该入口进入第 1 集。

## Verification

- Go HTTP 夹具覆盖明确已完结、连载中，缺省、空及错误格式，并核对 JSON 桥输出。
- Chromium、WebKit 验证跨剧目导航时更新状态正确更新，覆盖默认布局与 220% 缩放。复验同区域演职信息、选集和播放入口。
- Go 全量、vet、Provider 竞态、前端单测、类型和生产构建。

## Build Result

166 项 Vitest、生产构建和类型检查通过。Chromium、WebKit 各 4 项详情专项，Go 全量、vet 和 Provider 竞态测试通过。Apple Silicon 隔离 Wails 构建经本机 HTTPS 显示真实桌面桥传回的「已完结」，播放后保存第 5 集断点，SQLite 完整性为 `ok`。证据位于主工作区 `build/bin/qa-cms-detail-completion/`。
