# 镜头清单、逻辑台词与损失报告

[视觉清单 1.0](1.0/visual.schema.json) · [台词表 1](dialogue/1/dialogues.schema.json) · [损失表 1](loss/1/loss.schema.json)

三份文件独立版本化，均采用 JSON Schema Draft 2020-12。视觉清单只放主画面。音轨、字幕轨、叠加层通过轨道声明和扩展传递。遇到旧版混轨时，剥离非主画面并记录损失，无法识别的轨道请先复核。

镜头中的字幕使用节目全局秒，区间左闭右开。[跨镜样例](fixtures/valid/cross-cut-2s/input.json) 在第 2 秒剪切，1.6–2.4 秒的一句台词显示为两段，共用 `dialogue_id`，`fragment_index` 从 0 开始。根字段 `dialogues` 和单独导出的 `dialogues.v1.json` 使用整数微秒记录完整台词、说话人、版本与素材区间。带 `identity: "local"` 的身份只用于本版拼接。字幕序号、镜头顺序和相同文案都不能证明跨版身份。

可确认的匀速区间才写入源映射。脚本或剪辑修改后应重新生成相关片段的时窗。NTSC 使用 30000/1001，按绝对端点取整。损失项的路径指向结构回读报告。遇到 `block` 停止自动交付，遇到 `review` 由剪辑师复核。目标剪辑软件仍需单独验收。

在仓库根目录运行 `npm ci`、`npm run build`、`npm run test:spec`。传入可信的本地 RevCut 构建可联测两个读取器。

```sh
node spec/shot-manifest/kit/runner.mjs --revcut ../revcut/dist/index.js
```

16 组核心向量各带一个反例。4 组非法输入在分发给读取器前拒收，12 组可交给 RevCut 核对台词、身份、微秒时窗和总长。运行器只读取本地夹具，不发起生成任务。可在本目录运行 `shasum -a 256 -c checksums.sha256` 核对版本。
