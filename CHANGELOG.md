# Changelog

All notable changes to **CutBridge** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.0] - 2026-12-26

### Added
- **Exact Rational Frame-Rate Conform Engine (`cutbridge conform <in> --fps 24|25|29.97|30|50|60 -o <out>`)**:
  - Precisely re-times every clip start/duration/in/out, keyframe timestamp (anchored in absolute timeline time), speed point, transition duration, audio fade, clip/timeline marker, subtitle cue, asset duration/fps, and sequence start timecode across integer and NTSC rational timebases (`1001/24000s`, `1001/30000s`, `1001/60000s`, CapCut microseconds, Premiere frames) with exact frame-grid quantization and `0.00ms` A/V drift.
  - Auto-detects output format from `-o` extension (or explicit `--to`), updates sequence/project fps metadata properly across FCPXML, Premiere xmeml, CapCut, OTIO, EDL, and `shot-manifest.json`, and emits structured `--json` drift diagnostics.
- **Frame-Accurate Multi-Track Timeline Ripple Edit (`cutbridge ripple <in> --at <sec> --delta <+sec|-sec> -o <out>`)**:
  - Performs gap insertion (`--delta +sec`) and ripple deletion (`--delta -sec` over `[at, at+|delta|]`) across video, overlay, audio, voiceover, BGM, subtitle, and marker tracks in lockstep.
  - Handles untouched earlier clips, cleanly shifted downstream clips, razor-split or trimmed spanning clips (preserving speed-scaled source ranges, keyframes, fades & transitions), full-coverage deletion, and `>= 0` clamping without negative timestamps or durations.
- **11-Tool Native Stdio MCP Server (`cutbridge mcp`)**:
  - Added `conform_timeline` and `ripple_timeline` with strict schema/input validation and structured JSON outputs.
- **Transition Round-Trip Fidelity**:
  - Added `<transition>` serialization in FCPXML v1.10 and `<transitionitem>` parse/serialize in Premiere xmeml v4 so conformed transition durations round-trip across all major NLE formats.
- **Homebrew Distribution**:
  - Added `brew install xixihhhh/tap/cutbridge` alongside zero-clone `v0.3.0` tarball install instructions across all docs.

### Fixed
- Fixed `cutbridge --version` flag precedence so running `cutbridge --version` prints `0.3.0` directly instead of help text.
- Fixed CLI argument parser (`parseArgv`) so negative numeric option values such as `--delta -3.5` and `--tc-offset -2.5s` parse cleanly without requiring `=`.

### Security & Maintenance
- Upgraded `vitest` to `^5.1.2` and refreshed `package-lock.json` (`npm audit --audit-level=high` clean with 0 vulnerabilities).
- Added `.github/workflows/security.yml` for continuous `npm audit --audit-level=high` scanning alongside weekly Dependabot updates.
- Standardized zero-404 `--package ... cutbridge mcp` commands across `skills/cutbridge/SKILL.md`, `README*.md`, `docs/`, and plugin manifests.

## [0.2.0] - 2026-12-26

### Added
- **Pre-Delivery NLE Linter** (`cutbridge lint`): detects 1–3 frame flash gaps, same-track overlaps, out-of-bounds source trims, frame-rate mismatches, muted master tracks, offline media paths, and fast/flash subtitles (`>25 CPS`, `<0.6s`).
- **Keyframes, Crops, Audio Fades & DaVinci Resolve Reel Names**: preserves transform/opacity keyframes, crops, audio fade-in/out ramps, and synthesizes deterministic Resolve Reel Names across round-trip conversions.
- **Programmatic Transform, Concat & Batch Pipelines** (`cutbridge transform`, `cutbridge concat`, `cutbridge batch`): conform FPS, reframe `16:9 → 9:16` (`fill` / `letterbox`), ripple-delete gaps, filter tracks, concatenate multi-part timelines, and batch-convert draft directories with linting.
- **Styled Subtitle Injection & Resolve Marker CSV** (`cutbridge inject-subs`, `cutbridge markers export|import`): full SRT, VTT, and styled ASS subtitle round-tripping plus DaVinci Resolve Marker CSV import/export.
- **Cinema Grading Suite Web Studio & 9-Tool Local Stdio MCP Server**: upgraded interactive inspector/diff UI (`cutbridge ui`) and expanded MCP tools (`lint_timeline`, `transform_timeline`, `concat_timelines`, `inject_subtitles`, and more).
- Live Cinema Grading Suite `demo.gif`, SEO/AI discovery kit (`docs/robots.txt`, `docs/sitemap.xml`, `docs/llms.txt`), and zero-404 release tarball install commands.

## [0.1.0] - 2026-12-26

### Added
- Initial release of CutBridge (MIT, pure TypeScript, zero native addons): bidirectional NLE timeline converter across CapCut/Jianying drafts, DaVinci Resolve / Final Cut Pro FCPXML v1.10, Adobe Premiere Pro xmeml v4, OpenTimelineIO (`.otio`), CMX 3600 EDL, `shot-manifest.json` v1.0, and SRT/VTT/ASS subtitles.
- Conversion Fidelity Doctor with timecoded `[CutBridge]` downgrade markers, Media Relinker (`--relink`), local CapCut/Jianying draft auto-scanner (`cutbridge scan`), cross-format visual `git diff` engine (`cutbridge diff --html`), interactive Web Studio, and local stdio MCP server.

[Unreleased]: https://github.com/xixihhhh/cutbridge/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.3.0
[0.2.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.2.0
