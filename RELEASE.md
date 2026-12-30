# CutBridge v0.7.1

[Explore the compatibility matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html) · [中文矩阵](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?lang=zh) · [Download the measurements](https://xixihhhh.github.io/cutbridge/conformance-matrix.json)

CutBridge now keeps the outside handle of an OTIO transition and the empty tail of an XML sequence or CapCut draft. [Compare the two tail cases](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?q=tail-&case=tail-dissolve&focus=otio). Both main clips remain 50 frames long. The dissolve spans frames 46–59, extending the edit by 9 frames. The other clip ends with 17 frames of black, for a total of 67 frames.

The [88 inputs](https://github.com/xixihhhh/cutbridge/tree/v0.7.1/conformance) and expected values are unchanged. Each row counts once at its worst outcome across five targets.

| Version | Pass | Degraded | Rejected | Fail | Independent duration differences |
| --- | ---: | ---: | ---: | ---: | ---: |
| v0.7.0 | 11 | 47 | 11 | 19 | 3 |
| v0.7.1 | 12 | 51 | 11 | 14 | 0 |

The opening dissolve now measures 58 frames. The trimmed nested stack measures 65, and a simple FCPXML compound keeps its 50-frame media edit. Flattening loses the original grouping. Overlapping captions keep their edit points on parallel OTIO tracks, with the input overlap still flagged.

OpenTimelineIO 0.18.1 read 77 exports and Python checked 154 XML sequence headers. All 231 durations agree with CutBridge. In the separate [13-file ASWF benchmark](https://xixihhhh.github.io/cutbridge/otio-benchmark.html), 10 files match all three structural measures, including 3 without warnings. Two differ and one is rejected.

Use Node.js 20+ in an empty directory. Verify the attached SHA-256 checksum before installing a downloaded archive.

```sh
npm install --ignore-scripts --no-audit --no-fund https://github.com/xixihhhh/cutbridge/releases/download/v0.7.1/cutbridge-0.7.1.tgz
./node_modules/.bin/cutbridge conformance run --output replay
./node_modules/.bin/cutbridge conformance run --case tail-dissolve --to otio --json
./node_modules/.bin/cutbridge conformance run --case tail-gap --to fcpxml --json
./node_modules/.bin/cutbridge inspect --example hotclip --to manifest --json
```

Each replay writes signed frame differences, warning codes and review CSVs when you supply a new or empty output directory. Use `--strict` to exit 1 on any measured failure. The default reports failures and exits 0 on a completed run. The HotClip sample references absent footage. Adding `--check-media --fail-on-red` to the inspection exits 1.

The 14 failures cover CapCut non-drop timecode, a zero-length edit, microphone errors, caption overlaps, missing or ambiguous media and an empty nested FCP7 sequence. Premiere Pro, DaVinci Resolve and Final Cut Pro remain **Unverified in Commercial NLE**. [Submit an anonymized editor test](https://github.com/xixihhhh/cutbridge/issues/new?template=nle-conformance-case.yml).

The attached GitHub tarball installs as `@xixihhhh/cutbridge` with zero runtime npm dependencies. It includes the CLI, ESM library, type declarations, 12 MCP tools, examples and both benchmark methods.
