# CutBridge 0.6.1 · local MCP server

Install the exact [GitHub release](https://github.com/xixihhhh/cutbridge/releases/tag/v0.6.1) with Node.js 20+. Compare the SHA-256 of the downloaded archive with the release checksum before installing.

```sh
curl -fLO https://github.com/xixihhhh/cutbridge/releases/download/v0.6.1/cutbridge-0.6.1.tgz
curl -fLO https://github.com/xixihhhh/cutbridge/releases/download/v0.6.1/cutbridge-0.6.1.tgz.sha256
shasum -a 256 -c cutbridge-0.6.1.tgz.sha256
npm install --global --ignore-scripts ./cutbridge-0.6.1.tgz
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

Call `tools/list` for the 12 supported tools. `verify_sync` accepts a `planPath` with optional `exportPath` under the same folder. Install FFmpeg and ffprobe for media checks. Treat `review` as unresolved. This tool never patches a cut or changes an editor lock.

Inspect a timeline or regular media file with `inspect_timeline`. In `mediaDiagnostics` each asset lists its probe status, cadence evidence, frame rates, sample rates and color tags. Warnings use `vfr`, `mixed-frame-rates`, `mixed-color-spaces` and `mixed-sample-rates`. Inline content uses metadata only. A file path enables bounded local ffprobe inspection inside the project. Only set `checkMediaExists` for trusted projects because external local media paths are then allowed.

Other tools can inspect local files, scan draft folders or write new files if you explicitly provide output paths. Run under a restricted local account with only the intended project folders available. Review paths before authorizing writes. A conversion audit measures structure. Playback in the target editor remains a separate check.

The client receives project data. Choose a client whose data policy permits the material. No hosted endpoint or public npm package is required. The root `server.json` points to these manual installation instructions.
