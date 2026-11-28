---
title: 'E12 苹果 CMS 损坏目录页保留重试'
type: bugfix
ticket: ''
created: '2026-11-28'
status: built
baseline_revision: '297a670919660cd03bc4e3f6599be799ae26837a'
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

苹果 CMS 目录没有可显示剧目且含无法解码的行或未知上架状态时，报告可重试错误。真正的空页和只有明确下架记录的页保留原行为，仍遵守已验证的分页条件。混合页存在有效剧目时继续展示这些剧目。首页、搜索与分类共用此判断。

</frozen-after-approval>

## Implementation Notes

保留行解码阶段丢弃过异常数据的信息。列表区分明确下架和未知上架状态，沿用已有的片源错误和前端重试入口。Go 控制夹具验证有无正常条目的组合。

## Plan Change Log

## Review Triage Log

- 低，已补齐。Go 夹具使用同一 Provider 请求同一分类第 3 页，验证坏响应失败后该页可恢复正常剧目。

## Verification

- Go 控制夹具验证空页、下架页、有无后续页、坏行混合及错误恢复。
- 浏览器复验目录和分类的重试，在 Apple Silicon Wails 使用合成片源实测页面恢复。


## Results

- 基线三个用例把损坏或非响应目录误判为空页。修复后返回可重试错误，有正常剧目的混合页仅保留有效结果。
- Chromium、WebKit 目录各 20 项通过，Go 全量、vet 和 CMS 竞态通过。Apple Silicon 实测损坏首页和按钮重试，记录两次合成响应，恢复剧目且 SQLite 完整性通过。
- 授权公网片源和新源码在其他平台的原生验收仍待完成。
