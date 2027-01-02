<!-- Open AI Video Suite · CutBridge -->
<div align="center">

**Open AI Video Suite 开源 AI 视频套件**：[总览 Hub](https://xixihhhh.github.io/) · **CutBridge（时间轴互转、交付体检与 Diff）** · [HotClip（AI 直播/播客切片）](https://github.com/xixihhhh/hotclip) · [ClipForge（AI 带货短视频工厂）](https://github.com/xixihhhh/clipforge) · [Dramake（AI 短剧导演 Skill）](https://github.com/xixihhhh/ai-short-drama-skill)

<a href="https://xixihhhh.github.io/cutbridge/">
  <img src="docs/assets/social-preview.png" alt="CutBridge v0.9.0 — 视频时间轴界的 Pandoc + git diff + 非破坏性补丁协议 + 血统合规验真 + 工程修补" width="100%" />
</a>

# CutBridge

**[零上传多轨时间线演练台与血统验真](https://xixihhhh.github.io/cutbridge/inspector.html?lang=zh)** · **[查看 88 条跨 NLE 兼容矩阵](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?lang=zh)** · [下载 JSON](https://xixihhhh.github.io/cutbridge/conformance-matrix.json) · [提交脱敏失败工程](https://github.com/xixihhhh/cutbridge/issues/new?template=nle-conformance-case.yml)

**在本地转换、非破坏性补丁编辑、血统验真、修补、比较和检查视频时间线，逐项核对导出后保住了哪些剪辑。**

[English](README.md) | [简体中文](README.zh-CN.md)

[官网首页](https://xixihhhh.github.io/cutbridge/?lang=zh) · [零上传多轨演练台](https://xixihhhh.github.io/cutbridge/inspector.html?lang=zh) · [OTIO 13 样本往返基准](https://xixihhhh.github.io/cutbridge/otio-benchmark.html?lang=zh) · [在线交互式 Diff 演示](https://xixihhhh.github.io/cutbridge/demo-diff.html) · [Agent Skill](skills/cutbridge/SKILL.md) · [安全说明](SECURITY.md) · [讨论区](https://github.com/xixihhhh/cutbridge/discussions)

<p>
  <a href="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml"><img src="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/xixihhhh/cutbridge/releases/latest"><img src="https://img.shields.io/github/v/release/xixihhhh/cutbridge?color=F97316&labelColor=16161A" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-3A9E78?labelColor=16161A" alt="Node 20+" />
  <img src="https://img.shields.io/badge/%E5%8E%9F%E7%94%9F%E4%BE%9D%E8%B5%96-0-27272A?labelColor=16161A" alt="零原生依赖" />
  <img src="https://img.shields.io/badge/MCP%20%E5%B7%A5%E5%85%B7-16-F97316?labelColor=16161A" alt="16 个 MCP 工具" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3F3F46?labelColor=16161A" alt="MIT 协议" /></a>
</p>

</div>

---

## 离线复跑 88 条时间线

[对抗样本](conformance/README.md)与 13 条 ASWF 样本分别统计。77 份可读输入各自导出 OTIO、FCPXML、FCP7 XML、剪映明文草稿和镜头清单，另有 11 份输入按预期拒读。按每条样本最差结果计一次，**通过 12 条，降级 51 条，拒读 11 条，失败 14 条**。即使总帧数一致，剪点仍可能发生偏移。

```sh
# 如果还没有全局安装，可在空目录里安装一次
npm install --ignore-scripts --no-audit --no-fund https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz
./node_modules/.bin/cutbridge conformance run --json
```

安装到 PATH 后，可以直接指定一个样本，也可以写出全部导出件。

```sh
cutbridge conformance run
cutbridge conformance run --json --output ./replay
cutbridge conformance run --case head-dissolve --to otio --json
```

请使用新目录或空目录。目录里有导出文件、帧差报告和每个目标的 Fix 标记 CSV。默认退出码反映执行是否成功。加 `--strict` 后，测到失败项也会返回 1，整套对抗样本有意保留红项。用下方的 GitHub 发行包本地安装后，将命令中的 `cutbridge` 换成 `./node_modules/.bin/cutbridge` 即可。

Python OTIO 0.18.1 独立测量了 77 份导出时间线，ElementTree 核对了 154 份 XML 的序列声明时长。[231 项读数全部与 CutBridge 一致](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?lang=zh#progress)，v0.7.0 有 3 处差异。两段主素材各 50 帧，加上 9 帧转场余量或 17 帧留黑后，序列总长分别为 59 和 67 帧。Premiere Pro、DaVinci Resolve、Final Cut Pro 均为 **Unverified in Commercial NLE**，尚未验证实机导入和渲染。

## Agent 非破坏性时间线补丁、血统验真与零上传多轨演练台（`v0.9.0`）

- **开源 Agent 非破坏性编辑协议（`cutbridge patch` / MCP `preview_timeline_patch` & `apply_timeline_patch`）**：标准 `cutbridge.timeline-patch.v1` JSON Schema（[`spec/timeline-patch/v1/schema.json`](spec/timeline-patch/v1/schema.json)），与 ClipForge `v0.20.0` / RevCut 契约互通。基于精确有理数帧运算支持 5 类原子操作（`ripple_delete`、`split_at`、`replace_shot`、`attach_dub_track`、`apply_qc_fix`），0 帧漂移，自动生成逐帧可逆的 `inversePatch` 用于一键撤销。
- **镜头血统与 AI 合规清单验真（`cutbridge verify-provenance` / MCP `verify_provenance`）**：读取并交叉校验 `clipforge.provenance.v1` / `nodereel.provenance.v1` / 通用 C2PA JSON，核对镜头覆盖率、5 档模型许可等级（`commercial-api` / `open-weights-apache2` / `open-weights-community` / `local-original` / `unknown`）、SHA-256 防篡改完整性与多平台 AI 披露清单，返回红黄绿灯及 `--fail-on-red` CI 阻断。
- **零上传浏览器多轨时间线演练台（`docs/inspector.html`）**：打开[零上传多轨演练台](https://xixihhhh.github.io/cutbridge/inspector.html?lang=zh)，全程浏览器本地运行（0 字节上传），支持交互式多轨色块选段、一键 `split_at` / `ripple_delete` / `replace_shot` / `attach_dub_track` / `apply_qc_fix` 与可逆 `Undo`、血统合规红黄绿灯验真、工程修补以及多格式本地导出。

```sh
cutbridge patch edit.fcpxml --patch agent.patch.json --to otio --out patched.otio --inverse-out undo.json --json
cutbridge patch patched.otio --patch undo.json --to otio --out restored.otio
cutbridge verify-provenance edit.fcpxml --provenance provenance.json --check-files --fail-on-red --json
cutbridge repair fcp7-nest.xml --flatten-nests --to otio --out repaired-nest.otio --report-json
cutbridge repair dual-overlap.shot-manifest.json --split-caption-lanes --to otio --out repaired-subs.otio --report-json
```

## 用 v0.9.0 核对交付

**CI 阻断红项。** 默认 `inspect` 输出 `mediaChecked: false`，100 分只表示所查结构一致。对可信工程运行下面的命令。加上 `--fail-on-red` 或别名 `--strict` 后，保真报告为红或媒体检查发现缺片，打印报告后退出 1。省略阻断开关时，检查完成仍返回 0。需要连警告一起拦截时，使用 `lint --strict`。

```sh
cutbridge inspect timeline.fcpxml --to otio --check-media --fail-on-red --json
cutbridge lint timeline.fcpxml --check-media --strict
```

`--check-media` 按时间线所在目录解析相对路径，检查本地文件是否存在，可读取工程外的路径。不会下载 HTTP(S) 地址，文件存在也不能保证能播放或画面一致。[只读 Action](action/README.md) 只检查结构。请在挂载素材的可信环境单独运行 CLI，避免在公开日志中暴露路径。

[OTIO 往返基准](https://xixihhhh.github.io/cutbridge/otio-benchmark.html?lang=zh)列出全部 13 个 ASWF OpenTimelineIO v0.18.1 样本。10 个的顶层轨数、递归片段数和总时长一致，其中 3 个零警告。另有 2 个差异、1 个拒读。这是上游测试语料的基线，供开工前排查风险，不能据此推算行业兼容率。

### 更多交付检查

```sh
cutbridge doctor projects --plan --to otio --relink media --json
cutbridge batch projects --to otio --strict --out-dir reviewed
cutbridge convert timeline.fcpxmld -o handoff.shot-manifest.json --dialogues dialogues.v1.json --loss loss.json
cutbridge chapters timeline.fcpxmld --format youtube --strict
cutbridge verify-sync sync.json --html report.html --markers-out fixes.edl --json
```

打开[示例报告](https://xixihhhh.github.io/cutbridge/sync-report.html)，或按[离线样例](examples/verify-sync/README.md)生成。可筛选错麦、延迟和待复核剪点，展开后查看节目与素材的采样位置。把 `fixes.edl` 作为时间线标记导入 Resolve。也可换成 `fixes.fcpxml`，在 Final Cut 中查看带标记的空白时间线，或写出 `fixes.json`，供剪映草稿工具读取微秒级 `materials.time_marks`。请先在工程副本中确认时间码起点，工具不会改动原草稿。

`inspect` 与 MCP `inspect_timeline` 的 `mediaDiagnostics` 提示可变帧率、混帧率、色彩标签与音频采样率不一致。CLI 读取时间线时默认只使用元数据，加 `--check-media` 后才探测文件。直接传入媒体文件时会调用 ffprobe，成功后返回 `mediaChecked: true`。MCP 读取本地时间线时默认可探测工程内文件。每个文件最多取前 512 个包，最多探测 256 个文件。未检测到变帧不代表整片恒定。CMX 导出保留独立音轨及音视频组合通道。额外画面层和扩展声道通过轨道注释保留，严格 CMX 读取器可能会合并图层。

- 批转先检查所有目标，默认另建目录、同名加后缀、每件落盘回读。加 `--strict` 后，有重名就整批停写。单文件转换也保护已有目标。
- `--relink media --json` 遇到同名候选会停写，列出相对路径、大小、SHA-256 和 ffprobe 能读到的时长、分辨率。将 `{"/old/input.mp4":"B/input.mp4"}` 存为 `choices.json`，追加 `--relink-map choices.json`。也可用候选对象代替路径，重连时再次核对摘要。
- 可直接读取和写出 `.fcpxmld`。包内相对素材路径按 `Info.fcpxml` 所在目录解析，不复制原片。章节默认读标记，加 `--from-clips` 可读主轨剪点。按 [YouTube 规则](https://support.google.com/youtube/answer/9884579?hl=zh-Hans) 检查零点起始、至少三条、严格升序和每章至少十秒，末章也检查。可选 `--format bilibili` 文本模板或 `--format json`。
- [三轨可复跑样例](examples/verify-sync/README.md) 覆盖中段偏移、换麦、串音和合法提前进声。文件核验需要 FFmpeg 和 ffprobe。退出码 2 表示需要复核，固定反例的 10 毫秒检出能力不代表任意现场混音的精度。
- [开放规范及 16 组向量](spec/shot-manifest/README.zh-CN.md) 将逐镜显示与整句台词分开，供 [RevCut](https://github.com/xixihhhh/revcut) 直接导入。另有[只读 Action](action/README.md) 和 [MCP 安装说明](MCP.md)。

## 时间线实测结果

- 剪映明文样例连续四轮往返，每轮保留 **1 个标记和 2 个特效**。转成 OTIO 后，Python OpenTimelineIO 0.18.1 读到 24 秒、14 个片段和 3 个标记，其中 2 个提醒剪辑师重建专属特效。
- 2× 片段占用 5 秒，取源 10 秒。官方库生成的 11 秒工程回写后保留 4 个主素材地址、备用引用、86400 帧起点、停帧与 6/12 帧转场。嵌套层级展开会列入报告。
- [HotClip 跳剪样例](examples/hotclip.shot-manifest.json)经过 ClipForge 存储再读回，两句字幕仍在 0.5–1 秒和 2.5–3 秒。静帧仍是图片。来源优先取原 `source_tool`，其次取字符串 `source`，新清单默认写 `cutbridge`。请在上游把原片字幕换算为成片时间。
- `conform` 默认给每段至少保留一帧。60 fps 的 10 个单帧切点降到 24 fps，原时长只能容纳 4 帧，实测边界偏移与音画漂移都为 **250 毫秒**。加 `--strict` 可在超过半帧或原同步事件分离时拒绝写出。用 `alignedEventPairs` 确认实际比较了多少对事件。素材原生帧率与时长保持不变。
- `diff` 会检查关键帧时刻、数值、插值和速度点。波纹拆分会在断面补上直线或保持型关键帧。贝塞尔和缓动缺少手柄时会提示采用线性近似。


---

## 实拍界面：调色室风格本地工作台 & 跨格式可视化 Diff

### Cinema Grading Suite 本地可视化工作台（`cutbridge ui`）
<p align="center">
  <img src="docs/assets/demo.gif" alt="CutBridge 本地时间轴工作台真实交互录屏：拖动橙色播放头、切换 Lint 叠加层、缩放标尺、字幕 CPS 编辑表与跨格式可视化 Diff" width="100%" />
</p>
<p align="center"><sub><code>cutbridge ui</code> 真实交互实录：拖动橙色播放头读时码 → Pre-Delivery Lint 开关 → 标尺缩放 → 字幕 CPS 编辑表 → 跨格式可视化 Diff。（<a href="docs/assets/timeline-inspector.png">静态高清截图</a>）</sub></p>

### 跨格式可视化时间轴 `git diff`（剪映草稿 vs 达芬奇 FCPXML 精修版）
<p align="center">
  <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">
    <img src="docs/assets/timeline-diff.png" alt="CutBridge 跨格式可视化 Diff：剪映草稿对比达芬奇精修 FCPXML" width="100%" />
  </a>
</p>
<p align="center"><sub>▶ <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">点击在线体验真实交互式 Diff 演示页</a>（支持石墨暗色 / 浅灰白主题切换，零外部 CDN，单文件离线可打开）</sub></p>

---

## 安装与快速上手

### 通过 Homebrew 安装（macOS / Linux）

```bash
brew install xixihhhh/tap/cutbridge
cutbridge --version
```

### 空目录试跑 v0.9.0，无需克隆

安装 Node.js 20 或以上版本后，在任意空目录运行。样例随 GitHub Release 包提供，无需准备原片。第一条只查结构，第二条生成 `resolve.fcpxml`。

包名改为 `@xixihhhh/cutbridge`。通过 GitHub 压缩包安装后，ESM 代码请从这个名称导入。命令名仍为 `cutbridge`。

```sh
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge inspect --example hotclip --to manifest --json
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge convert --example capcut --to fcpxml -o ./resolve.fcpxml
```

在 `inspect`、`convert` 和 `lint` 中，用 `--example hotclip`、`--example capcut` 或 `--example fcpxml` 代替输入路径。HotClip 样例引用的原片没有打包。下面是有意触发的反例，预期报告缺片并退出 1。

```sh
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge inspect --example hotclip --to manifest --check-media --fail-on-red --json
```

### 继续处理自己的工程

以下命令假设已安装 CLI 并准备好对应的输入文件。

```sh
# 精确帧率统一（支持 24/25/29.97/30/50/60 及 1001/24000s 有理数，报告实测漂移）
cutbridge conform ./resolve.fcpxml --fps 24 -o ./resolve-24p.fcpxml --json
cutbridge conform ./resolve-24p.fcpxml --fps 29.97 -o ./premiere-2997.xml --json

# 全轨波纹剪辑（+sec 插入空隙 / -sec 波纹删除区间，音视频字幕标记全同步）
cutbridge ripple ./resolve.fcpxml --at 5.0 --delta +2.5 -o ./inserted.fcpxml
cutbridge ripple ./resolve.fcpxml --at 4.5 --delta -3.0 -o ./trimmed.fcpxml --json

# 交付前确定性体检（查闪黑帧、重叠、越界、断链、超速字幕）
cutbridge lint ./resolve.fcpxml --check-media --strict

# 16:9 转 9:16 竖屏重构图、首尾拼接 & 整目录批量转换
cutbridge transform ./resolve.fcpxml --fps 30 --aspect 9:16 --reframe fill --ripple-gaps --only video,subtitle -o ./vertical.fcpxml
cutbridge concat ./part1.fcpxml ./part2.fcpxml --gap 0.5 -o ./merged.fcpxml
cutbridge batch ./my-drafts --to fcpxml --out-dir ./resolve-exports --lint

# 提取 / 注入 SRT·VTT·ASS 字幕 & 达芬奇标记 CSV 互导
cutbridge subtitles ./my-capcut-draft --format ass -o ./captions.ass
cutbridge inject-subs ./resolve.fcpxml ./captions.ass -o ./subtitled.fcpxml
cutbridge markers export ./resolve.fcpxml -o ./markers.csv

# 跨格式可视化 git diff & 启动本地工作台
cutbridge diff ./my-capcut-draft ./resolve.fcpxml --html ./diff.html
cutbridge ui
```

---

## 各格式的读写范围与降级

| 格式与参数 | 读入 | 写出 | 限制与复核 |
| --- | --- | --- | --- |
| 剪映 / CapCut · capcut | 明文草稿、微秒剪点、文字、部分特效引用和关键帧 | 5.9 风格的明文草稿包。同草稿往返保留原滤镜和贴纸记录 | 加密草稿需提供可读副本。跨软件使用的专属特效应先渲染。 |
| OpenTimelineIO · otio | Clip.1 和 Clip.2、主备引用、空隙、标记、停帧和非对称转场 | 写出 Clip.2、Marker.2、LinearTimeWarp 和 FreezeFrame。样本已由 Python OpenTimelineIO 0.18.1 读回 | 嵌套 Stack 会展开为平轨。其他读端可能忽略私有关键帧、音量和特效。 |
| 镜头清单 v1.0 · manifest | 视频、静帧主镜头、成片时间字幕和来源信息 | 主画面与逐镜字幕。清单直接往返保留 source、extensions 和 metadata | 附加轨道存于 metadata.cutbridge。各应用需自行解释扩展。清单不含素材文件。 |
| FCPXML 1.10 · fcpxml | 主线、连接轨、标题、标记和正向恒速 | 素材引用、连接轨、部分关键帧及淡入淡出 | 请先展开复合片段，复核变速曲线、环绕声、曲线手柄和锚点。 |
| FCP7 XML v4 · xmeml | 片段、标题、基础运动、增益和序列标记 | 平轨、卷名、标题和部分效果 | 不读原生 .prproj。嵌套序列、链接、声道映射和缓动可能改变。 |
| CMX 3600 · edl | 卷名、剪点、M2 速度和标记注释 | 多音轨，分层画面使用轨道注释，卷名最长八个字符 | 字幕需另存，叠加层和变换需重建。 |
| SRT、VTT、ASS · srt / vtt / ass | 字幕时间和文本、部分 ASS 样式 | 提取字幕文件或注入时间线 | 不存画面、特效和时间线标记，复杂样式可能变化。 |
| 达芬奇 CSV · markers | 导入或合并标记 | 导出标记行 | 仅交换标记。 |

先用 `inspect --to` 预检，再核对 `convert --json` 中的实际读回结果。保真报告包含读入时已知的损失。每一类问题按最高严重程度扣分，黄色扣 8 分，红色扣 22 分。100 分仅表示经过检查的结构一致。请用 `--check-media` 核对素材，并在目标软件打开工程检查画面和音频。本次未对桌面剪辑软件逐版本验收。

### 在源码目录复验

构建后执行以下命令。Python 只用于参考库验证，运行 CutBridge 无需安装 Python。

```bash
node dist/cli.js convert examples/sample-capcut-draft --to otio -o sample.otio --json
node dist/cli.js convert examples/hotclip.shot-manifest.json --to manifest -o roundtrip.shot-manifest.json --json
python3 -m venv .tmp/otio
. .tmp/otio/bin/activate
python3 -m pip install opentimelineio==0.18.1
python3 scripts/otio-benchmark.py --check
CUTBRIDGE_REQUIRE_OTIO=1 npm test -- tests/otio-reference.test.ts tests/fidelity-readback.test.ts tests/manifest.test.ts tests/conform.test.ts
```


---

## 内置 16 工具 MCP Server（`cutbridge mcp`）

直接接入 **Claude Code**、**Codex CLI**、**Cursor** 或 **Claude Desktop**：

```bash
claude mcp add cutbridge -- npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge mcp
```

提供 16 个强类型本地工具：`preview_timeline_patch`、`apply_timeline_patch`、`verify_provenance`、`repair_timeline`、`verify_sync`、`inspect_timeline`、`convert_timeline`、`conform_timeline`、`ripple_timeline`、`diff_timelines`、`extract_subtitles`、`scan_local_drafts`、`lint_timeline`、`transform_timeline`、`concat_timelines`、`inject_subtitles`。

---

## 开源协议

[MIT](LICENSE) © 2026 [xixihhhh](https://github.com/xixihhhh)
