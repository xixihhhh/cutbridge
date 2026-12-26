<!-- Open AI Video Suite · CutBridge -->
<div align="center">

**Open AI Video Suite 开源 AI 视频套件**：[总览 Hub](https://xixihhhh.github.io/) · **CutBridge（时间轴互转、交付体检与 Diff）** · [HotClip（AI 直播/播客切片）](https://github.com/xixihhhh/hotclip) · [ClipForge（AI 带货短视频工厂）](https://github.com/xixihhhh/clipforge) · [Dramake（AI 短剧导演 Skill）](https://github.com/xixihhhh/ai-short-drama-skill)

<a href="https://xixihhhh.github.io/cutbridge/">
  <img src="docs/assets/social-preview.png" alt="CutBridge v0.2.0 — 视频时间轴界的 Pandoc + git diff + 交付体检器" width="100%" />
</a>

# CutBridge

**视频时间轴界的 Pandoc + `git diff` + 交付体检器 — 3 秒逃离剪映 / CapCut Pro 会员墙，打通 AI 视频 Agent 与所有专业剪辑软件。**

[English](README.md) | [简体中文](README.zh-CN.md)

[官网首页](https://xixihhhh.github.io/cutbridge/) · [在线交互式 Diff 演示](https://xixihhhh.github.io/cutbridge/demo-diff.html) · [Agent Skill](skills/cutbridge/SKILL.md) · [安全说明](SECURITY.md) · [讨论区](https://github.com/xixihhhh/cutbridge/discussions)

<p>
  <a href="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml"><img src="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/xixihhhh/cutbridge/releases/latest"><img src="https://img.shields.io/github/v/release/xixihhhh/cutbridge?color=F97316&labelColor=16161A" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-3A9E78?labelColor=16161A" alt="Node 20+" />
  <img src="https://img.shields.io/badge/%E5%8E%9F%E7%94%9F%E4%BE%9D%E8%B5%96-0-27272A?labelColor=16161A" alt="零原生依赖" />
  <img src="https://img.shields.io/badge/MCP%20%E5%B7%A5%E5%85%B7-9-F97316?labelColor=16161A" alt="9 个 MCP 工具" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3F3F46?labelColor=16161A" alt="MIT 协议" /></a>
</p>

</div>

---

## `v0.2.0` 重磅更新

- **关键帧 / 裁剪 / 音频淡入淡出保留 + 达芬奇 Reel Name 自动合成**：完整跨格式保留位置/缩放/旋转关键帧、裁剪矩形、不透明度曲线、音频淡入淡出包络，并为每个素材确定性生成达芬奇 `com.apple.proapps.studio.reel` / Premiere `<reel>` / CMX 3600 8 字符卷号，彻底告别达芬奇 `"Clip Not Found"` 套底报错。
- **确定性 NLE 交付前体检器（`cutbridge lint`）**：一键查出 1–3 帧黑场闪帧间隙、同轨素材重叠、源素材越界裁剪、混合帧率漂移、主轨道误静音、离线断链素材，以及语速过快（`>25 字/秒`）或一闪而过（`<0.6s`）的字幕缺陷。
- **程序化时间轴变换、拼接与批量管线（`transform` / `concat` / `batch`）**：帧率统一（`29.97 → 30`、`24 → 30`）、横竖屏重构图（`16:9 → 9:16` 填充/黑边）、自动波纹删空隙、轨道筛选（`--only video,subtitle`）、多工程端到端拼接与目录批量转换。
- **全能字幕与标记闭环**：支持 `SRT` / `VTT` / `ASS`（含基础样式）提取与**反向注入**任意剪辑工程（`cutbridge inject-subs`），并支持 **DaVinci Resolve 标记 CSV** 导出与导入（`cutbridge markers`）。
- **2026 Cinema Grading Suite 调色室风格工作台（`cutbridge ui`）**：25%–400% 时间轴缩放标尺、可拖拽 `#F97316` 播放头与实时 SMPTE 时码读数、每轨 `M`/`S`/`V` 静音独奏显隐开关、实时 Lint 缺陷高亮叠加、带 CPS 语速监测的可编辑字幕表，以及 10 种格式一键导出。
- **9 工具原生 Stdio MCP Server（`cutbridge mcp`）**：新增 `lint_timeline`、`transform_timeline`、`concat_timelines`、`inject_subtitles`。

---

## 实拍界面：调色室风格本地工作台 & 跨格式可视化 Diff

### Cinema Grading Suite 本地可视化工作台（`cutbridge ui`）
<p align="center">
  <img src="docs/assets/demo.gif" alt="CutBridge v0.2.0 本地时间轴工作台真实交互录屏：拖动橙色播放头、切换 Lint 叠加层、缩放标尺、字幕 CPS 编辑表与跨格式可视化 Diff" width="100%" />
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

## 3 秒快速上手

```bash
# 1. 自动扫描本机 macOS / Windows 剪映与 CapCut 草稿目录
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge scan

# 2. 剪映 / CapCut 草稿一键无损转 DaVinci Resolve FCPXML v1.10（自动合成 Reel Name）
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge convert ./examples/sample-capcut-draft --to fcpxml -o ./resolve.fcpxml

# 3. 交付前确定性体检（查闪黑帧、重叠、越界、断链、超速字幕）
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge lint ./resolve.fcpxml --check-media --strict

# 4. 帧率统一 + 16:9 转 9:16 竖屏重构图 + 自动波纹删空隙 + 轨道过滤
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge transform ./resolve.fcpxml --fps 30 --aspect 9:16 --reframe fill --ripple-gaps --only video,subtitle -o ./vertical.fcpxml

# 5. 多工程首尾拼接 & 整目录批量转换
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge concat ./part1.fcpxml ./part2.fcpxml --gap 0.5 -o ./merged.fcpxml
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge batch ./my-drafts --to fcpxml --out-dir ./resolve-exports --lint

# 6. 提取 / 注入 SRT·VTT·ASS 字幕 & 达芬奇标记 CSV 互导
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge subtitles ./examples/sample-capcut-draft --format ass -o ./captions.ass
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge inject-subs ./resolve.fcpxml ./captions.ass -o ./subtitled.fcpxml
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge markers export ./resolve.fcpxml -o ./markers.csv

# 7. 跨格式可视化 git diff & 启动本地工作台
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge diff ./examples/sample-capcut-draft ./examples/sample-edited.fcpxml --html ./diff.html
npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge ui
```

---

## 全格式双向支持矩阵

| 格式 | CLI 参数 | 解析 | 生成 | 多轨 | 关键帧/裁剪/淡入淡出 | Reel Name | 字幕 | 标记 |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **剪映 / CapCut 桌面版** | `capcut` / `jianying` | ✅（含加密识别） | ✅（5.9+ 明文可直开） | ✅ | ✅ | ✅ | ✅（富文本 JSON） | ✅ |
| **DaVinci Resolve / FCP**（`FCPXML v1.10`） | `fcpxml` / `resolve` | ✅ | ✅ | ✅ | ✅ | ✅（`studio.reel`） | ✅（`<title>`） | ✅ |
| **Adobe Premiere Pro**（`FCP7 xmeml v4`） | `xmeml` / `premiere` | ✅ | ✅ | ✅ | ✅ | ✅（`<reel>`） | ✅ | ✅ |
| **OpenTimelineIO**（`.otio` JSON） | `otio` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **CMX 3600 EDL**（`.edl`） | `edl` | ✅ | ✅ | V1 + A1 | 降级标记 | ✅（8 位确定性） | 伴随 SRT | ✅ |
| **`shot-manifest.json` v1.0** | `manifest` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **SRT / WebVTT / ASS 字幕** | `srt` / `vtt` / `ass` | ✅ | ✅（含反向注入） | 字幕轨 | ASS 基础样式 | — | ✅ | — |
| **达芬奇标记 CSV** | `cutbridge markers` | ✅（`import`） | ✅（`export`） | 标记轨 | — | — | — | ✅ |

---

## 内置 9 工具 MCP Server（`cutbridge mcp`）

直接接入 **Claude Code**、**Codex CLI**、**Cursor** 或 **Claude Desktop**：

```bash
claude mcp add cutbridge -- npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.2.0/cutbridge-0.2.0.tgz cutbridge mcp
```

提供 9 个强类型本地工具：`inspect_timeline`、`convert_timeline`、`diff_timelines`、`extract_subtitles`、`scan_local_drafts`、`lint_timeline`、`transform_timeline`、`concat_timelines`、`inject_subtitles`。

---

## 开源协议

[MIT](LICENSE) © 2026 [xixihhhh](https://github.com/xixihhhh)
