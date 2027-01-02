#!/usr/bin/env bash
# Verify exactly the tarball given, including its executable shim outside the checkout.
set -euo pipefail
archive=$(node -p 'require("node:path").resolve(process.argv[1])' "$1")
scratch=$(mktemp -d "${TMPDIR:-/tmp}/cutbridge-package.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
export npm_config_cache="$scratch/cache"
mkdir "$scratch/project"
cd "$scratch/project"
npm install --ignore-scripts --no-fund --no-audit "$archive"
cli=./node_modules/.bin/cutbridge
test "$("$cli" --version)" = "$2"
"$cli" inspect --example hotclip --to manifest --json > structure.json
"$cli" convert --example capcut --to fcpxml -o resolve.fcpxml --json > converted.json
"$cli" inspect --example fcpxml --json > edited.json
"$cli" conformance run --json --output replay > matrix.json
"$cli" conformance run --case head-dissolve --to otio > one-case.txt
grep -q "unanchored-transition" one-case.txt
"$cli" repair node_modules/@xixihhhh/cutbridge/conformance/corpus/fcp7-nest.xml --flatten-nests --to otio --out repaired-nest.otio --report-json > repaired-nest.json
"$cli" repair node_modules/@xixihhhh/cutbridge/conformance/corpus/dual-overlap.shot-manifest.json --split-caption-lanes --to otio --out repaired-subs.otio --report-json > repaired-subs.json
node -e '
  const fs = require("node:fs");
  fs.writeFileSync("edit.patch.json", JSON.stringify({
    schema: "cutbridge.timeline-patch.v1",
    patchId: "pkg-smoke",
    operations: [
      { op: "ripple_delete", startFrame: 0, endFrame: 30 },
      { op: "attach_dub_track", language: "en-US", sourcePath: "dubs/en.wav", channels: 2, sampleRate: 48000 }
    ]
  }, null, 2));
  fs.writeFileSync("bad.prov.json", JSON.stringify({
    schema: "clipforge.provenance.v1",
    disclosure: { ai_generated: true, declared: false, platforms: [] },
    shots: []
  }, null, 2));
'
"$cli" patch resolve.fcpxml --patch edit.patch.json --to otio --out patched.otio --inverse-out undo.patch.json --json > patched.json
"$cli" patch patched.otio --patch undo.patch.json --to otio --out undone.otio --json > undone.json
code=0
"$cli" verify-provenance resolve.fcpxml --provenance bad.prov.json --fail-on-red --json > prov-red.json || code=$?
test "$code" = 1
code=0
"$cli" inspect --example hotclip --to manifest --check-media --fail-on-red --json > checked.json || code=$?
test "$code" = 1
code=0
"$cli" lint --example hotclip --check-media --strict --json > lint.json || code=$?
test "$code" = 1
node --input-type=module -e '
  import assert from "node:assert/strict";
  import { readFileSync } from "node:fs";
  import { readTimelineFile } from "@xixihhhh/cutbridge";
  const json = file => JSON.parse(readFileSync(file, "utf8"));
  const pkg = json("node_modules/@xixihhhh/cutbridge/package.json");
  assert.equal(pkg.publishConfig.access, "public");
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  const matrix = json("matrix.json");
  assert.deepEqual(matrix, json("replay/conformance-matrix.json"));
  const { reference, ...baseline } = json("node_modules/@xixihhhh/cutbridge/docs/conformance-matrix.json");
  assert.equal(reference.otio, "0.18.1");
  assert.deepEqual(matrix, baseline);
  assert.equal(matrix.errors, 0);
  assert.ok(matrix.summary.total >= 50 && matrix.summary.fail > 0 && matrix.summary.rejected > 0);
  assert.equal(matrix.cases.find(c => c.id === "mic-late").sync.offsets[0], 3840);
  assert.ok(readFileSync("replay/mic-late/otio.fixes.csv", "utf8").includes("3840 samples"));
  assert.equal(json("structure.json").mediaChecked, false);
  assert.equal(json("structure.json").fidelityReport.score, 100);
  assert.equal(json("checked.json").mediaChecked, true);
  assert.equal(json("checked.json").fidelityReport.grade, "red");
  assert.equal(json("lint.json").issues.some(i => i.ruleId === "offline-media"), true);
  assert.equal(json("edited.json").sourceFormat, "fcpxml");
  assert.equal(readTimelineFile("resolve.fcpxml").ir.tracks.length, 5);
  assert.equal(json("repaired-nest.json").after.fidelityScore, 100);
  assert.equal(json("repaired-nest.json").after.durationFrames, 50);
  assert.equal(json("repaired-subs.json").after.lintErrors, 0);
  assert.equal(json("repaired-subs.json").after.fidelityScore, 100);
  assert.equal(json("patched.json").frameDelta, -30);
  assert.equal(json("undone.json").after.totalFrames, json("patched.json").before.totalFrames);
  assert.equal(json("prov-red.json").grade, "red");
  console.log("Packed CLI, patch/undo, provenance, repair, ESM import, examples, CI exit codes and offline matrix passed.", matrix.summary);
'
