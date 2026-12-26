---
name: cutbridge
version: 0.1.0
description: Bidirectional NLE timeline converter, Fidelity Doctor, Media Relinker, and cross-format visual `git diff` tool (`capcut`/`jianying`, DaVinci Resolve & Final Cut Pro `fcpxml` v1.10, Adobe Premiere Pro `xmeml` v4, OpenTimelineIO `.otio`, CMX 3600 `.edl`, `shot-manifest.json` v1.0, and SRT/VTT subtitles) with a 5-tool local stdio MCP server (`cutbridge mcp`). Use when converting CapCut/剪映 drafts to Resolve/Premiere/FCP, auditing timeline conversion compatibility, fixing broken NLE media paths or timecode offsets, extracting SRT/VTT captions from NLE projects, or running `git diff` across two video timelines.
---

# CutBridge v0.1.0 — Pandoc + `git diff` for Video Timelines

CutBridge (MIT, pure TypeScript, zero native addons) converts video timelines bidirectionally across 6 NLE formats + SRT/VTT subtitles, audits conversion fidelity with automatic `[CutBridge]` downgrade markers, repairs broken media links & timecode offsets, and computes cross-format visual `git diff` reports — 100% locally.

## Quick Setup (Zero-Clone MCP)

```bash
# Claude Code
claude mcp add cutbridge -- npx -y https://github.com/xixihhhh/cutbridge/releases/download/v0.1.0/cutbridge-0.1.0.tgz mcp

# OpenAI Codex CLI
codex mcp add cutbridge -- npx -y https://github.com/xixihhhh/cutbridge/releases/download/v0.1.0/cutbridge-0.1.0.tgz mcp
```

## 5 Composable MCP Tools

1. **`inspect_timeline`** — Parse any timeline file or CapCut/Jianying draft folder (`inputPath` or raw `content`) and return tracks, clips, exact rational frame rate, duration timecode, subtitle/marker counts, and a Conversion Fidelity Doctor audit against `targetFormat`.
2. **`convert_timeline`** — Convert bidirectionally (`capcut`, `fcpxml`, `xmeml`, `otio`, `edl`, `manifest`, `srt`, `vtt`), inject timecoded `[CutBridge]` downgrade markers for proprietary effects, optionally relink media (`relinkDir`) and apply timecode offsets (`tcOffset`).
3. **`diff_timelines`** — Semantic cross-format `git diff` between any two timelines (`oldPath`, `newPath`) with optional self-contained visual HTML report (`htmlOutputPath`).
4. **`extract_subtitles`** — Extract clean `.srt` or `.vtt` subtitles from any supported NLE timeline.
5. **`scan_local_drafts`** — Auto-discover local macOS/Windows CapCut & Jianying Desktop draft directories and report plaintext vs encrypted (`template.json` fallback) status.

## CLI Cheat Sheet

```bash
cutbridge scan
cutbridge inspect ./my-capcut-draft --to fcpxml
cutbridge convert ./my-capcut-draft --to fcpxml -o ./resolve.fcpxml --relink ./footage
cutbridge convert ./resolve.fcpxml --to premiere -o ./premiere.xml --tc-offset +01:00:00:00
cutbridge diff ./draft-v1 ./edited-resolve.fcpxml --html ./diff.html
cutbridge subtitles ./my-capcut-draft -o ./captions.srt
cutbridge ui --port 7878
```

## Operational Guardrails

- **Always run `inspect_timeline` or surface the `fidelityReport`** returned by `convert_timeline` so the user sees any yellow downgraded proprietary effects or red missing media paths.
- **Never silently overwrite an existing CapCut/Jianying draft folder** — always write converted CapCut drafts to a new output directory.
- **Encrypted CapCut 6.x+ drafts**: If `scan_local_drafts` reports `encrypted` without a `template.json` fallback, share the actionable recovery guidance rather than fabricating timeline JSON.
- **Cross-repo handoffs**: `manifest` (`shot-manifest.json` v1.0) connects directly with `xixihhhh/hotclip`, `xixihhhh/clipforge`, and `xixihhhh/ai-short-drama-skill`.
