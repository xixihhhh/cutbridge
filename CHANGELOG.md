# Changelog

All notable changes to **CutBridge** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.9.1] - 2027-01-02

- **Full MCP 2026 Tool Annotations (16/16 tools)**: Added `annotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) to every tool in `CUTBRIDGE_MCP_TOOLS` and enforced explicit boolean-hint assertions in unit and stdio MCP tests.
- **Claude Plugin Directory Readiness**: Added `.claude-plugin/plugin.json` with a bespoke 512×512 PNG brand icon (`.claude-plugin/icon.png`) and removed unknown `metadata` fields from `.claude-plugin/marketplace.json` so `claude plugin validate --strict .` passes cleanly with 0 `ICON_MISSING`.

## [0.9.0] - 2027-01-01

- **Open Agent Non-Destructive Timeline Editing Protocol (`cutbridge.timeline-patch.v1`)**:
  - Added JSON Schema (`spec/timeline-patch/v1/schema.json`), pure rational-frame patch engine (`src/core/timeline-patch.ts`), CLI command `cutbridge patch <input> --patch <patch.json> [--to otio|fcpxml|xmeml|capcut|manifest] [--out <file>] [--inverse-out <undo.json>] [--dry-run] [--json]`, and MCP tools #14 (`preview_timeline_patch`) & #15 (`apply_timeline_patch`).
  - Supports 5 atomic non-destructive operations with 0-frame rational drift and automatic exact reversible `inversePatch` generation (`apply(inverse(apply(T))) === T`): `ripple_delete`, `split_at`, `replace_shot` (`fit: "keep-duration" | "ripple"`), `attach_dub_track` (RevCut timecode & channel metadata compatible), and `apply_qc_fix` (direct ClipForge `video-qc` finding translation).
- **Shot Provenance & AI Compliance Verification (`cutbridge verify-provenance` & MCP #16 `verify_provenance`)**:
  - Added `src/core/provenance.ts` + `src/core/provenance-fs.ts` supporting `clipforge.provenance.v1`, `nodereel.provenance.v1`, and generic C2PA-style provenance JSON (`active_manifest` / `manifests` / `assertions`).
  - Verifies clip coverage, 5 normalized model license tiers (`commercial-api`, `open-weights-apache2`, `open-weights-community`, `local-original`, `unknown`), SHA-256 canonical record/document/timeline/file integrity, and multi-platform AI disclosure checklists with explicit red/yellow/green grades and `--fail-on-red` non-zero CI gating.
- **Upgraded Zero-Upload Browser Kernel & Interactive Multi-Track Workbench (`docs/inspector.html`)**:
  - Rebuilt zero-Node `docs/assets/cutbridge-browser.js` exporting `applyTimelinePatch`, `previewTimelinePatch`, `verifyProvenance`, and byte-exact pure-JS SHA-256.
  - Added interactive selectable multi-track color-block timeline, Agent Patch v1 Lab (1-click `split_at`, `ripple_delete`, `replace_shot`, `attach_dub_track`, `apply_qc_fix`, frame-exact `Undo` via `inversePatch`, and local multi-format export), and Provenance Compliance tab — 100% client-side with 0 bytes uploaded.
- Kept `@xixihhhh/cutbridge` at `0` external runtime dependencies (`dependencies: {}`) and left all 88 `conformance/corpus/` inputs and default `convert` honesty matrix untouched (independently re-verified with Python `opentimelineio 0.18.1`).

## [0.8.0] - 2026-12-30

- Add a zero-upload bilingual browser timeline inspector and repair workbench (`docs/inspector.html`) powered by a pure browser bundle (`docs/assets/cutbridge-browser.js`, zero Node built-ins, 100% client-side execution) supporting drag-and-drop `.otio`, `.fcpxml`, `.xml`, `.edl`, CapCut `draft_content.json` and `.shot-manifest.json`, 9 built-in authentic corpus cases, real-time before/after diff preview, and 1-click local export (`.otio`, `.fcpxml`, `.xml`, `draft_content.json`, `.shot-manifest.json`, Fix Markers CSV, and JSON report).
- Add an explicit opt-in engineering repair pipeline (`src/core/repair.ts`, CLI `cutbridge repair`, and MCP tool #13 `repair_timeline`) while keeping default `convert` and all 88 `conformance/corpus/` inputs completely untouched and honest:
  - `--flatten-nests`: parses and flattens FCP7 XML nested `<sequence>` elements (including `fcp7-nest` and multi-level nests) with exact parent/child source TC arithmetic and compound audit markers.
  - `--split-caption-lanes`: deterministically splits overlapping bilingual or multi-speaker captions (`dual-overlap`, `speaker-overlap`) into conflict-free `S1`/`S2`/`Sn` subtitle tracks with zero timing loss.
  - `--fix-sync`: deterministically corrects ±80ms audio/video sync offsets (`mic-late`, `mic-early`, respecting editor locks) and generates wrong-mic swap repair plans (`mic-swap`) with review markers.
  - `--disambiguate-relink`: scores multi-card (`same-take`) and proxy-vs-master (`same-stem`) candidates across duration, fps, codec/container, timecode/resolution and path fingerprints to output a deterministic preferred mapping plus a manual confirmation checklist.
  - `--all-safe` and `--report-json [file]` for auditable end-to-end repair runs.
- Independently verified all 8 repaired corpus outputs with Python `opentimelineio 0.18.1` and kept `@xixihhhh/cutbridge` at zero external runtime dependencies.

## [0.7.1] - 2026-12-30

- Preserve OTIO opening and closing handles, asymmetric transition offsets and trailing gaps across sequence formats. The 50-frame tail clips keep their full 59- and 67-frame sequences.
- Apply nested OTIO source windows, flatten simple FCPXML referenced storylines and export concurrent captions on parallel OTIO tracks. Keep warnings for grouping loss and input overlaps.
- Recheck the same 88 inputs with Python OTIO 0.18.1 and XML. Failures fell from 19 to 14 and independent duration differences from three to zero. The 11 input rejections remain unchanged.
- Add canonical links across the published HTML pages and a Chinese version of the interactive timeline diff.

## [0.7.0] - 2026-12-28

- Add `cutbridge conformance run` with 88 offline inputs, five target adapters, signed frame deltas, per-target review CSVs and optional strict exits. Results retain all 19 failing cases and 11 expected boundary rejections.
- Publish a [bilingual matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html) and independent OTIO 0.18.1 and XML observations. Add an anonymized editor test form. Commercial imports remain unverified.
- Read FCP7 sequence timecode and write the corresponding frame number. Reject invalid sequence labels and unsafe OTIO and FCPXML times.

## [0.6.1] - 2026-12-28

- Timeline inspection reports `mediaChecked`. Use `--check-media --fail-on-red` on trusted files to block missing local media and red fidelity results. Relative paths resolve beside the timeline. Strict lint still blocks warnings.
- Use `--example hotclip|capcut|fcpxml` with inspect, convert or lint outside the repository.
- Published a [reproducible OTIO baseline](https://xixihhhh.github.io/cutbridge/otio-benchmark.html) for all 13 pinned ASWF fixtures and four start timecodes.
- The release archive uses the package name `@xixihhhh/cutbridge` and omits source maps. Update ESM imports to the scoped name. The binary remains `cutbridge`.

## [0.6.0] - 2026-12-27

- Review per-cut offsets, microphone substitutions, coverage, reference digests and editor locks in a standalone HTML report.
- Write Resolve EDL marker events, Final Cut gap markers or CapCut time marks. Preserve multi-channel CMX edits and timecode origins.
- Use bounded local media probes in the CLI and MCP inspector to spot variable cadence, mixed frame rates, color tags and sample rates.

## [0.5.0] - 2026-12-27

- Preflight batch output collisions with `doctor --plan`. Use unique output files, exclusive creation and on-disk read-back. Stop on ambiguous relinks and accept explicit digest-bound choices.
- Read and write Final Cut `.fcpxmld` bundles, preserve voiceover track identity and export YouTube or Bilibili chapters from markers or clips.
- Check actual exported audio and optional picture per cut with `verify-sync` and the read-only MCP tool `verify_sync`. Keep uncertain, repeated or missing evidence under review.
- Preserve one logical utterance across multiple shots. Add visual, dialogue and loss schemas, 16 conformance cases and an offline composite Action.
- Build with Node 22.18+ or 24.11+ and tsup 9. The distributed CLI still targets Node 20.

## [0.4.0] - 2026-12-27

### Fixed

- CapCut plaintext drafts retain native effect materials, references and standalone sticker placement. Four round trips of the bundled draft each kept one marker and two effects.
- OTIO emits `Marker.2` and `Clip.2`. The official Python OpenTimelineIO 0.18.1 reader verifies the 24-second sample and 5-second 2× edit. Reverse tests cover alternate references, freeze frames, timecode and asymmetric offsets. Nested stacks are flattened with a warning.
- Shot manifests retain primary images, source fields, producer extensions, metadata and both edited-time HotClip captions. New manifests default to `cutbridge`. Existing producer names are preserved.
- Independent XML animation channels are sampled at the union of their timestamps. Diff detects same-count edits and speed points. Ripple splits sample linear and hold boundaries and warn on unsupported curve interpolation.

### Changed

- Fidelity Doctor checks serialized output and source import warnings, identifies specific losses and scores affected categories. See the [read/write limitations](README.md#compatibility-by-direction).
- Conform preserves native media properties and reports actual drift and the worst boundary. Ten 60 fps one-frame cuts converted to 24 fps shift by 250 ms when preserving every cut. `--strict` or MCP `strict: true` refuses excessive shift or broken sync before export.

## [0.3.0] - 2026-12-26

### Added
- **Exact Rational Frame-Rate Conform Engine (`cutbridge conform <in> --fps 24|25|29.97|30|50|60 -o <out>`)**:
  - Precisely re-times every clip start/duration/in/out, keyframe timestamp (anchored in absolute timeline time), speed point, transition duration, audio fade, clip/timeline marker, subtitle cue, asset duration/fps, and sequence start timecode across integer and NTSC rational timebases (`1001/24000s`, `1001/30000s`, `1001/60000s`, CapCut microseconds, Premiere frames) with frame-grid quantization. See the 0.4.0 correction for dense cuts.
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

[Unreleased]: https://github.com/xixihhhh/cutbridge/compare/v0.9.0...HEAD
[0.9.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.9.0
[0.8.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.8.0
[0.7.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.7.0
[0.6.1]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.6.1
[0.6.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.6.0
[0.5.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.5.0
[0.4.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.4.0
[0.3.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.3.0
[0.2.0]: https://github.com/xixihhhh/cutbridge/releases/tag/v0.2.0
