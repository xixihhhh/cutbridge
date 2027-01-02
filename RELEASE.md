# CutBridge v0.9.0

[Open the Zero-Upload Browser Workbench](https://xixihhhh.github.io/cutbridge/inspector.html) · [中文多轨时间线演练台](https://xixihhhh.github.io/cutbridge/inspector.html?lang=zh) · [Explore the 88-case matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html)

CutBridge v0.9.0 introduces the **Open Agent Non-Destructive Timeline Editing Protocol (`cutbridge.timeline-patch.v1`)**, **Shot Provenance & AI Compliance Verification (`cutbridge verify-provenance`)**, an expanded **16-tool local stdio MCP server**, and an upgraded **100% zero-upload interactive multi-track timeline & Agent Patch Lab** (`docs/inspector.html`), while keeping `dependencies: {}` (0 runtime npm dependencies) and leaving all 88 `conformance/corpus/` inputs and the honest default `convert` matrix completely untouched.

## What's New in v0.9.0

1. **Open Agent Non-Destructive Timeline Editing Protocol (`cutbridge.timeline-patch.v1`)**
   - Standardized JSON Schema (`spec/timeline-patch/v1/schema.json`) interoperable with ClipForge `v0.20.0` and RevCut, powered by exact rational-frame arithmetic (`src/core/timeline-patch.ts`, 0-frame drift).
   - Five atomic non-destructive edit operations, each emitting a valid, frame-exact reversible `inversePatch` (`apply(inverse(apply(T))) === T`):
     1. `ripple_delete` — Ripple-delete by clip ID or rational frame/second interval, seamlessly shifting downstream video, audio, subtitles, and markers.
     2. `split_at` — Split at an exact frame/timecode while keeping left/right `sourceIn`/`sourceOut` strictly contiguous.
     3. `replace_shot` — Replace target shot media path/name with `fit: "keep-duration" | "ripple"`.
     4. `attach_dub_track` — Attach independent multi-language dub tracks (compatible with RevCut timecodes and channel metadata).
     5. `apply_qc_fix` — Consume ClipForge `video-qc` findings (e.g. tail freeze / black frames) and translate them deterministically into clean trim operations.
   - New CLI `cutbridge patch <input> --patch <patch.json> [--to otio|fcpxml|xmeml|capcut|manifest] [--out <file>] [--inverse-out <undo.json>] [--dry-run] [--json]` and MCP tools #14 (`preview_timeline_patch`) & #15 (`apply_timeline_patch`). Patched `.otio` outputs are independently verified readable by Python `opentimelineio 0.18.1`.

2. **Shot Provenance & AI Compliance Verification (`cutbridge verify-provenance` + MCP #16 `verify_provenance`)**
   - Cross-verifies `clipforge.provenance.v1`, `nodereel.provenance.v1`, and generic C2PA-style provenance JSON against timeline clips.
   - Audits media clip coverage, 5 normalized model license tiers (`commercial-api`, `open-weights-apache2`, `open-weights-community`, `local-original`, `unknown`), SHA-256 record/document/timeline/local-file integrity, and multi-platform AI disclosure checklists (YouTube, TikTok, Douyin, Bilibili, Xiaohongshu) with red/yellow/green verdicts and `--fail-on-red` CI gating.

3. **Upgraded Zero-Upload Browser Kernel & Multi-Track Agent Patch Lab (`docs/inspector.html`)**
   - Rebuilt zero-Node `docs/assets/cutbridge-browser.js` exporting `applyTimelinePatch`, `previewTimelinePatch`, and `verifyProvenance` with byte-exact pure-JS SHA-256 parity.
   - Interactive selectable multi-track color-block timeline + Agent Patch Lab (1-click `split_at`, `ripple_delete`, `replace_shot`, `attach_dub_track`, `apply_qc_fix`, reversible `Undo` via `inversePatch`, and local export to OTIO/FCPXML/xmeml/CapCut/Manifest) + Provenance Compliance panel — 0 bytes uploaded.

## Honest 88-Case Matrix (Unchanged Default `convert`)

The 88 original corpus inputs and default `convert` honesty baseline remain untouched: **12 Pass, 51 Degraded, 11 Rejected, 14 Fail**, with **0** independent reader duration differences across 77 Python OTIO 0.18.1 reads and 154 XML sequence headers. Premiere Pro, DaVinci Resolve and Final Cut Pro remain **Unverified in Commercial NLE**.

## Install & Verify

Use Node.js 20+ in an empty directory. Verify the attached SHA-256 checksum before installing.

```sh
npm install --ignore-scripts --no-audit --no-fund https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz
./node_modules/.bin/cutbridge --version
./node_modules/.bin/cutbridge patch ./resolve.fcpxml --patch ./edit.patch.json --to otio --out ./patched.otio --inverse-out ./undo.patch.json --json
./node_modules/.bin/cutbridge verify-provenance ./resolve.fcpxml --provenance ./provenance.json --fail-on-red --json
./node_modules/.bin/cutbridge conformance run --output replay
```

The attached GitHub tarball installs as `@xixihhhh/cutbridge` with **zero runtime npm dependencies** (`dependencies: {}`). It includes the CLI, ESM library, type declarations, 16 MCP tools, `cutbridge.timeline-patch.v1` JSON Schema, examples and both benchmark suites.
