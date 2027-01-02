<!-- Open AI Video Suite · CutBridge -->
<div align="center">

**Open AI Video Suite**: [Hub](https://xixihhhh.github.io/) · **CutBridge (NLE Bridge, Linter & Diff)** · [HotClip (AI Clipper)](https://github.com/xixihhhh/hotclip) · [ClipForge (Commerce Video Factory)](https://github.com/xixihhhh/clipforge) · [Dramake (Short-Drama Director)](https://github.com/xixihhhh/ai-short-drama-skill)

<a href="https://xixihhhh.github.io/cutbridge/">
  <img src="docs/assets/social-preview.png" alt="CutBridge v0.9.0 — Pandoc + git diff + Timeline Patch v1 + Provenance Verification + Opt-In Repair for Video Timelines" width="100%" />
</a>

# CutBridge

**[Zero-Upload Multi-Track Timeline, Agent Patch Lab &amp; Provenance Verifier](https://xixihhhh.github.io/cutbridge/inspector.html)** · **[Explore the 88-case NLE compatibility matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html)** · [Raw JSON](https://xixihhhh.github.io/cutbridge/conformance-matrix.json) · [Submit an anonymized handoff](https://github.com/xixihhhh/cutbridge/issues/new?template=nle-conformance-case.yml)

**Convert, patch non-destructively, verify provenance, repair, compare and lint video timelines locally. See which edits survived the export.**

[English](README.md) | [简体中文](README.zh-CN.md)

[Website](https://xixihhhh.github.io/cutbridge/) · [Zero-Upload Workbench](https://xixihhhh.github.io/cutbridge/inspector.html) · [OTIO benchmark · 13 samples](https://xixihhhh.github.io/cutbridge/otio-benchmark.html) · [Live Interactive Diff Demo](https://xixihhhh.github.io/cutbridge/demo-diff.html) · [Agent Skill](skills/cutbridge/SKILL.md) · [Security](SECURITY.md) · [Discussions](https://github.com/xixihhhh/cutbridge/discussions)

<p>
  <a href="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml"><img src="https://github.com/xixihhhh/cutbridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/xixihhhh/cutbridge/releases/latest"><img src="https://img.shields.io/github/v/release/xixihhhh/cutbridge?color=F97316&labelColor=16161A" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-3A9E78?labelColor=16161A" alt="Node 20+" />
  <img src="https://img.shields.io/badge/native%20addons-0-27272A?labelColor=16161A" alt="Zero Native Addons" />
  <img src="https://img.shields.io/badge/MCP%20tools-16-F97316?labelColor=16161A" alt="16 MCP Tools" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3F3F46?labelColor=16161A" alt="MIT License" /></a>
</p>

</div>

---

## Replay 88 timelines offline

The [corpus](conformance/README.md) is separate from the 13 ASWF fixtures. It measures 77 readable timelines across OTIO, FCPXML, FCP7 XML, CapCut and Shot Manifest, plus 11 rejected inputs. Counting each case once at its worst outcome gives **12 Pass, 51 Degraded, 11 Rejected and 14 Fail**. A cut can shift even when total duration matches.

```sh
# Install once in an empty directory if CutBridge is not already on PATH.
npm install --ignore-scripts --no-audit --no-fund https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz
./node_modules/.bin/cutbridge conformance run --json
```

With the CLI on PATH, narrow the replay to a case or write all exports.

```sh
cutbridge conformance run
cutbridge conformance run --json --output ./replay
cutbridge conformance run --case head-dissolve --to otio --json
```

Use a new or empty output directory. Inspect each exported timeline, the measured frame deltas and the per-target Fix CSV. The default exit code tracks execution errors. Add `--strict` to also block measured failures. The full adversarial set deliberately contains red cases. [Run from an empty directory](#run-v090-from-an-empty-directory) with the GitHub archive and use `./node_modules/.bin/cutbridge` after a local installation.

Python OTIO 0.18.1 independently measured 77 exported timelines. ElementTree inspected the declared durations of 154 XML sequences. [All 231 durations agree](https://xixihhhh.github.io/cutbridge/conformance-matrix.html#progress) with CutBridge, up from 228 in v0.7.0. Both tail clips last 50 frames. A 9-frame transition handle extends one sequence to 59 frames. A 17-frame gap extends the other to 67. **Unverified in Commercial NLE** applies to Premiere Pro, DaVinci Resolve and Final Cut Pro. The matrix makes no rendering or editor certification claim.

## Open Agent Timeline Patch v1, Provenance Verification & Zero-Upload Workbench (`v0.9.0`)

- **Non-Destructive Timeline Patch v1 (`cutbridge patch` / MCP `preview_timeline_patch` & `apply_timeline_patch`)**: Open `cutbridge.timeline-patch.v1` JSON Schema ([`spec/timeline-patch/v1/schema.json`](spec/timeline-patch/v1/schema.json)) interoperable with ClipForge `v0.20.0` and RevCut. Supports 5 exact rational-frame atomic operations (`ripple_delete`, `split_at`, `replace_shot` with `keep-duration`/`ripple`, `attach_dub_track`, `apply_qc_fix`) and emits a frame-exact reversible `inversePatch` (`--inverse-out undo.json`) for 1-click Undo.
- **Shot Provenance & AI Compliance Verification (`cutbridge verify-provenance` / MCP `verify_provenance`)**: Cross-verifies `clipforge.provenance.v1`, `nodereel.provenance.v1`, and generic C2PA-style provenance JSON against timeline clips for coverage, 5 model license tiers (`commercial-api`, `open-weights-apache2`, `open-weights-community`, `local-original`, `unknown`), SHA-256 tamper detection, and platform AI disclosure checklists with `--fail-on-red` CI gating.
- **Interactive Multi-Track Browser Workbench (`docs/inspector.html`)**: Open the [Zero-Upload Workbench](https://xixihhhh.github.io/cutbridge/inspector.html) to drop real `.otio`, `.fcpxml`, `.xml`, `.edl`, CapCut `draft_content.json` or `.shot-manifest.json` files (0 bytes uploaded), interactively test `split_at` / `ripple_delete` / `replace_shot` / `attach_dub_track` / `apply_qc_fix` + `Undo` on multi-track color blocks, verify shot provenance, run opt-in repairs, and download converted exports locally.

```sh
cutbridge patch edit.fcpxml --patch agent.patch.json --to otio --out patched.otio --inverse-out undo.json --json
cutbridge patch patched.otio --patch undo.json --to otio --out restored.otio
cutbridge verify-provenance edit.fcpxml --provenance provenance.json --check-files --fail-on-red --json
cutbridge repair fcp7-nest.xml --flatten-nests --to otio --out repaired-nest.otio --report-json
cutbridge repair dual-overlap.shot-manifest.json --split-caption-lanes --to otio --out repaired-subs.otio --report-json
```

## Check a delivery with v0.9.0

**Block red results in CI.** By default, `inspect` reports `mediaChecked: false`. A score of 100 only covers the checked structure. For trusted projects use the commands below. With `--fail-on-red` (alias `--strict`), a red fidelity report or missing local media exits 1 after printing the report. Without the gate a completed inspection exits 0 even on red. Use `lint --strict` to block warnings too.

```sh
cutbridge inspect timeline.fcpxml --to otio --check-media --fail-on-red --json
cutbridge lint timeline.fcpxml --check-media --strict
```

`--check-media` checks local file presence relative to the timeline and can read paths outside the project. HTTP(S) media is never fetched. Presence alone cannot establish playability or visual fidelity. The [read-only Action](action/README.md) checks structure. Run the CLI separately on a trusted runner with media mounted and keep paths out of public logs.

The [OTIO benchmark](https://xixihhhh.github.io/cutbridge/otio-benchmark.html) covers all 13 ASWF OpenTimelineIO v0.18.1 fixtures. Ten matched on top-level tracks, recursive clips and duration. Three had no warnings. Two changed and one was rejected. Use this upstream baseline for preflight risk checks. It cannot establish an industry compatibility rate.

### Other delivery checks

```sh
cutbridge doctor projects --plan --to otio --relink media --json
cutbridge batch projects --to otio --strict --out-dir reviewed
cutbridge convert timeline.fcpxmld -o handoff.shot-manifest.json --dialogues dialogues.v1.json --loss loss.json
cutbridge chapters timeline.fcpxmld --format youtube --strict
cutbridge verify-sync sync.json --html report.html --markers-out fixes.edl --json
```

Open [the sample report](https://xixihhhh.github.io/cutbridge/sync-report.html) or [make one locally](examples/verify-sync/README.md). Filter by verdict or wrong mic and expand a cut to see the program and source samples. Use `--markers-out fixes.fcpxml` for a marked Final Cut gap timeline, `fixes.edl` for Resolve timeline marker import, or `fixes.json` for CapCut-compatible `materials.time_marks` in microseconds. Import into a copy and check the start timecode. The CapCut JSON is for draft tooling, not an automatic modification of a live draft.

`inspect` and MCP `inspect_timeline` include `mediaDiagnostics` for variable cadence, mixed frame rates, color tags and audio sample rates. The CLI uses timeline metadata until you pass `--check-media`. Direct media inputs always require ffprobe and report `mediaChecked: true` on success. MCP can probe files within a local project by default. Probes sample up to 256 files and 512 packets per file. Unavailable or inconclusive evidence cannot certify constant cadence. CMX now retains independent audio lanes and combined A/V assignments. Extended audio channel numbers and picture layers use CutBridge lane comments. Strict CMX readers can flatten those layers.

- **Avoid overwrites.** Batch plans all paths first, uses unique names and reads each output back. Without an output path it chooses a fresh sibling directory. `--strict` rejects the entire batch on a collision. Single conversions also create files exclusively.
- **Choose the correct card.** A tie stops that conversion. Run `--relink media --json` to see every relative path, byte count, SHA-256 and available ffprobe metadata. Supply `--relink-map choices.json` alongside `--relink`, for example `{"/old/input.mp4":"B/input.mp4"}`. Use the full candidate object instead of its path to check the digest again.
- **Exchange a Final Cut bundle.** Pass a `.fcpxmld` folder or write one with `-o edit.fcpxmld`. CutBridge reads `Info.fcpxml`, resolves relative resources in the bundle and leaves media in place. The writer does not copy footage. For chapters, use timeline markers or `--from-clips`, with `youtube`, `bilibili` or `json`. [YouTube's rules](https://support.google.com/youtube/answer/9884579?hl=en) include a 00:00 start, three or more ascending timestamps and at least 10 seconds per chapter including the last. Bilibili output is a text template.
- **Check an actual export.** [Generate three reference tracks](examples/verify-sync/README.md) and test late audio, substitution and ambiguous sources with FFmpeg and ffprobe. Exit 2 requires a human review. Ten milliseconds is the sample case, not a guarantee for arbitrary speech or mixing.
- **Keep dialogue whole.** [Visual, dialogue and loss schemas](spec/shot-manifest/README.md) include a 16-vector kit. [RevCut](https://github.com/xixihhhh/revcut) can import a single logical utterance across a cut. [CI checks](action/README.md) emit counts only. [MCP setup](MCP.md) uses the versioned release.

## Timeline fidelity checks

The bundled CapCut draft kept **one marker and two effects in each of four cycles**. Its OTIO export opened in Python OpenTimelineIO 0.18.1 with 24 seconds, 14 clips and three markers including two effect reminders. A 2× clip occupies five seconds and samples ten. The reverse 11-second fixture retained four active media URLs, an alternate reference, an 86,400-frame start, a freeze and 6/12-frame transition offsets. Nested grouping was flattened and flagged.

The [HotClip fixture](examples/hotclip.shot-manifest.json) came through ClipForge storage. Both edited-time cues survive at 0.5–1 and 2.5–3 seconds. A still remains an image. Incoming `source_tool` takes precedence, followed by a string `source`. New manifests default to `cutbridge`. Keep `start_s` and `end_s` in edited timeline seconds. Convert source-clock captions upstream.

`conform` keeps each cut at least one target frame long. Ten adjacent one-frame cuts at 60 fps need ten frames at 24 fps, where the original duration fits four. This test reports **250 ms** of boundary shift and A/V drift. Native asset fps and duration stay unchanged. Use `--strict` to refuse output above half a frame or when previously aligned events separate. Check `alignedEventPairs` before interpreting a zero drift value.

`diff` detects changes to keyframe times, values, interpolation and speed points even at equal counts. Ripple splits sample linear and hold boundaries. Missing Bézier or ease handles trigger a linear approximation warning.


---

## Cinema Grading Suite Studio & Visual Diff

### Local Visual Timeline Studio, Pre-Delivery Linter & 1-Click Converter (`cutbridge ui`)
<p align="center">
  <img src="docs/assets/demo.gif" alt="CutBridge Cinema Grading Suite live walkthrough — scrubbing orange playhead across timeline, toggling Lint Overlay, zooming ruler, Subtitles table & Visual Diff" width="100%" />
</p>
<p align="center"><sub>Real interactive recording of <code>cutbridge ui</code> on <code>examples/sample-capcut-draft</code>: Playhead Scrubbing → Pre-Delivery Lint Overlay → Ruler Zoom → Editable Subtitles Table (CPS) → Cross-Format Visual Diff. (<a href="docs/assets/timeline-inspector.png">Static high-res capture</a>)</sub></p>

### Cross-Format Visual Timeline `git diff` (`cutbridge diff capcut-draft/ resolve-v2.fcpxml --html diff.html`)
<p align="center">
  <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">
    <img src="docs/assets/timeline-diff.png" alt="CutBridge Visual Timeline Diff comparing a CapCut draft against an edited DaVinci Resolve FCPXML" width="100%" />
  </a>
</p>
<p align="center"><sub>▶ <a href="https://xixihhhh.github.io/cutbridge/demo-diff.html">Open the live interactive Visual Diff Demo</a> (Graphite Dark + Light Alabaster toggle, zero CDN, 100% self-contained HTML)</sub></p>

---

## Install & Quick Start

### Install via Homebrew (macOS / Linux)

```bash
brew install xixihhhh/tap/cutbridge
cutbridge --version
```

### Run v0.9.0 from an empty directory

With Node.js 20+ and npm, run these commands anywhere. The GitHub release includes the examples. The first command checks structure and the second writes `resolve.fcpxml`. No checkout or footage is required.

```sh
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge inspect --example hotclip --to manifest --json
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge convert --example capcut --to fcpxml -o ./resolve.fcpxml
```

Use `--example hotclip`, `--example capcut` or `--example fcpxml` in place of an input path with `inspect`, `convert` or `lint`. The HotClip fixture references footage that is absent from the package. This deliberate negative check should report missing media and exit 1.

```sh
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge inspect --example hotclip --to manifest --check-media --fail-on-red --json
```

### Work with your own projects

These recipes assume an installed CLI and your own input files.

```sh
# Exact rational frame-rate conform (24 / 25 / 29.97 / 30 / 50 / 60 / 1001/24000s) with drift diagnostics
cutbridge conform ./resolve.fcpxml --fps 24 -o ./resolve-24p.fcpxml --json
cutbridge conform ./resolve-24p.fcpxml --fps 29.97 -o ./premiere-2997.xml --json

# Frame-accurate timeline ripple edit (insert +2.5s gap or ripple-delete -3.0s across all tracks)
cutbridge ripple ./resolve.fcpxml --at 5.0 --delta +2.5 -o ./inserted.fcpxml
cutbridge ripple ./resolve.fcpxml --at 4.5 --delta -3.0 -o ./trimmed.fcpxml --json

# Run the deterministic Pre-Delivery Linter before export
cutbridge lint ./resolve.fcpxml --check-media --strict

# Programmatically reframe 16:9 → 9:16, ripple-delete gaps, concat, or batch-convert
cutbridge transform ./resolve.fcpxml --fps 30 --aspect 9:16 --reframe fill --ripple-gaps --only video,subtitle -o ./vertical.fcpxml
cutbridge concat ./part1.fcpxml ./part2.fcpxml --gap 0.5 -o ./merged.fcpxml
cutbridge batch ./my-drafts --to fcpxml --out-dir ./resolve-exports --lint

# Extract or inject SRT / WebVTT / ASS subtitles & round-trip Resolve Marker CSV
cutbridge subtitles ./my-capcut-draft --format ass -o ./captions.ass
cutbridge inject-subs ./resolve.fcpxml ./captions.ass -o ./subtitled.fcpxml
cutbridge markers export ./resolve.fcpxml -o ./markers.csv

# Cross-format visual git diff & local Cinema Grading Suite Studio
cutbridge diff ./my-capcut-draft ./resolve.fcpxml --html ./diff.html
cutbridge ui
```

---

## Compatibility by direction

| Format / CLI | Read into CutBridge | Write from CutBridge | Limits and review |
| --- | --- | --- | --- |
| CapCut / Jianying · capcut | Plaintext draft, microsecond cuts, text, selected effect references and keys | 5.9-style plaintext bundle. Same-draft export retains native filter and sticker records | Encrypted drafts require a readable fallback. Render unavailable effects before switching editors. |
| OpenTimelineIO · otio | Clip.1 and Clip.2, active and alternate media, gaps, markers, freeze frames and asymmetric transitions | Clip.2, Marker.2, LinearTimeWarp and FreezeFrame. Python OpenTimelineIO 0.18.1 reads the fixtures | Nested stacks become flat tracks. Private keyframes, gain and effects may be ignored by other readers. |
| Shot manifest v1.0 · manifest | Video and image shots, edited-time subtitles and source namespaces | One public visual sequence plus nested cues. Preserves source, extensions and metadata on a direct round trip | Extra tracks use metadata.cutbridge. Other apps must interpret their own fields. Media files are not embedded. |
| FCPXML 1.10 · fcpxml | Spine cuts, lanes, titles, markers and positive constant speed | Asset references, connected lanes, selected keys and fades | Flatten compound clips first. Review non-linear time maps, surround audio, handles and anchors. |
| FCP7 XML v4 · xmeml | Clip items, generators, basic motion, gain and sequence markers | Flat tracks, reel names, titles and selected effects | No native .prproj support. Nested sequences, links, channel routing and easing can change. |
| CMX 3600 · edl | Reels, cuts, M2 speeds and marker comments | Multiple audio lanes, eight-character reels, picture layers via lane comments | Export subtitles separately. Rebuild overlays and transforms. |
| SRT, VTT, ASS · srt / vtt / ass | Subtitle cues, basic ASS styling | Caption files for extraction and reinjection | No media edits, effects or timeline markers. Complex styling can change. |
| Resolve CSV · markers | Import or merge markers | Export marker rows | Marker exchange only. |

Run `inspect --to` for a dry run and review `convert --json` before delivery. Fidelity Doctor compares input and serialized read-back, including source import warnings. Each affected category costs 8 points for yellow or 22 for red, using its highest severity. A score of 100 covers only the checked structure. Check media with `--check-media`, open the project in the target editor and review rendered frames and audio. Desktop editor versions have not been certified.

### Reproduce the checks

Run from the checkout after building. The reference test auto-detects Python with OpenTimelineIO. CI requires 0.18.1 on Linux with Node 22. Python is optional at runtime.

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

## Built-in 16-Tool Stdio MCP Server (`cutbridge mcp`)

Give **Claude Code**, **OpenAI Codex CLI**, **Cursor**, or **Claude Desktop** 16 deterministic NLE timeline tools — running 100% locally:

```bash
# Claude Code
claude mcp add cutbridge -- npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge mcp

# Codex CLI
codex mcp add cutbridge -- npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge mcp
```

| MCP Tool | What It Does |
|---|---|
| `preview_timeline_patch` | Dry-run preview of a `cutbridge.timeline-patch.v1` non-destructive edit patch returning exact frame delta, diff and reversible `inversePatch`. |
| `apply_timeline_patch` | Apply `ripple_delete`, `split_at`, `replace_shot`, `attach_dub_track`, and `apply_qc_fix` with 0-frame rational drift and frame-exact reversible Undo. |
| `verify_provenance` | Cross-verify `clipforge.provenance.v1`, `nodereel.provenance.v1`, or C2PA JSON for clip coverage, license tiers, SHA-256 tamper integrity, and AI disclosure compliance. |
| `repair_timeline` | Explicit opt-in repair pipeline: flatten FCP7 nests, split overlapping captions into `S1`/`S2`/`Sn`, fix ±80ms sync offsets + wrong-mic swap plan, and score ambiguous relink candidates. |
| `verify_sync` | Compare the approved edit with the delivered audio and optional picture using a local plan. |
| `inspect_timeline` | Parse any NLE file or CapCut draft folder, returning tracks, clips, exact rational fps, synthesized Reel Names, markers, and Fidelity Doctor audit. |
| `convert_timeline` | Convert a supported file, optionally relink media, and review the structural read-back report and downgrade markers. |
| `conform_timeline` | Quantize edit points and return measured boundary shifts and sync drift. Set `strict: true` to reject unsafe output. |
| `ripple_timeline` | Frame-accurate ripple gap insert (`deltaSec > 0`) or ripple delete (`deltaSec < 0`) across video, audio, marker & subtitle tracks with clean spanning-clip splitting/trimming and `>= 0` clamping. |
| `diff_timelines` | Cross-format semantic diff between any two timelines (+ optional self-contained HTML visual diff export). |
| `extract_subtitles` | Extract SRT, WebVTT, or styled ASS captions from any timeline format. |
| `scan_local_drafts` | Auto-discover local macOS/Windows CapCut & Jianying drafts and detect encrypted vs plaintext status. |
| `lint_timeline` | Deterministic pre-delivery NLE linter (flash gaps, overlaps, out-of-bounds trims, mixed fps, muted master tracks, offline media, >25 CPS / <0.6s captions). |
| `transform_timeline` | Conform FPS, reframe aspect ratio (`fill` / `letterbox`), ripple-delete gaps, and isolate/strip tracks. |
| `concat_timelines` | Merge multiple timelines end-to-end with exact rational timecode recalculation and chapter markers. |
| `inject_subtitles` | Inject or append SRT, VTT, or ASS subtitles directly into CapCut, FCPXML, Premiere xmeml, OTIO, or `shot-manifest.json`. |

---

## Programmatic TypeScript API

The package name is now `@xixihhhh/cutbridge`. The executable is still `cutbridge`. Install the pinned GitHub archive with `npm install --ignore-scripts https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz`.

```ts
import {
  readTimelineFile,
  conformTimeline,
  rippleTimeline,
  lintTimeline,
  transformTimeline,
  convertTimeline,
  concatTimelines,
  injectSubtitles,
  serializeMarkersCsv,
  diffTimelines,
  renderDiffHtml,
  writeSerializedOutput,
} from "@xixihhhh/cutbridge";

const { ir } = readTimelineFile("./node_modules/@xixihhhh/cutbridge/examples/sample-capcut-draft");

// 1. Exact rational frame-rate conform (30fps -> 23.976fps) with measured drift diagnostics
const conformed = conformTimeline(ir, { targetFps: "1001/24000s" });
console.log(conformed.diagnostics.warnings, conformed.diagnostics.maxAvDriftMs);

// 2. Ripple-delete 3 seconds at 4.5s across video, audio, subtitles & markers
const rippled = rippleTimeline(conformed.ir, { atSec: 4.5, deltaSec: -3 });

// 3. Pre-delivery lint
const lint = lintTimeline(rippled.ir);
if (!lint.passed) console.error(lint.issues);

// 4. Transform (vertical 9:16 fill + ripple gaps)
const vertical = transformTimeline(rippled.ir, {
  aspectRatio: "9:16",
  reframeMode: "fill",
  rippleGaps: true,
});

// 5. Convert to DaVinci Resolve FCPXML v1.10 with auto-synthesized Reel Names
const converted = convertTimeline(vertical.ir, {
  to: "fcpxml",
  relinkDir: "./footage",
  injectDowngradeMarkers: true,
});
await writeSerializedOutput(converted.output, "./resolve-vertical.fcpxml");

// 6. Cross-format visual git diff
const { ir: edited } = readTimelineFile("./node_modules/@xixihhhh/cutbridge/examples/sample-edited.fcpxml");
const html = renderDiffHtml(diffTimelines(ir, edited));
```

---

## Encrypted CapCut / 剪映 6.x+ Drafts Note

Newer desktop builds of CapCut / Jianying 6.x+ encrypt `draft_content.json` on disk. CutBridge detects encrypted files immediately (never crashes with cryptic JSON errors) and:
1. Automatically checks the draft folder for plaintext fallbacks (`template.json`, `draft_content.json.bak`, `draft_info.json`).
2. Reports clear recovery steps via `cutbridge scan` and `EncryptedCapCutDraftError`.
3. Writes plaintext bundles only. Keep the source draft and test import in the installed desktop build.

---

## Part of the Open AI Video Suite

```
HotClip (Clip) ──┐                                    ┌──► DaVinci Resolve / FCP (FCPXML v1.10 + Reel Names)
ClipForge (UGC) ─┼──► shot-manifest.json v1.0 ──► CutBridge ──► Adobe Premiere Pro (xmeml v4)
Dramake (Drama) ─┘     ▲      │     │                 ├──► CapCut / 剪映 Desktop Draft
                       └──────┴─────┴─ lint/diff/xform┴──► OTIO / CMX3600 EDL / SRT·VTT·ASS / Resolve CSV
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
npm ci
npm run typecheck
npm run build
npm test
```

## License

[MIT](LICENSE) © 2026 [xixihhhh](https://github.com/xixihhhh)
