---
title: 'E12 苹果 CMS 数字分集名称兼容'
type: bug
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: '802cc81232c793f82870cb132e7490aaf48c645c'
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

按参考项目自定义源的数字命名规则识别苹果 CMS 分集。让 `01集`、`第2话`、`3期` 和已有数字形式映射到实际分集编号，保留同集备用线路，不为预告、拆段、零号或越界条目签发分集。

</frozen-after-approval>

## Code Map

- `internal/provider/applecms/applecms.go` 的 `normalize` 同时供目录、详情与播放准备读取显示集数和计算可播线路。
- `internal/provider/applecms/applecms_test.go` 的 HTTP 目录夹具验证跨线路分集、空洞和票据。

## Implementation Notes

参考 hongguo-drama 的数字标签归并方式。解析仍使用源标签的号码，保持相同的分集 ID、线路顺序、媒体授权检查和范围上限。[参考](https://github.com/jackotom/hongguo-drama/blob/6816bf56f6cc692158a031724e961376a0b9cdc7/src/native/custom-source.js)

## Plan Change Log

## Review Triage Log

- medium，已修复。Go 的 ASCII 空白规则会漏掉全角空格。已接受 Unicode 分隔符，HTTP 与原生夹具均使用全角空格。
- low，已补验。期标签现独立提供 WebM 备用线路。裸数字别名只重复已存在的主线路，仍需验证去重后的两种格式。
- low，已补验。预告、上段和下段各自占不同的编号；详情必须将这些编号都保留为不可播。

## Verification

- 在现有目录 HTTP 夹具中加入不同的分集标签写法、显式排除预告及上下段、检查重复地址去重和跨线路票据。先观察原版失败，再在修复后验证。
- 运行 Go 全量、vet 和 Provider 竞态检查。

## Build Result

原版运行最终回归夹具时可播状态停在第 3 集。修复后 Go 全量、vet、Provider 竞态及 Windows amd64 交叉 vet 通过。Apple Silicon 合成 HTTPS 夹具从详情第 5 集实际播放并写入断点，SQLite 完整性为 `ok`。原生测试使用与 .78 归档一致的 69 个内嵌前端文件。证据保存在主工作区 `build/bin/qa-cms-episode-labels/final/`。
