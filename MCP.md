# CutBridge 0.5.0 · local MCP server

Install the exact [GitHub release](https://github.com/xixihhhh/cutbridge/releases/tag/v0.5.0) with Node.js 20+. Compare the SHA-256 of the downloaded archive with the release checksum before installing.

```sh
curl -fLO https://github.com/xixihhhh/cutbridge/releases/download/v0.5.0/cutbridge-0.5.0.tgz
curl -fLO https://github.com/xixihhhh/cutbridge/releases/download/v0.5.0/cutbridge-0.5.0.tgz.sha256
shasum -a 256 -c cutbridge-0.5.0.tgz.sha256
npm install --global --ignore-scripts ./cutbridge-0.5.0.tgz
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

Other tools can inspect local files, scan draft folders or write new files if you explicitly provide output paths. Run under a restricted local account with only the intended project folders available. Review paths before authorizing writes. A conversion audit measures structure. Playback in the target editor remains a separate check.

The client receives project data. Choose a client whose data policy permits the material. No hosted endpoint or public npm package is required. The root `server.json` points to these manual installation instructions.
