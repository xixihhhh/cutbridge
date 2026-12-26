# Changelog

All notable changes to **CutBridge** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security & Maintenance
- Upgraded `vitest` to `^5.1.2` and refreshed `package-lock.json` to eliminate critical/high dependency advisories (`npm audit --audit-level=high` clean).
- Added `.github/workflows/security.yml` for continuous `npm audit --audit-level=high` scanning alongside weekly Dependabot updates.
- Standardized zero-404 `--package ... cutbridge mcp` commands in `skills/cutbridge/SKILL.md` and audited `docs/` for zero bare `npx cutbridge` commands.
- Added `CHANGELOG.md` and branded `docs/404.html`.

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

[Unreleased]: https://github.com/xixihhhh/cutbridge/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.2.0
