---
name: cutbridge
version: 0.9.0
description: Convert, patch (Timeline Patch v1), verify provenance, repair, compare, conform and lint local timelines using the CutBridge CLI or 16 stdio MCP tools. Supports plaintext CapCut and Jianying drafts, FCPXML 1.10, FCP7 XML, OpenTimelineIO, CMX 3600 EDL, shot-manifest.json v1.0, marker CSV and subtitle files. Review serialized read-back and drift reports before delivery.
---

# CutBridge v0.9.0 — Pandoc + `git diff` + Timeline Patch v1 + Provenance Verification + Repair for Video Timelines

Use CutBridge to inspect an edit, convert it to a new file and identify changes that need review in the receiving editor.

Try `cutbridge inspect --example hotclip --to manifest --json` from any directory. A structural score of 100 with `mediaChecked: false` gives no assurance about local files. On trusted projects use `cutbridge inspect FILE --to otio --check-media --fail-on-red --json` to exit 1 on red or missing media. The [13-file OTIO benchmark](https://xixihhhh.github.io/cutbridge/otio-benchmark.html) documents the observed limits.

## Quick Setup (Homebrew or Zero-Clone 16-Tool MCP)

```bash
# Install via Homebrew (macOS / Linux)
brew install xixihhhh/tap/cutbridge

# Claude Code (zero-clone tarball)
claude mcp add cutbridge -- npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge mcp

# OpenAI Codex CLI (zero-clone tarball)
codex mcp add cutbridge -- npx -y --package https://github.com/xixihhhh/cutbridge/releases/download/v0.9.0/cutbridge-0.9.0.tgz cutbridge mcp
```

## 16 Composable MCP Tools

1. **`inspect_timeline`** — Parse any timeline file or CapCut/Jianying draft folder (`inputPath` or raw `content`) and return tracks, clips, exact rational frame rate, duration timecode, synthesized Reel Names, subtitle/marker counts, and a Conversion Fidelity Doctor audit against `targetFormat`.
2. **`convert_timeline`** — Convert an interchange file, return the score and name changed items. Render unavailable effects or reapply them in the destination.
3. **`conform_timeline`** — Measure frame-grid shifts, sync drift and the worst boundary. Pass `strict: true` to reject excessive shifts or broken sync before writing. Check `alignedEventPairs` and `warnings`.
4. **`ripple_timeline`** — Insert or remove time across selected tracks. Split boundaries sample linear and hold curves. Check `stats.warnings` for approximations.
5. **`diff_timelines`** — Semantic cross-format `git diff` between any two timelines (`oldPath`, `newPath`) with optional self-contained visual HTML report (`htmlOutputPath`).
6. **`extract_subtitles`** — Extract clean `.srt`, `.vtt`, or `.ass` (styled) subtitles from any supported NLE timeline.
7. **`scan_local_drafts`** — Auto-discover local macOS/Windows CapCut & Jianying Desktop draft directories and report plaintext vs encrypted (`template.json` fallback) status.
8. **`lint_timeline`** — Deterministic pre-delivery NLE linter catching 1–3 frame flash gaps/black frames, same-track overlaps, out-of-bounds source trims, mixed frame-rate mismatches, muted master tracks, offline media paths, and unreadable subtitle CPS (`>25 chars/sec`) or flash captions (`<0.6s`).
9. **`transform_timeline`** — Programmatically conform FPS, reframe aspect ratio (`16:9 → 9:16` `fill` / `letterbox`), auto-ripple-delete gaps, and isolate/strip tracks (`onlyTracks` / `excludeTracks`).
10. **`concat_timelines`** — Merge 2+ timelines end-to-end with exact rational timecode recalculation, automatic FPS conform, and optional chapter markers.
11. **`inject_subtitles`** — Inject or append `.srt`, `.vtt`, or `.ass` subtitles directly into CapCut, FCPXML, Premiere xmeml, OTIO, or `shot-manifest.json`.

12. **`verify_sync`** — Supply a local `planPath` to compare delivery samples and optional picture. Treat `review` as unresolved. Do not modify locked source choices.
13. **`repair_timeline`** — Explicit opt-in repair pipeline (default `convert` stays untouched): flatten FCP7 XML nested sequences with exact parent/child source TC math and audit markers, split overlapping bilingual/multi-speaker captions into conflict-free `S1`/`S2`/`Sn` lanes, deterministically fix ±80ms sync offsets and generate wrong-mic swap plans, and score multi-card/proxy-vs-master relink candidates with a confirmation checklist.
14. **`preview_timeline_patch`** — Read-only dry-run preview of a `cutbridge.timeline-patch.v1` non-destructive patch (`ripple_delete`, `split_at`, `replace_shot`, `attach_dub_track`, `apply_qc_fix`) returning exact frame delta, diff and reversible `inversePatch`.
15. **`apply_timeline_patch`** — Apply `cutbridge.timeline-patch.v1` non-destructively with exact rational-frame arithmetic (0 frame drift) and emit a frame-exact reversible `inversePatch` for 1-click Undo.
16. **`verify_provenance`** — Cross-verify `clipforge.provenance.v1`, `nodereel.provenance.v1`, or C2PA-style provenance JSON against timeline clips for coverage, model license tier, SHA-256 tamper integrity, and platform AI disclosure compliance.

For batch work, start with `cutbridge doctor DIR --plan --json`. Never resolve ambiguous media by order. Ask the editor to select a relative candidate, then pass the explicit mapping. Write to a fresh destination. For subtitles spanning edits keep the complete `dialogues` table and use `dialogue_id` only for joining the displayed fragments. Support Final Cut `.fcpxmld` folders and `cutbridge chapters FILE --from-clips --format youtube`.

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

Keep public manifest subtitles in edited timeline seconds. Preserve producer fields and use `cutbridge` as the fallback source. The HotClip jump-cut fixture should return both cues at 0.5–1 and 2.5–3 seconds. In the draft fixture, four CapCut cycles each retain one marker and two effects. The OTIO export has three markers including two review reminders.

## CLI Cheat Sheet

```bash
cutbridge --version
cutbridge scan
cutbridge inspect ./my-capcut-draft --to fcpxml
cutbridge conform ./resolve.fcpxml --fps 24 -o ./resolve-24p.fcpxml --strict --json
cutbridge conform ./resolve-24p.fcpxml --fps 29.97 -o ./premiere-2997.xml --json
cutbridge ripple ./resolve.fcpxml --at 5.0 --delta +2.5 -o ./inserted.fcpxml --json
cutbridge ripple ./resolve.fcpxml --at 4.5 --delta -3.0 -o ./trimmed.fcpxml --json
cutbridge lint ./resolve.fcpxml --check-media --strict
cutbridge convert ./my-capcut-draft --to fcpxml -o ./resolve.fcpxml --relink ./footage
cutbridge repair ./nested-premiere.xml --all-safe --to otio --out ./repaired.otio --report-json
cutbridge patch ./edit.otio --patch ./agent.patch.json --to otio --out ./patched.otio --inverse-out ./undo.json --json
cutbridge verify-provenance ./edit.otio --provenance ./provenance.json --fail-on-red --json
cutbridge transform ./resolve.fcpxml --fps 30 --aspect 9:16 --reframe fill --ripple-gaps --only video,subtitle -o ./vertical.fcpxml
cutbridge concat ./part1.fcpxml ./part2.fcpxml --gap 0.5 -o ./merged.fcpxml
cutbridge batch ./drafts-dir --to fcpxml --out-dir ./resolve-exports --lint
cutbridge subtitles ./my-capcut-draft --format ass -o ./captions.ass
cutbridge inject-subs ./resolve.fcpxml ./captions.ass -o ./subtitled.fcpxml
cutbridge markers export ./resolve.fcpxml -o ./markers.csv
cutbridge markers import ./my-capcut-draft ./markers.csv --to fcpxml -o ./marked.fcpxml
cutbridge diff ./draft-v1 ./edited-resolve.fcpxml --html ./diff.html
cutbridge ui --port 7878
```

## Operational Guardrails

- **Always run `lint_timeline` or `inspect_timeline`** before handing off a converted, conformed, or rippled timeline to DaVinci Resolve / Premiere so flash gaps, clip overlaps, offline paths, or fast captions are fixed proactively.
- **Never silently overwrite an existing CapCut/Jianying draft folder** — always write converted CapCut drafts to a new output directory.
- **Encrypted CapCut 6.x+ drafts**: If `scan_local_drafts` reports `encrypted` without a `template.json` fallback, share the actionable recovery guidance rather than fabricating timeline JSON.
- Check the receiving app’s support for `metadata.*`, `extensions.*` and actual media paths before promising editable cross-app delivery.
