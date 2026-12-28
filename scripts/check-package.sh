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
  assert.equal(json("structure.json").mediaChecked, false);
  assert.equal(json("structure.json").fidelityReport.score, 100);
  assert.equal(json("checked.json").mediaChecked, true);
  assert.equal(json("checked.json").fidelityReport.grade, "red");
  assert.equal(json("lint.json").issues.some(i => i.ruleId === "offline-media"), true);
  assert.equal(json("edited.json").sourceFormat, "fcpxml");
  assert.equal(readTimelineFile("resolve.fcpxml").ir.tracks.length, 5);
  console.log("Packed CLI, ESM import, bundled examples and CI exit codes passed.");
'
