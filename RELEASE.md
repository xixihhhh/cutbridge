# CutBridge v0.6.1

Run a [bundled example](https://github.com/xixihhhh/cutbridge/tree/v0.6.1/examples) with Node.js 20+ from any directory.

```sh
npx -y --ignore-scripts --package https://github.com/xixihhhh/cutbridge/releases/download/v0.6.1/cutbridge-0.6.1.tgz cutbridge inspect --example hotclip --to manifest --json
```

The example scores 100 on structure and reports `mediaChecked: false`. Its source footage is absent. Add `--check-media --fail-on-red` to see the missing file and exit 1. For trusted projects use `cutbridge inspect FILE --to otio --check-media --fail-on-red --json`. Relative paths resolve beside the timeline. Use `lint --check-media --strict` to block warnings too. The [read-only Action](https://github.com/xixihhhh/cutbridge/tree/v0.6.1/action) remains a structural check for untrusted inputs.

[Open the OTIO benchmark](https://xixihhhh.github.io/cutbridge/otio-benchmark.html) · [中文实测页](https://xixihhhh.github.io/cutbridge/otio-benchmark.html?lang=zh) · [Download the JSON](https://xixihhhh.github.io/cutbridge/otio-benchmark.json)

Of 13 ASWF v0.18.1 fixtures, 9 matched on track count, recursive clip count and duration. Only 2 were free of audit warnings. Three changed and one contained invalid JSON. These results help identify risks before editing. They do not establish an industry compatibility rate or certify a render.

**Library consumers** should use `@xixihhhh/cutbridge` for ESM imports after installing the attached GitHub archive. The executable is still `cutbridge`. The package includes 12 [MCP tools](https://github.com/xixihhhh/cutbridge/blob/v0.6.1/MCP.md), type declarations, examples and the benchmark replay script, with zero runtime npm dependencies. Verify the archive against the attached SHA-256 file before installation.
