# CutBridge v0.9.1

[Open the Zero-Upload Browser Workbench](https://xixihhhh.github.io/cutbridge/inspector.html) · [中文多轨时间线演练台](https://xixihhhh.github.io/cutbridge/inspector.html?lang=zh) · [Explore the 88-case matrix](https://xixihhhh.github.io/cutbridge/conformance-matrix.html)

CutBridge v0.9.1 brings full **MCP 2026 tool annotations** across all 16 local stdio MCP tools and official **Claude Plugin Directory readiness** while keeping `dependencies: {}` (0 runtime npm dependencies) and leaving all 88 `conformance/corpus/` inputs untouched.

## What's New in v0.9.1

- **Full MCP 2026 Tool Annotations (16/16 tools)**: Every tool returned by `tools/list` now declares `annotations` with human-readable `title` plus `readOnlyHint`, `destructiveHint`, `idempotentHint`, and `openWorldHint`, verified by explicit unit and stdio integration assertions.
- **Official Plugin Manifest & 512×512 Brand Icon**: Added `.claude-plugin/plugin.json` and `.claude-plugin/icon.png` (512×512 PNG) and cleaned unknown metadata keys from `.claude-plugin/marketplace.json` so `claude plugin validate --strict .` passes with 0 warnings and 0 `ICON_MISSING`.
- **Zero-Dependency & Corpus Integrity Preserved**: `@xixihhhh/cutbridge` keeps `dependencies: {}`, all 88 `conformance/corpus/` inputs remain untouched, and Timeline Patch v1, provenance verification, opt-in repair, and the zero-upload browser workbench remain verified.
