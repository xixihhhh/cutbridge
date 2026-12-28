# CutBridge v0.7.0

[Explore the compatibility matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html) · [中文矩阵](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?lang=zh) · [Download the measurements](https://xixihhhh.github.io/cutbridge/conformance-matrix.json)

The [offline corpus](https://github.com/xixihhhh/cutbridge/tree/v0.7.0/conformance) has 88 synthetic inputs in addition to the [13 ASWF fixtures](https://xixihhhh.github.io/cutbridge/otio-benchmark.html). CutBridge reads back 77 timelines across five targets. Eleven inputs are rejected before export. Counting each input once at its worst result gives **11 Pass, 47 Degraded, 11 Rejected and 19 Fail**.

Use Node.js 20+ in an empty directory. Verify the attached SHA-256 checksum before installing a downloaded archive.

```sh
npm install --ignore-scripts --no-audit --no-fund https://github.com/xixihhhh/cutbridge/releases/download/v0.7.0/cutbridge-0.7.0.tgz
./node_modules/.bin/cutbridge conformance run --output replay
./node_modules/.bin/cutbridge conformance run --case head-dissolve --to otio --json
./node_modules/.bin/cutbridge inspect --example hotclip --to manifest --json
```

Each replay writes signed frame differences, warning codes and review CSVs when you supply a new or empty output directory. Use `--strict` to exit 1 on any measured failure. The default reports failures and exits 0 on a completed run. The HotClip sample references absent footage. Adding `--check-media --fail-on-red` to the inspection exits 1.

The opening dissolve loses eight frames on import. A trimmed nested stack grows by 60 frames. The two microphone delay tests detect ±3,840 samples at 48 kHz. The FCP7 reader now respects sequence timecode and rejects invalid labels. Unsafe OTIO and FCPXML times are rejected.

OTIO 0.18.1 measured 77 exports independently. Python parsed 154 XML sequence headers. [Three independent observations differ from CutBridge](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?diff=1). Premiere Pro, DaVinci Resolve and Final Cut Pro remain **Unverified in Commercial NLE**. [Submit an anonymized editor test](https://github.com/xixihhhh/cutbridge/issues/new?template=nle-conformance-case.yml).

The attached GitHub tarball installs as `@xixihhhh/cutbridge` with zero runtime npm dependencies. It includes the CLI, ESM library, type declarations, 12 MCP tools, examples and both benchmark methods.
