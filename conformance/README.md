# CutBridge conformance corpus

[Interactive matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html) · [中文矩阵](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?lang=zh) · [JSON](../docs/conformance-matrix.json) · [Submit a case](https://github.com/xixihhhh/cutbridge/issues/new?template=nle-conformance-case.yml)

These 88 original synthetic fixtures are separate from the [13 ASWF upstream tests](https://xixihhhh.github.io/cutbridge/otio-benchmark.html). They represent input features and known failures. They do not estimate an industry compatibility rate. **Unverified in Commercial NLE** applies to every commercial editor here, including Premiere Pro, DaVinci Resolve and Final Cut Pro.

## Run offline

Install the [release archive](https://github.com/xixihhhh/cutbridge/releases/tag/v0.7.0) once with Node.js 20+. From a checkout, use `npm ci && npm run build` and replace `cutbridge` with `node dist/cli.js`. For a local npm install use `./node_modules/.bin/cutbridge`.

```sh
cutbridge conformance run
cutbridge conformance run --json --output replay
cutbridge conformance run --case mic-late --to fcpxml --json
cutbridge conformance run --case head-dissolve --strict
```

The CLI needs no network, Python, FFmpeg, external media or running editor. The default returns 0 when the measurement completes, including known red cases, and 1 on execution errors or unexpected boundary behavior. The last command intentionally returns 1 because strict mode also blocks any Fail. Expected rejections remain valid. Node tests compare every field against the checked-in baseline so a newly red result cannot silently replace a clean case.

Choose a new or empty output directory. It contains `conformance-matrix.json` and one folder per case with the original input, native target files and one `<target>.fixes.csv` per attempted conversion. Rejected inputs have no exports. Review markers are a separate timeline-relative CSV, deduplicated by warning code and frame, with timeline-wide findings at zero. The runner serializes and parses each CSV, even without `--output`. `embeddedMarkers` counts auto-generated downgrade markers recovered in the target by name and position, excluding user markers. Marker counts do not imply that any edit was fixed.

## Reading the results

The [index](index.json) pins input names, source format, expected frame rate, duration, clip count, start label when relevant, probe recipe or expected rejection class. The [native files](corpus/) can also be read with `inspect`. For ambiguous inputs use `--from` with the indexed source. Some .otio fixtures intentionally contain invalid JSON. The runner reads the original file, invokes the same production adapters as `convert`, then reads the final bytes. Measurements are deterministic. Generated exports may also include application IDs or timestamps.

- **Pass** means no measured warnings, red conditions or frame discrepancies.
- **Degraded (Fix Markers)** indicates a warning, such as a lost stem label, flattened stack, simplified ramp, changed subtitle style or altered sequence start. Check the CSV at each flagged point.
- **Rejected (Input Boundary)** requires the expected parser error class. A rejection has null timing values. An unexpected refusal, or reading a forbidden input, fails the run.
- **Fail** includes red source risks, changed rates, missing clips, moved edit points, duration drift and conversion errors. Input risks apply to all targets even if their timing survives. A red microphone result describes the supplied test signal.

The default `summary` and `byCategory` count each input once at the worst target result. `byTarget` includes all 88 inputs per format, with the same 11 pre-export rejections in each column. There are 385 actual exports. `--to` recomputes each case for that target alone. Signed `frameDelta` is CutBridge read-back duration minus the fixture's expected duration, rounded at the original rational frame rate. `inputFrames` shows where a change predates export. `maxCutDelta` compares sorted in/out points within each media domain after import and after read-back. It is null for unmatched populations. The fidelity audit separately checks clip identity, source ranges and other features. A zero-frame delta cannot certify rendering or track placement.

| Probe | What is exercised |
| --- | --- |
| Timebase | 24000/1001, 24, 25, 30000/1001 DF and NDF, 50, 60000/1001 DF and NDF, 60, mixed sources. DF skips labels, not picture frames. |
| Nesting and edits | Stack trims, overlays, disabled tracks, compound references, linked sequences, asymmetric and unanchored transitions, gaps, zero- and one-frame shots. |
| Retime and stems | Native OTIO effects, FCPXML time maps, a Jianying curve, M&E, separate dub tracks, six channels and mixed sample rates. Stem identity checks match source paths and compare names and roles. |
| Captions | Chinese, English, Japanese and Arabic RTL cues cross edits. Overlap, Unicode joins, bidi isolation, punctuation, subframe timing, language, speaker and style are exercised. Glyph shaping is untested. |
| Media | Draft VFR and color tags use metadata. For missing files and duplicate cards the runner creates an isolated temporary directory, using different placeholder bytes for ambiguous candidates. It must never auto-pick a candidate. |
| Sync | Two independently seeded 48 kHz PCM noise beds cover two one-second edits. The first edit is aligned, swapped, ±3,840 samples from the picture edit plan or indistinguishable. The real correlation engine measures 200 windows. It does not decode picture frames. |
| File variants and boundaries | FCPXML 1.9, 1.10 and 1.11 input snippets with 1.10 output, FCP7 xmeml, OTIO, plaintext drafts, Shot Manifest and explicit refusals for unsafe times, illegal labels, invalid numbers, inaccessible drafts and malformed structures. |

## Independent validation

```sh
python3 -m venv .tmp/reference
.tmp/reference/bin/python -m pip install opentimelineio==0.18.1
.tmp/reference/bin/python scripts/conformance-reference.py --check
```

The [Python check](../scripts/conformance-reference.py) runs the packaged CLI in a fresh temporary folder. It checks source hashes, source OTIO and XML durations, all 77 OTIO exports with the official Python library, all 154 XML exports with ElementTree, JSON shape for the other two formats, and all 385 Fix CSV files. XML checks cover syntax, rate and declared sequence duration. They make no DTD or editing-application claim. The public JSON and offline HTML include those independent measurements under `reference`. The Node-only replay reports its own measurements without implying that Python ran locally.

In v0.7.0 the OTIO end transition measures 59 frames with the official library and 50 with CutBridge. FCPXML and xmeml declare 67 frames for the trailing gap but CutBridge recovers 50. All three are displayed as failures. See [reader differences](https://xixihhhh.github.io/cutbridge/conformance-matrix.html?diff=1).

For a new fixture, start with a minimal synthetic reproducer that you have permission to share. Add a unique ID and independent expected values to the index, run the Python script without flags and review the differences. Use `--write` to refresh both public copies only after review. Keep sample counts and the description of any reader disagreements in sync across the page and release documentation. Never infer commercial editor approval from automated checks.

## 中文复跑说明

以上 88 条为独立合成样本，另有 13 条 ASWF 上游样本。默认按每条最差结果计一次，选定目标后只看该格式。帧差按源帧率计算，等于回读总帧数减预期总帧数。拒读不产生导出件，帧差为空。Fix CSV 使用时间线相对帧位，整条序列的提示放在零帧。内嵌标记另计。缺片、错麦等输入风险可能导致五个目标全部报红。

安装后可离线执行上述命令。默认完成测量返回 0，运行出错返回 1。加 `--strict` 后，实测出现失败项也返回 1。Python 独立核对 OTIO、XML 和 CSV，XML 只比对声明时长与时基。所有商业剪辑软件的实机盲测均为 **Unverified in Commercial NLE**。提交失败案例前，请先记录两端实测结果，并彻底脱敏。
