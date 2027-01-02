# CutBridge 0.9.1 · local MCP server

Install the exact [GitHub release](https://github.com/xixihhhh/cutbridge/releases/tag/v0.9.1) with Node.js 20+. Compare the SHA-256 of the downloaded archive with the release checksum before installing.

```sh
curl -fLO https://github.com/xixihhhh/cutbridge/releases/download/v0.9.1/cutbridge-0.9.1.tgz
curl -fLO https://github.com/xixihhhh/cutbridge/releases/download/v0.9.1/cutbridge-0.9.1.tgz.sha256
shasum -a 256 -c cutbridge-0.9.1.tgz.sha256
npm install --global --ignore-scripts ./cutbridge-0.9.1.tgz
cutbridge --version
```

Configure a **stdio** server in a trusted local client. The command must resolve to the reviewed installation.

```json
{
  "mcpServers": {
    "cutbridge": { "command": "cutbridge", "args": ["mcp"] }
  }
}
```

Call `tools/list` for the 16 supported tools. `preview_timeline_patch` and `apply_timeline_patch` execute `cutbridge.timeline-patch.v1` non-destructive rational-frame edits (`ripple_delete`, `split_at`, `replace_shot`, `attach_dub_track`, `apply_qc_fix`) and emit exact reversible `inversePatch` payloads for 1-click Undo. `verify_provenance` cross-verifies `clipforge.provenance.v1`, `nodereel.provenance.v1`, or C2PA-style provenance JSON against timeline clips for coverage, model license tiers, SHA-256 tamper integrity, and platform AI disclosure compliance. `verify_sync` accepts a `planPath` with optional `exportPath` under the same folder. Install FFmpeg and ffprobe for media checks. Treat `review` as unresolved. This tool never patches a cut or changes an editor lock. Use `repair_timeline` for explicit opt-in repairs (flattening FCP7 nests, splitting overlapping caption lanes into `S1`/`S2`/`Sn`, fixing A/V sync offsets, or scoring ambiguous relink candidates) with an auditable before/after diff.

Inspect a timeline or regular media file with `inspect_timeline`. In `mediaDiagnostics` each asset lists its probe status, cadence evidence, frame rates, sample rates and color tags. Warnings use `vfr`, `mixed-frame-rates`, `mixed-color-spaces` and `mixed-sample-rates`. Inline content uses metadata only. A file path enables bounded local ffprobe inspection inside the project. Only set `checkMediaExists` for trusted projects because external local media paths are then allowed.

Other tools can inspect local files, scan draft folders or write new files if you explicitly provide output paths. Run under a restricted local account with only the intended project folders available. Review paths before authorizing writes. A conversion audit measures structure. Playback in the target editor remains a separate check.

The client receives project data. Choose a client whose data policy permits the material. No hosted endpoint or public npm package is required. The root `server.json` points to these manual installation instructions.
