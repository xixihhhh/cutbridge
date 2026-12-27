import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { parseShotManifest, serializeShotManifest } from "../src/adapters/manifest.js";
import {
  readTimelineFile,
  serializeTimeline,
  parseTimelineString,
  writeSerializedOutput,
} from "../src/core/formats.js";
import { getSubtitleClips } from "../src/core/ir.js";
import { serializeSrt } from "../src/adapters/subtitles.js";

const cross = () =>
  JSON.parse(readFileSync("spec/shot-manifest/fixtures/valid/cross-cut-2s/input.json", "utf8"));
describe("cross-shot dialogue projection", () => {
  it("retains producer metadata on each clipped fragment for four round trips", () => {
    const input = cross();
    input.shots[0].subtitles[0].color = "blue";
    input.shots[1].subtitles[0].color = "green";
    let ir = parseShotManifest(input);
    for (let n = 0; n < 4; n++) {
      const out = JSON.parse(serializeShotManifest(ir));
      expect(out.dialogues).toEqual(input.dialogues);
      expect(out.shots.map((s: { subtitles: unknown[] }) => s.subtitles)).toEqual(
        input.shots.map((s: { subtitles: unknown[] }) => s.subtitles),
      );
      ir = parseShotManifest(out);
      expect(getSubtitleClips(ir)).toHaveLength(1);
      expect(serializeSrt(ir)).toContain("00:00:01,600 --> 00:00:02,400");
    }
  });
  it.each(["otio", "fcpxml"] as const)("preserves stable IDs and the full program clock through %s", (to) => {
    const ir = readTimelineFile("examples/sample-capcut-draft").ir;
    const output = serializeTimeline(ir, to);
    const recovered = parseTimelineString(output.content, { format: to });
    const table = JSON.parse(serializeShotManifest(recovered)).dialogues;
    const original = JSON.parse(serializeShotManifest(ir)).dialogues;
    expect(table.durationUs).toEqual(24000000);
    expect(table.cues).toHaveLength(5);
    for (const [index, cue] of original.cues.entries())
      expect(table.cues[index]).toMatchObject({
        dialogueId: cue.dialogueId,
        startUs: cue.startUs,
        endUs: cue.endUs,
      });
  });
  it("doesn't turn repeated equal words into an approval or merge them by adjacency", () => {
    const input = cross();
    delete input.dialogues;
    for (const shot of input.shots) delete shot.subtitles[0].dialogue_id;
    const table = JSON.parse(serializeShotManifest(parseShotManifest(input))).dialogues;
    expect(table.cues).toHaveLength(2);
    expect(table.cues[0].identity).toBe("local");
    expect(table.cues[0].dialogueId).not.toBe(table.cues[1].dialogueId);
  });
  it("emits both sidecars and refuses any target that is already occupied", async () => {
    const root = mkdtempSync(join(tmpdir(), "cb-sidecars-"));
    try {
      const out = join(root, "out.shot-manifest.json"),
        loss = join(root, "loss.json"),
        dialogue = join(root, "dialogues.v1.json");
      const args = [
        "convert",
        "examples/sample-capcut-draft",
        "-o",
        out,
        "--loss",
        loss,
        "--dialogues",
        dialogue,
      ];
      expect(await runCli(args)).toBe(0);
      const doc = JSON.parse(readFileSync(out, "utf8"));
      expect(JSON.parse(readFileSync(dialogue, "utf8"))).toEqual(doc.dialogues);
      expect(JSON.parse(readFileSync(loss, "utf8"))).toMatchObject({
        schema: "cutbridge.loss.v1",
        target: "manifest",
      });
      const [a, b] = doc.shots.slice(2, 4).map((s: { subtitles: unknown[] }) => s.subtitles[0]);
      expect(a.dialogue_id).toBe(b.dialogue_id);
      expect(a.end_s).toBe(14);
      expect(b.start_s).toBe(14);
      const blocked = join(root, "other.otio");
      expect(await runCli(["convert", "examples/sample-capcut-draft", "-o", blocked, "--loss", loss])).toBe(
        1,
      );
      expect(existsSync(blocked)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("writes encoded relative bundle references without copying source media", async () => {
    const root = mkdtempSync(join(tmpdir(), "cb-bundle-"));
    try {
      const input = cross();
      for (const shot of input.shots) shot.source_uri = "Media/中文 file.mov";
      const dest = join(root, "edit.fcpxmld");
      const [file] = await writeSerializedOutput(
        serializeTimeline(parseShotManifest(input), "fcpxmld"),
        dest,
      );
      expect(readFileSync(file!, "utf8")).toContain('src="Media/%E4%B8%AD%E6%96%87%20file.mov"');
      expect(readTimelineFile(dest).ir.assets[0]!.path).toBe(join(dest, "Media", "中文 file.mov"));
      expect(existsSync(join(dest, "Media"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
