<!-- Open AI Video Suite · CutBridge -->
<div align="center">

**Open AI Video Suite 开源 AI 视频套件**：[总览 Hub](https://xixihhhh.github.io/) · **CutBridge（时间轴互转与 Diff）** · [HotClip（AI 直播/播客切片）](https://github.com/xixihhhh/hotclip) · [ClipForge（AI 带货短视频工厂）](https://github.com/xixihhhh/clipforge) · [Dramake（AI 短剧导演 Skill）](https://github.com/xixihhhh/ai-short-drama-skill)

<a href="https://xixihhhh.github.io/cutbridge/">
  <img src="docs/assets/social-preview.png" alt="CutBridge — 视频时间轴界的 Pandoc + git diff" width="100%" />
</a>

# CutBridge

**视频时间轴界的 Pandoc + `git diff` — 3 秒逃离剪映 / CapCut Pro 会员墙，打通 AI 视频 Agent 与所有专业剪辑软件。**

[English](README.md) | [简体中文](README.zh-CN.md)

[官网首页](https://xixihhhh.github.io/cutbridge/) · [在线交互式 Diff 演示](https://xixihhhh.github.io/cutbridge/demo-diff.html) · [Agent Skill](skills/cutbridge/SKILL.md) · [安全说明](SECURITY.md) · [讨论区](https://github.com/xixihhhh/cutbridge/discussions)

<p>
  <a href="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml"><img src="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/xixihhhh/cutbridge/releases/latest"><img src="https://img.shields.io/github/v/release/xixihhhh/cutbridge?color=38bdf8" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-10b981" alt="Node 20+" />
  <img src="https://img.shields.io/badge/%E5%8E%9F%E7%94%9F%E4%BE%9D%E8%B5%96-0-6366f1" alt="零原生依赖" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-a855f7" alt="MIT 协议" /></a>
</p>

</div>

---

## 为什么做 CutBridge？

1. **免费本地逃离剪映 / CapCut Pro 收费墙**：把剪映 / CapCut 里的多轨道粗剪、画中画 B-roll、变速曲线、配乐音量和双语字幕迁移到 **DaVinci Resolve 达芬奇**、**Final Cut Pro** 或 **Adobe Premiere Pro**，不必再花 300–700 元买闭源转换工具。
2. **行业首个跨格式视频时间轴 `git diff`**：AI 视频 Agent（`HotClip`、`ClipForge`、`Dramake`、Claude Code 脚本）或人工精修每改一版工程，过去只能靠肉眼重看全片；现在一条 `cutbridge diff` 命令即可跨格式精准对比**增删镜头、出入点毫秒级修剪、变速变化、音量变化与字幕文本差异**，还能生成离线可视化 HTML 对比页！
3. **绝不静默丢特效（保真体检医生 + 自动降级标记）**：遇到剪映专属美颜滤镜、贴纸、特效等目标软件无法原生导入的效果时，CutBridge 不会静默丢弃，而是自动在目标时间轴对应帧位置生成带名称和说明的黄色 NLE 标记（`[CutBridge] Downgraded capcut filter: Soft Glow Pro`），打开达芬奇/PR 一眼就能定位补齐。
4. **纯有理数帧数学（`BigInt num/den` 零漂移）**：完整支持 `23.976`（`24000/1001`）、`29.97`（`30000/1001` 丢帧/非丢帧）、`59.94`、`24/25/30/50/60` fps，纯 TypeScript 实现、**零原生 C++ 插件**，Win/macOS/Linux 装完即跑。

---

## 实拍界面：本地时间轴工作台 & 跨格式可视化 Diff

### 一条命令启动本地可视化时间轴检查与转换工作台（`cutbridge ui`）
<p align="center">
  <img src="docs/assets/timeline-inspector.png" alt="CutBridge 本地时间轴可视化检查器、保真体检报告与一键多格式导出" width="100%" />
</p>

### 跨格式可视化时间轴 `git diff`（剪映草稿 vs 达芬奇 FCPXML 精修版）
<p align="center">
  <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">
    <img src="docs/assets/timeline-diff.png" alt="CutBridge 跨格式可视化 Diff：剪映草稿对比达芬奇精修 FCPXML" width="100%" />
  </a>
</p>
<p align="center"><sub>▶ <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">点击在线体验真实交互式 Diff 演示页</a>（零外部 CDN，单文件离线可打开）</sub></p>

---

## 3 秒快速上手

```bash
# 1. 自动扫描本机 macOS / Windows 剪映与 CapCut 草稿目录（自动识别明文/加密状态）
npx cutbridge scan

# 2. 剪映 / CapCut 草稿一键无损转 DaVinci Resolve / Final Cut Pro（FCPXML v1.10）
npx cutbridge convert ./examples/sample-capcut-draft --to fcpxml -o ./resolve.fcpxml

# 3. 转 Adobe Premiere Pro（FCP7 xmeml v4），并自动扫描素材目录修复断链
npx cutbridge convert ./examples/sample-capcut-draft --to premiere -o ./premiere.xml --relink ./footage

# 4. 跨格式时间轴 git diff（生成终端彩色 Diff + 离线可视化 HTML 对比页）
npx cutbridge diff ./examples/sample-capcut-draft ./examples/sample-edited.fcpxml --html ./diff.html

# 5. 从任意时间轴工程一键提取 SRT / WebVTT 字幕
npx cutbridge subtitles ./examples/sample-capcut-draft -o ./captions.srt

# 6. 启动本地可视化时间轴工作台（http://127.0.0.1:7878）
npx cutbridge ui
```

---

## 全格式双向支持矩阵

| 格式 | CLI 参数 | 解析 | 生成 | 多轨视/音频 | 变速 | 字幕 | 标记与降级提示 |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **剪映 / CapCut 桌面版**（`draft_content.json` + `draft_meta_info.json`） | `capcut` / `jianying` | ✅（含加密检测） | ✅（5.9+ 明文可直开） | ✅ | ✅ | ✅（富文本 JSON） | ✅ |
| **DaVinci Resolve / Final Cut Pro**（`FCPXML v1.10`） | `fcpxml` / `resolve` | ✅ | ✅ | ✅（多轨连接通道） | ✅（`<timeMap>`） | ✅（`<title>`） | ✅（`<marker>`） |
| **Adobe Premiere Pro**（`FCP7 xmeml v4`） | `xmeml` / `premiere` | ✅ | ✅ | ✅ | ✅（`timeremap`） | ✅（`generatoritem`） | ✅（`<marker>`） |
| **OpenTimelineIO**（`.otio` JSON） | `otio` | ✅ | ✅ | ✅ | ✅（`LinearTimeWarp.1`） | ✅ | ✅（`Marker.1`） |
| **CMX 3600 EDL**（`.edl`） | `edl` | ✅ | ✅ | 主视频+主音频 | ✅（`M2`） | 伴随 SRT | ✅（达芬奇标记） |
| **`shot-manifest.json` v1.0**（AI 视频开放规范） | `manifest` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **SRT / WebVTT 字幕** | `srt` / `vtt` | ✅ | ✅ | 字幕轨 | — | ✅ | — |

---

## 内置 5 工具 MCP Server（`cutbridge mcp`）

直接接入 **Claude Code**、**Codex CLI**、**Cursor** 或 **Claude Desktop**：

```bash
claude mcp add cutbridge -- npx -y https://github.com/xixihhhh/cutbridge/releases/download/v0.1.0/cutbridge-0.1.0.tgz mcp
```

提供 5 个强类型本地工具：`inspect_timeline`、`convert_timeline`、`diff_timelines`、`extract_subtitles`、`scan_local_drafts`。

---

## 关于剪映 / CapCut 6.x+ 草稿加密说明

新版剪映 / CapCut 桌面端对本地 `draft_content.json` 启用了加密。CutBridge 在读取时会自动识别加密文件并：
1. 自动尝试读取同目录内的明文回退文件（`template.json`、`draft_content.json.bak`、`draft_info.json`）；
2. 在 `cutbridge scan` 中明确标出每条草稿为 `READY`、`ENCRYPTED (template.json fallback)` 或 `ENCRYPTED` 并给出处理指引；
3. CutBridge **生成**的草稿始终是完整规范的明文 5.9 结构，**剪映 / CapCut 6/7+ 新版可直接打开**！

---

## 开源协议

[MIT](LICENSE) © 2026 [xixihhhh](https://github.com/xixihhhh)
