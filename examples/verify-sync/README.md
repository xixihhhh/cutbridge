# Verify a multi-mic export

Run the fixture generator with Node.js. Install FFmpeg and ffprobe for local media decoding. The generator needs no additional packages. It creates a new folder with three synthetic tracks, five cuts, an intentional 960-sample lead, and nine reference or counterexample plans.

```sh
node examples/verify-sync/create.mjs sync-demo
cutbridge verify-sync sync-demo/clean.json --json
cutbridge verify-sync sync-demo/handoff.json --html report.html --markers-out fixes.edl
cutbridge verify-sync sync-demo/handoff.json --markers-out fixes.fcpxml --fps 25 --start-tc 01:00:00:00
cutbridge verify-sync sync-demo/handoff.json --markers-out fixes.json
cutbridge verify-sync sync-demo/late.json
cutbridge verify-sync sync-demo/short.json
cutbridge verify-sync sync-demo/duplicate.json
```

| Plan | Expected result |
| --- | --- |
| clean | pass · 1,500 ten-millisecond windows |
| handoff | fail · take 3 late, take 4 wrong mic, take 5 silence |
| late | fail · take 3 late by 3,840 samples, or 80 ms |
| wrong-mic | fail · take 4 uses A instead of B |
| short | fail · take 3 starts with 480 samples of A |
| silence, duplicate, bleed, applause | review · insufficient independent evidence |

Exit 0 means the checked content passed. Exit 1 indicates a measured failure or invalid command/input. Exit 2 requires review. A failed cut takes priority over other review items. The CLI prints JSON on stdout with `--json`. The MCP name is `verify_sync`. Never turn an inconclusive measurement into an approval.

## Repair markers

A failed or inconclusive check still writes the requested outputs. The HTML is self-contained and works offline. Positive delay means the audio is late after subtracting the editor's intentional lead. Only failures, review intervals and uncovered ranges receive markers. The artifacts use exclusive creation. Use a new filename on each run.

Resolve imports the `.edl` as timeline markers. A `.fcpxml` opens a gap timeline with the markers. Both cover every frame touched by a fault, including a fault shorter than one frame. Set `videoFps` (e.g. `[30000,1001]`), `dropFrame` and `startTimecode` in the plan or use `--fps` and `--start-tc`. The default is 30 fps NDF at zero. For 29.97 DF use `--fps 29.97 --start-tc '01:00:00;00'`. The CapCut JSON stores program-relative microseconds in `materials.time_marks`. Copy those records with trusted draft tooling into a backup. Always check timing in the intended editor. The CLI does not modify any timeline.

## Plan

Save JSON beside the authorized local files. This example verifies a three-second excerpt from a 48 kHz edit.

```json
{
  "version": 1,
  "sampleRate": 48000,
  "tracks": { "lav": "lav.wav", "camera": "camera.wav" },
  "export": "delivered.mov",
  "searchSamples": 5760,
  "toleranceSamples": 960,
  "cuts": [{
    "id": "take-c",
    "programSamples": [0, 144000],
    "track": "lav",
    "sourceSamples": [144000, 288000],
    "audioLeadSamples": 0,
    "lockedByEditor": true
  }]
}
```

All ranges are half-open integer samples after decoding to the program rate. A positive lead advances audio, so the expected source is `sourceIn + programPosition − programIn + audioLeadSamples`. A positive measured residual means late playback. Compare candidate microphones on the same aligned source clock. Each value in `tracks` may instead be an object with `path` and a zero-based `channel`. The program also accepts `channel`. Omission downmixes to mono. Use `--export other.mov` or `--references tracks.json` to override files, relative to the plan folder.

For picture checks add `"videoFps": [25,1]`, `"cameras": {"wide":"wide.mov"}` and `"picture":{"track":"wide","sourceFrames":[75,150]}` on the cut. The checker reads presentation timestamps and compares low-resolution luminance frames independently. Static frames, repeated images and irregular presentation times may be inconclusive. Without a picture request the result concerns audio only.

You may replace `cuts` with `"timeline":"edit.otio"` or a local FCPXML file and select `trackId`. Map that track's IR asset IDs to the corresponding local source recordings. For complex edits prefer explicit intervals. The API offers `syncPlanFromTimeline`, `verifySyncFile` and `verifySyncPcm`. Files stay under the plan directory. No URLs or symlinks are accepted.

## Limits

The audio checker finds integer lags by mean-free normalized cross-correlation, then checks 10 ms windows and uncertain seams. The default search is ±120 ms, with a 20 ms tolerance. A weak peak below 0.5, margin below 0.1 or a strong competing source prompts review. It reports problems without modifying locked edits. Speed changes, overlapping stems, global dynamics processing, heavy noise removal and encoder padding require care. Use separate stems and aligned clocks. Large decodes are bounded to 256 MiB per stream and 120 seconds per invocation. Split long programs into independently aligned excerpts. The short fault is a measured synthetic counterexample, not a guaranteed minimum detectable duration for real speech.
