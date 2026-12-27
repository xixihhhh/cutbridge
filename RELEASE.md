# CutBridge v0.6.0

Open the [offline sync report example](https://xixihhhh.github.io/cutbridge/sync-report.html). Run `cutbridge verify-sync plan.json --html report.html --markers-out fixes.edl` to produce it locally. The marker extension selects Resolve EDL, a Final Cut .fcpxml review timeline or CapCut-compatible .json time marks. Original cuts are untouched.

Use `cutbridge inspect PATH --json` or `inspect_timeline` in MCP to check source frame cadence, color tags and sample rates. CMX audio lanes stay separate. Strict CMX readers may flatten secondary picture layers. Check marker placement in a project copy.

- Run `cutbridge doctor PROJECTS --plan --to otio` before batch conversion. Collisions get separate filenames. Strict mode stops before writing. Ambiguous media needs an explicit mapping.
- Pass a Final Cut `.fcpxmld` folder as a single timeline. Export chapters with `cutbridge chapters FILE --format youtube` or `--format bilibili`.
- Use [the local sync fixtures](https://github.com/xixihhhh/cutbridge/tree/v0.6.0/examples/verify-sync) to test microphone substitutions, late audio and insufficient evidence. File checks require FFmpeg and ffprobe. A 10 ms synthetic example is not a guarantee for arbitrary mixes.
- Exchange [complete dialogue and per-shot subtitle ranges](https://github.com/xixihhhh/cutbridge/tree/v0.6.0/spec/shot-manifest) with RevCut. Structural checks do not certify an editor's native render.
- The [read-only Action](https://github.com/xixihhhh/cutbridge/tree/v0.6.0/action) emits counts. [Connect the local MCP server](https://github.com/xixihhhh/cutbridge/blob/v0.6.0/MCP.md) for twelve tools.

Download the archive and its SHA-256 file below. The CLI runs on Node.js 20 or later.
