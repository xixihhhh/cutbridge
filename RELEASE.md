# CutBridge v0.8.0

[Open the Zero-Upload Browser Inspector](https://xixihhhh.github.io/cutbridge/inspector.html) · [中文在线诊断台](https://xixihhhh.github.io/cutbridge/inspector.html?lang=zh) · [Explore the 88-case matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html)

CutBridge v0.8.0 ships a **100% local, zero-upload browser timeline inspector & repair workbench** (`docs/inspector.html` + `docs/assets/cutbridge-browser.js`) and an **explicit opt-in repair pipeline** (`cutbridge repair` / MCP tool #13 `repair_timeline`), while keeping default `convert` and all 88 `conformance/corpus/` inputs completely untouched and honest.

## What's New in v0.8.0

1. **Zero-Upload Browser Inspector & Conversion Workbench (`inspector.html`)**
   - Pure client-side zero-Node bundle (`docs/assets/cutbridge-browser.js`) running all parsers, structural & lint diagnostics, opt-in repairs, diffs, and multi-format exporters 100% in the browser with 0 bytes uploaded.
   - Drag and drop real `.otio`, `.fcpxml`, `.xml` (Premiere/FCP7), `.edl`, CapCut `draft_content.json` or `.shot-manifest.json` files—or 1-click load 9 built-in authentic cases (`fcp7-nest`, `dual-overlap`, `speaker-overlap`, `mic-late`, `mic-swap`, `same-stem`, `tail-dissolve`, `tail-gap`, `capcut-sample`).
   - Preview exact before/after diffs and download `.otio`, `.fcpxml`, `.xml`, `draft_content.json`, `.shot-manifest.json`, DaVinci Resolve Fix Markers CSV, or audit report JSON locally.

2. **Explicit Opt-In Repair Pipeline (`cutbridge repair` + MCP `repair_timeline`)**
   - `--flatten-nests`: Parses and flattens FCP7 XML nested sequences (including `fcp7-nest` and multi-level nests) with exact parent/child source TC arithmetic and compound audit markers (`fcp7-nest`: fidelity `78/red` → `100/green`, 50f preserved).
   - `--split-caption-lanes`: Deterministically splits overlapping bilingual or multi-speaker captions (`dual-overlap`, `speaker-overlap`) into conflict-free `S1`/`S2`/`Sn` subtitle tracks with zero timing loss (`lintErrors`: `1→0` / `2→0`, fidelity `92→100`).
   - `--fix-sync`: Deterministically fixes ±80ms audio/video sync offsets (`mic-late`, `mic-early`, respecting editor locks, verified residual `0` samples) and generates wrong-mic swap repair plans (`mic-swap`) with timecoded review markers.
   - `--disambiguate-relink`: Scores multi-card (`same-take`) and proxy-vs-master (`same-stem`) candidates across duration, fps, codec/container, timecode/resolution and path fingerprint, outputting a deterministic preferred mapping plus an honest manual confirmation checklist when candidates tie.
   - Supports `--all-safe` and `--report-json [file]`. All 8 repaired corpus outputs are independently verified readable by Python `opentimelineio 0.18.1`.

## Honest 88-Case Matrix (Unchanged Default `convert`)

The 88 original corpus inputs and default `convert` honesty baseline remain unchanged: **12 Pass, 51 Degraded, 11 Rejected, 14 Fail**, with **0** independent reader duration differences across 77 OTIO 0.18.1 reads and 154 XML sequence headers. Premiere Pro, DaVinci Resolve and Final Cut Pro remain **Unverified in Commercial NLE**.

## Install & Verify

Use Node.js 20+ in an empty directory. Verify the attached SHA-256 checksum before installing.

```sh
npm install --ignore-scripts --no-audit --no-fund https://github.com/xixihhhh/cutbridge/releases/download/v0.8.0/cutbridge-0.8.0.tgz
./node_modules/.bin/cutbridge repair ./node_modules/@xixihhhh/cutbridge/conformance/corpus/fcp7-nest.xml --flatten-nests --to otio --out repaired-nest.otio --report-json
./node_modules/.bin/cutbridge conformance run --output replay
./node_modules/.bin/cutbridge inspect --example hotclip --to manifest --check-media --fail-on-red --json
```

The attached GitHub tarball installs as `@xixihhhh/cutbridge` with **zero runtime npm dependencies** (`dependencies: {}`). It includes the CLI, ESM library, type declarations, 13 MCP tools, examples and both benchmark suites.
