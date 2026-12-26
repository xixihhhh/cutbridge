# Contributing to CutBridge

Thank you for helping make NLE timeline interchange open, lossless, and developer-friendly!

## Development Setup

Requirements: **Node.js 20+** and **npm 10+**.

```bash
git clone https://github.com/xixihhhh/cutbridge.git
cd cutbridge
npm install
npm run typecheck
npm run build
npm test
```

## Engineering Guidelines

1. **Exact Rational Arithmetic Only**: Never compute frame boundaries or SMPTE timecodes using raw floating-point accumulation. Always use helpers from `src/core/rational.ts`.
2. **Zero Native Addons & Zero Runtime Dependencies**: Keep `cutbridge` instant-installable across macOS, Linux, and Windows.
3. **Round-Trip Tests Required**: Any adapter change (`capcut`, `fcpxml`, `xmeml`, `otio`, `edl`, `manifest`, `subtitles`) must include unit tests in `tests/` verifying both parsing and serialization fidelity.
4. **Fidelity Doctor Transparency**: If a target format cannot represent a source feature natively, emit a clear yellow/red Fidelity Doctor entry and an automatic `[CutBridge]` downgrade marker instead of silently dropping data.

## Submitting a Pull Request

1. Fork the repository and create a topic branch (`feat/...` or `fix/...`).
2. Run `npm run typecheck && npm run build && npm test`.
3. Open a pull request describing the motivation, sample timeline fixture (anonymized/minimal), and test coverage.
