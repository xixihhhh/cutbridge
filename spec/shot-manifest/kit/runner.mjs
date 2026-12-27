/** Run only the maintained adapters, never commands from a fixture. Node 22+, npm ci && npm run build. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  convertTimeline,
  conversionLoss,
  getSubtitleClips,
  parseShotManifest,
  toMicroseconds,
} from "../../../dist/index.js";
import { validateDocument, validateLoss } from "./validate.mjs";

const options = parseArgs({ options: { revcut: { type: "string" }, junit: { type: "string" } } }).values;
// This path is explicitly supplied by the operator; no dependency downloads or auto-discovery.
const peer = options.revcut ? await import(pathToFileURL(resolve(options.revcut)).href) : null;
const root = fileURLToPath(new URL("../fixtures/", import.meta.url));
const load = (file) => JSON.parse(readFileSync(file, "utf8"));
const parts = (pointer) =>
  pointer
    .slice(1)
    .split("/")
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));
function read(obj, path) {
  for (const key of parts(path)) {
    assert.ok(Object.hasOwn(obj, key), path);
    obj = obj[key];
  }
  return obj;
}
function classify(input, observed) {
  try {
    return { code: "OK", review: validateDocument(input, observed) };
  } catch (e) {
    if (!e.code) throw e;
    return { code: e.code, review: [] };
  }
}
const cases = [];
for (const suite of ["valid", "legacy", "invalid", "lossy"]) {
  for (const id of readdirSync(join(root, suite))
    .filter((id) => !id.startsWith("."))
    .sort()) {
    const dir = join(root, suite, id);
    const input = load(join(dir, "input.json"));
    const vector = load(join(dir, "expect.json"));
    const ex = vector.expects;
    assert.equal(vector.id, id);
    assert.equal(vector.schema, "shot-kit.case.v1");
    assert.ok([1, 4].includes(vector.rounds));
    const observed = vector.observed;
    const check = classify(input, observed);
    assert.equal(check.code, ex.code ?? "OK", id);
    const changed = structuredClone(input),
      mutation = vector.counterexample;
    const tokens = parts(mutation.path);
    let cursor = changed;
    for (const key of tokens.slice(0, -1)) {
      assert.ok(Object.hasOwn(cursor, key));
      cursor = cursor[key];
    }
    assert.ok(Object.hasOwn(cursor, tokens.at(-1)));
    cursor[tokens.at(-1)] = mutation.value;
    assert.equal(classify(changed, observed).code, mutation.code, id + " counterexample");
    if (check.code === "OK") {
      assert.equal(check.review.length ? "review" : "ok", ex.status, id + " readiness");
      if (ex.media) assert.ok(check.review.includes(ex.media));
      let ir = parseShotManifest(input);
      for (let step = 0; step < vector.rounds; step++) {
        const { output, report } = convertTimeline(ir, { to: "manifest", injectDowngradeMarkers: false });
        const doc = JSON.parse(output.content);
        const losses = conversionLoss(report);
        validateDocument(doc, observed);
        validateLoss(losses);
        if (ex.lossCode) assert.ok(losses.items.some((l) => l.code === ex.lossCode));
        assert.equal(doc.shots.length, ex.shots, id + " shots");
        const fragments = doc.shots.flatMap((s) => s.subtitles);
        assert.equal(fragments.length, ex.visibleFragments, id + " displays");
        assert.equal(doc.dialogues.cues.length, ex.logicalCues, id + " dialogue");
        if (ex.localOnly) assert.ok(doc.dialogues.cues.every((c) => c.identity === "local"));
        if (ex.rangesUs)
          assert.deepEqual(
            fragments.map((s) => [Math.round(s.start_s * 1e6), Math.round(s.end_s * 1e6)]),
            ex.rangesUs,
          );
        if (ex.durationUs) assert.equal(doc.dialogues.durationUs, ex.durationUs);
        if (ex.rate) assert.deepEqual([doc.dialogues.fps.num, doc.dialogues.fps.den], ex.rate);
        for (const pointer of ex.preserve)
          assert.deepEqual(read(doc, pointer), read(input, pointer), id + " " + pointer);
        ir = parseShotManifest(doc);
        const ranges = getSubtitleClips(ir).map((c) => [
          toMicroseconds(c.timelineIn),
          toMicroseconds(c.timelineOut),
        ]);
        assert.equal(ranges.length, ex.logicalCues, id + " readback");
        if (ex.logicalRangesUs) assert.deepEqual(ranges, ex.logicalRangesUs);
        if (peer) {
          const master = peer.importMaster(output.content, "verification");
          assert.deepEqual(
            master.cues.map((c) => [c.startUs, c.endUs]),
            ranges,
            id + " RevCut ranges",
          );
          assert.deepEqual(
            master.cues.map((c) => c.text),
            doc.dialogues.cues.map((c) => c.text),
            id + " RevCut text",
          );
          assert.equal(master.durationUs, doc.dialogues.durationUs, id + " RevCut duration");
          assert.deepEqual(
            master.cues.map((c) => c.id),
            doc.dialogues.cues.map((c) => (c.identity === "local" ? undefined : c.dialogueId)),
            id + " RevCut identity",
          );
        }
      }
    }
    cases.push({
      id,
      status: ex.status,
      counterexample: mutation.code,
      revcut: !peer ? "not-run" : check.code === "OK" ? "pass" : "not-applicable",
    });
  }
}
assert.equal(cases.length, 16);
if (options.junit) {
  const names = cases.map(({ id }) => {
    assert.match(id, /^[a-z0-9-]+$/);
    return '<testcase name="' + id + '"/>';
  });
  writeFileSync(
    options.junit,
    '<testsuite name="shot-manifest" tests="' + cases.length + '">' + names.join("") + "</testsuite>\n",
    { flag: "wx" },
  );
}
console.log(JSON.stringify({ schema: "shot-kit.result.v1", total: cases.length, cases }, null, 2));
