<!-- Open AI Video Suite · CutBridge -->
<div align="center">

**Open AI Video Suite**: [Hub](https://xixihhhh.github.io/) · **CutBridge (NLE Bridge & Diff)** · [HotClip (AI Clipper)](https://github.com/xixihhhh/hotclip) · [ClipForge (Commerce Video Factory)](https://github.com/xixihhhh/clipforge) · [Dramake (Short-Drama Director)](https://github.com/xixihhhh/ai-short-drama-skill)

<a href="https://xixihhhh.github.io/cutbridge/">
  <img src="docs/assets/social-preview.png" alt="CutBridge — Pandoc + git diff for Video Timelines" width="100%" />
</a>

# CutBridge

**Pandoc + `git diff` for Video Timelines — Escape CapCut / 剪映 Pro paywalls in 3 seconds & bridge AI video agents to every NLE.**

[English](README.md) | [简体中文](README.zh-CN.md)

[Website](https://xixihhhh.github.io/cutbridge/) · [Live Interactive Diff Demo](https://xixihhhh.github.io/cutbridge/demo-diff.html) · [Agent Skill](skills/cutbridge/SKILL.md) · [Security](SECURITY.md) · [Discussions](https://github.com/xixihhhh/cutbridge/discussions)

<p>
  <a href="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml"><img src="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/xixihhhh/cutbridge/releases/latest"><img src="https://img.shields.io/github/v/release/xixihhhh/cutbridge?color=38bdf8" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-10b981" alt="Node 20+" />
  <img src="https://img.shields.io/badge/native%20addons-0-6366f1" alt="Zero Native Addons" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-a855f7" alt="MIT License" /></a>
</p>

</div>

---

## Why CutBridge Exists

1. **Escape CapCut / 剪映 Pro paywalls & lock-in for free (100% local)**: Moving a multi-track CapCut / Jianying timeline (cuts, B-roll overlays, speed ramps, volume mixes, bilingual captions) into **DaVinci Resolve**, **Final Cut Pro**, or **Adobe Premiere Pro** shouldn't cost $50–$100 for closed-source converters.
2. **Real `git diff` for Video Timelines**: AI video pipelines (`HotClip`, `ClipForge`, `Dramake`, Claude Code scripts) and human editors revise timelines constantly — yet until now there was **zero way** to run `git diff` on two timelines (even across *different* NLE formats!) to see exactly which cuts, trims, speed ramps, audio levels, or captions changed.
3. **Zero silent data loss**: Proprietary CapCut beauty filters, stickers, and format-specific constraints are automatically converted by the **Conversion Fidelity Doctor** into **named, timecoded NLE Timeline Markers** (`[CutBridge] Downgraded capcut filter: Soft Glow Pro`) right inside DaVinci Resolve / Premiere / FCP.
4. **Exact Rational Frame Math (`BigInt num/den`)**: Zero IEEE 754 floating-point drift across `23.976` (`24000/1001`), `29.97` (`30000/1001` DF/NDF), `59.94` (`60000/1001`), `24`, `25`, `30`, `50`, and `60` fps timelines. Pure TypeScript, **zero native addons**.

---

## Visual Studio & Cross-Format Diff

### Local Visual Timeline Inspector, Fidelity Doctor & 1-Click Converter (`cutbridge ui`)
<p align="center">
  <img src="docs/assets/timeline-inspector.png" alt="CutBridge Studio — Multi-track timeline inspector, Conversion Fidelity Doctor, and 1-click NLE export" width="100%" />
</p>

### Visual Timeline `git diff` (`cutbridge diff capcut-draft/ resolve-v2.fcpxml --html diff.html`)
<p align="center">
  <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">
    <img src="docs/assets/timeline-diff.png" alt="CutBridge Visual Timeline Diff comparing a CapCut draft against an edited DaVinci Resolve FCPXML" width="100%" />
  </a>
</p>
<p align="center"><sub>▶ <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">Open the live interactive Visual Diff Demo in your browser</a> (zero CDN, 100% self-contained HTML)</sub></p>

---

## Quick Start — Escape CapCut Pro in 3 Seconds

```bash
# 1. Auto-discover local macOS / Windows CapCut & 剪映 Desktop drafts
npx cutbridge scan

# 2. Convert a CapCut / 剪映 draft directly to DaVinci Resolve / Final Cut Pro (FCPXML v1.10)
npx cutbridge convert ./examples/sample-capcut-draft --to fcpxml -o ./resolve.fcpxml

# 3. Convert to Adobe Premiere Pro (FCP7 xmeml v4) & auto-relink local footage
npx cutbridge convert ./examples/sample-capcut-draft --to premiere -o ./premiere.xml --relink ./footage

# 4. Run cross-format `git diff` between a CapCut draft and an edited DaVinci Resolve timeline
npx cutbridge diff ./examples/sample-capcut-draft ./examples/sample-edited.fcpxml --html ./diff.html

# 5. Extract clean SRT / WebVTT captions from ANY timeline
npx cutbridge subtitles ./examples/sample-capcut-draft -o ./captions.srt

# 6. Launch the local zero-dependency Visual Inspector & Converter Web UI (http://127.0.0.1:7878)
npx cutbridge ui
```

> Or install directly from the latest GitHub Release tarball without cloning:
> ```bash
> npx -y https://github.com/xixihhhh/cutbridge/releases/download/v0.1.0/cutbridge-0.1.0.tgz --help
> ```

---

## Supported Format Matrix (100% Bidirectional)

| Format | CLI Flag (`--to` / `--from`) | Read | Write | Multi-Track V/A | Speed Ramps | Subtitles | Markers & Downgrade Notes |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **CapCut / 剪映 Desktop** (`draft_content.json` + `draft_meta_info.json`) | `capcut` / `jianying` | ✅ (+ encrypted detection) | ✅ (5.9+ plaintext) | ✅ | ✅ | ✅ (Rich-Text JSON) | ✅ (`time_marks`) |
| **DaVinci Resolve & Final Cut Pro** (`FCPXML v1.10`) | `fcpxml` / `resolve` / `fcp` | ✅ | ✅ | ✅ (Connected lanes) | ✅ (`<timeMap>`) | ✅ (`<title>`) | ✅ (`<marker>`) |
| **Adobe Premiere Pro & Resolve** (`FCP7 xmeml v4`) | `xmeml` / `premiere` / `fcp7` | ✅ | ✅ | ✅ | ✅ (`timeremap`) | ✅ (`generatoritem`) | ✅ (`<marker>`) |
| **OpenTimelineIO** (`.otio` JSON) | `otio` | ✅ | ✅ | ✅ | ✅ (`LinearTimeWarp.1`) | ✅ | ✅ (`Marker.1`) |
| **CMX 3600 EDL** (`.edl`) | `edl` | ✅ | ✅ | V1 + A1 (+ markers) | ✅ (`M2`) | Sidecar SRT | ✅ (Resolve `\|C:\|M:`) |
| **`shot-manifest.json` v1.0** (AI Video Interchange) | `manifest` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ (`metadata.cutbridge`) |
| **SRT / WebVTT Subtitles** (`.srt` / `.vtt`) | `srt` / `vtt` | ✅ | ✅ | Subtitle track | — | ✅ | — |

---

## How CutBridge Compares

| Feature | **CutBridge (MIT)** | `pyJianYingDraft` | OpenTimelineIO (`otio`) | Paid Converters (TimelineHop / SendToX) |
|---|---|---|---|---|
| **Price & License** | **Free forever (MIT)** | Open source (Python) | Open source (Apache-2.0) | $50–$100+ closed-source |
| **Bidirectional CapCut ↔ Resolve / Premiere / OTIO / EDL** | **All 6 NLEs + SRT/VTT** | Jianying generation only | No CapCut/Jianying support | Usually 1-way or 2 formats |
| **Cross-Format Visual `git diff` (CLI + HTML)** | **Built-in** | ❌ | ❌ | ❌ |
| **Fidelity Doctor + Auto-Downgrade Markers** | **Green/Yellow/Red + NLE markers** | ❌ | ❌ | Limited / silent drops |
| **Media Relinker (`--relink`) & TC Offset Fix (`--tc-offset`)** | **Built-in** | ❌ | Manual scripts | Partial |
| **Local Visual Web Inspector (`cutbridge ui`)** | **Zero-dep built-in** | ❌ | C++/Qt `otioview` | Desktop app only |
| **AI Agent Ready (`shot-manifest.json` v1.0 + 5-Tool MCP)** | **Built-in** | ❌ | ❌ | ❌ |
| **Install Footprint** | **Pure TS/ESM · 0 native addons** | Python | C++ build / Python wheels | macOS-only installer |

---

## Built-in Stdio MCP Server (`cutbridge mcp`)

Give **Claude Code**, **OpenAI Codex CLI**, **Cursor**, or **Claude Desktop** 5 deterministic NLE timeline tools — all running 100% locally:

```bash
# Claude Code
claude mcp add cutbridge -- npx -y https://github.com/xixihhhh/cutbridge/releases/download/v0.1.0/cutbridge-0.1.0.tgz mcp

# Codex CLI
codex mcp add cutbridge -- npx -y https://github.com/xixihhhh/cutbridge/releases/download/v0.1.0/cutbridge-0.1.0.tgz mcp
```

| MCP Tool | What It Does |
|---|---|
| `inspect_timeline` | Parse any NLE file or CapCut draft folder, returning tracks, clips, exact rational fps, markers, and Fidelity Doctor audit. |
| `convert_timeline` | Bidirectional conversion across all 8 formats with automatic `[CutBridge]` downgrade markers, media relinking, and TC offset repair. |
| `diff_timelines` | Cross-format semantic diff between any two timelines (+ optional self-contained HTML visual diff export). |
| `extract_subtitles` | Extract SRT or WebVTT captions from any timeline format. |
| `scan_local_drafts` | Auto-discover local macOS/Windows CapCut & Jianying drafts and detect encrypted vs plaintext status. |

---

## Programmatic TypeScript API

```ts
import {
  readTimelineFile,
  convertTimeline,
  diffTimelines,
  renderDiffHtml,
  writeSerializedOutput,
} from "cutbridge";

const { ir: capcutIr } = readTimelineFile("./examples/sample-capcut-draft");
const converted = convertTimeline(capcutIr, {
  to: "fcpxml",
  relinkDir: "./footage",
  tcOffset: "+01:00:00:00",
  injectDowngradeMarkers: true,
});

console.log(`Fidelity: ${converted.report.score}/100 (${converted.report.grade})`);
await writeSerializedOutput(converted.output, "./resolve-timeline.fcpxml");

const { ir: editedIr } = readTimelineFile("./examples/sample-edited.fcpxml");
const diff = diffTimelines(capcutIr, editedIr);
const html = renderDiffHtml(diff);
```

---

## Encrypted CapCut / 剪映 6.x+ Drafts Note

Newer desktop builds of CapCut / Jianying 6.x+ encrypt `draft_content.json` on disk. CutBridge detects encrypted files immediately (never crashes with cryptic JSON errors) and:
1. Automatically checks the draft folder for plaintext fallbacks (`template.json`, `draft_content.json.bak`, `draft_info.json`).
2. Reports clear recovery steps via `cutbridge scan` and `EncryptedCapCutDraftError`.
3. Always **writes** plaintext 5.9-compatible drafts (`draft_content.json` + `draft_meta_info.json`), which CapCut / Jianying 6/7+ still open natively!

---

## Part of the Open AI Video Suite

```
HotClip (Clip) ──┐                                    ┌──► DaVinci Resolve / FCP (FCPXML v1.10)
ClipForge (UGC) ─┼──► shot-manifest.json v1.0 ──► CutBridge ──► Adobe Premiere Pro (xmeml v4)
Dramake (Drama) ─┘          ▲         │               ├──► CapCut / 剪映 Desktop Draft
                            └─────────┴── git diff ───┴──► OpenTimelineIO / CMX3600 EDL / SRT
```

- **[Open AI Video Suite Hub](https://xixihhhh.github.io/)** — Full local-first AI video workflow overview
- **[HotClip](https://github.com/xixihhhh/hotclip)** — Local AI clipper turning long videos, livestreams & podcasts into viral shorts
- **[ClipForge](https://github.com/xixihhhh/clipforge)** — Local AI e-commerce & UGC short-video factory
- **[Dramake (`ai-short-drama-skill`)](https://github.com/xixihhhh/ai-short-drama-skill)** — Open-source AI short-drama director skill

---

## Development

```bash
git clone https://github.com/xixihhhh/cutbridge.git
cd cutbridge
npm install
npm run typecheck
npm run build
npm test
```

## License

[MIT](LICENSE) © 2026 [xixihhhh](https://github.com/xixihhhh)
