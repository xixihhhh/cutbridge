import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { batchConvertDirectory, discoverBatchInputs, doctorDirectory } from "../src/core/transform.js";
import {
  convertTimeline,
  readTimelineFile,
  serializeTimeline,
  writeSerializedOutput,
} from "../src/core/formats.js";
import { computeTimelineDuration } from "../src/core/ir.js";
import { fromSeconds, toSeconds } from "../src/core/rational.js";
import { relinkTimelineMedia } from "../src/core/relink.js";
import { scanLocalDrafts } from "../src/core/scanner.js";
import { exportChapters } from "../src/core/chapters.js";

const sample = "examples/hotclip.shot-manifest.json";
const source = "/api/files/p/input.mp4";
const ffmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
let root: string, input: string, output: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "bridge-safe-"));
  input = join(root, "in");
  output = join(root, "out");
  mkdirSync(input);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(name: string, data = name) {
  const file = join(input, name);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
  return file;
}
const manifest = () => readTimelineFile(sample).ir;
const edit = () => readTimelineFile("examples/sample-edited.fcpxml").ir;

describe("delivery preflight", () => {
  it("keeps different content with the same basename unresolved and rejects stale manual choices", async () => {
    put("A/input.mp4");
    put("B/input.mp4");
    const before = manifest();
    const result = convertTimeline(before, { to: "otio", relinkDir: input });
    expect(result.relink?.relinkedCount).toBe(0);
    expect(result.report.grade).toBe("red");
    expect(result.report.score).toBeLessThan(100);
    const candidates = result.relink!.ambiguous[0]!.candidates;
    expect(candidates.map((c) => c.relativePath)).toEqual(["A/input.mp4", "B/input.mp4"]);
    expect(candidates[0]!.sha256).not.toBe(candidates[1]!.sha256);
    expect(before.assets[0]!.path).toBe(source);
    const map = put("map.json", JSON.stringify({ [source]: candidates[1] }));
    const args = ["convert", sample, "--relink", input, "-o", output + ".otio", "--json"];
    expect(await runCli(args)).toBe(1);
    expect(existsSync(output + ".otio")).toBe(false);
    expect(await runCli([...args, "--relink-map", map])).toBe(0);
    expect(readTimelineFile(output + ".otio").ir.assets[0]!.path.replace(/\\/g, "/")).toContain(
      "/B/input.mp4",
    );
    put("B/input.mp4", "replacement");
    expect(() => relinkTimelineMedia(before, input, { [source]: candidates[1]! })).toThrow("changed");
  });
  it("does not infer identity by size or contents after a rename; a map can bind it", () => {
    put("take.mov", "same");
    const right = put("renamed.mov", "same");
    expect(relinkTimelineMedia(manifest(), input).unresolvedPaths).toEqual([source]);
    expect(relinkTimelineMedia(manifest(), input, { [source]: "renamed.mov" }).ir.assets[0]!.path).toBe(
      right,
    );
    expect(() => relinkTimelineMedia(manifest(), input, { [source]: "../outside" })).toThrow();
  });
  it("plans same-stem outputs before writing, reads both back and stops the entire strict batch", async () => {
    const a = put("episode.fcpxml", serializeTimeline(manifest(), "fcpxml").content);
    const b = put("episode.xml", serializeTimeline(edit(), "xmeml").content);
    const original = [a, b].map((f) => readFileSync(f));
    const options = { to: "otio", outDir: output };
    const plan = await doctorDirectory(input, options);
    expect(plan.collisions[0]?.inputs).toEqual(["episode.fcpxml", "episode.xml"]);
    expect(existsSync(output)).toBe(false);
    expect((await batchConvertDirectory(input, { ...options, strict: true })).succeeded).toBe(0);
    expect(existsSync(output)).toBe(false);
    const report = await batchConvertDirectory(input, options);
    expect(report.succeeded).toBe(2);
    const files = report.items.map((i) => i.writtenFiles![0]!);
    expect(files).toEqual(plan.items.map((i) => i.outputPath));
    expect(new Set(files).size).toBe(2);
    expect(
      new Set(files.map((file) => toSeconds(computeTimelineDuration(readTimelineFile(file).ir)))).size,
    ).toBe(2);
    expect([a, b].map((f) => readFileSync(f))).toEqual(original);
  });
  it("does not collapse identical card numbers with different extensions", () => {
    put("A/input.mov", "dup");
    put("B/input.mxf", "dup");
    const result = relinkTimelineMedia(manifest(), input);
    expect(result.ambiguous[0]?.candidates).toHaveLength(2);
    expect(result.relinkedCount).toBe(0);
  });
  it("treats case-folded paths and Unicode consistently on all volumes", async () => {
    put("甲/节目.FCpxml", serializeTimeline(manifest(), "fcpxml").content);
    put("甲/节目.xml", serializeTimeline(edit(), "xmeml").content);
    put("一号/INPUT.mp4");
    put("二号/input.MP4");
    expect(relinkTimelineMedia(manifest(), input).ambiguous).toHaveLength(1);
    const report = await batchConvertDirectory(input, { to: "otio" });
    expect(report.collisions).toHaveLength(1);
    expect(readdirSync(join(report.outputDir, "甲"))).toHaveLength(2);
  });
  it("reports offline media without creating files in doctor mode", async () => {
    put("show.shot-manifest.json", readFileSync(sample, "utf8"));
    const report = await doctorDirectory(input);
    expect(report.items[0]).toMatchObject({ missing: [source] });
    expect(report.items[0]?.status).toBe("review");
    expect(existsSync(report.outputDir)).toBe(false);
    expect(readdirSync(input)).toHaveLength(1);
  });
  it("keeps unreadable drafts and broken bundles out of ready inputs", async () => {
    put("locked/draft_content.json", "U2FsdGVkX19lbmNyeXB0ZWQtY2FwY3V0LWRyYWZ0LWRhdGE=");
    put("Broken.fcpxmld/asset.txt");
    expect((await doctorDirectory(input)).items.map((x) => x.status)).toEqual(["unreadable", "unreadable"]);
    expect(scanLocalDrafts(input).drafts.find((d) => d.app === "Final Cut Pro")?.status).toBe("unreadable");
  });
  it("protects existing targets, including a CapCut metadata sidecar", async () => {
    put("edit.fcpxml", serializeTimeline(edit(), "fcpxml").content);
    mkdirSync(output);
    const target = join(output, "edit.otio");
    writeFileSync(target, "preserve");
    const report = await batchConvertDirectory(input, { to: "otio", outDir: output });
    expect(report.collisions).toHaveLength(1);
    expect(report.succeeded).toBe(1);
    expect(readFileSync(target, "utf8")).toBe("preserve");
    const file = join(output, "draft_content.json");
    writeFileSync(join(output, "draft_meta_info.json"), "protected");
    await expect(writeSerializedOutput(serializeTimeline(edit(), "capcut"), file)).rejects.toThrow(/exists/);
    expect(existsSync(file)).toBe(false);
  });
  it.skipIf(!ffmpeg)("probes all real same-duration candidates and does not choose the first", () => {
    for (const color of ["red", "green"]) {
      mkdirSync(join(input, color));
      const run = spawnSync("ffmpeg", [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=" + color + ":size=160x90:r=25:d=35",
        "-c:v",
        "mpeg4",
        join(input, color, "input.mp4"),
      ]);
      expect(run.status, run.stderr?.toString()).toBe(0);
    }
    const result = relinkTimelineMedia(manifest(), input);
    expect(result.relinkedCount).toBe(0);
    const candidates = result.ambiguous[0]!.candidates;
    expect(candidates.every((c) => c.durationSec === 35 && c.resolution === "160x90")).toBe(true);
    expect(new Set(candidates.map((c) => c.sha256)).size).toBe(2);
  });
});

describe("Final Cut bundles and chapters", () => {
  it.each(["examples/sample-edited.fcpxml", "examples/sample-capcut-draft", sample])(
    "round-trips %s as one project",
    async (file) => {
      const ir = readTimelineFile(file).ir;
      const bundle = join(input, "剪辑.fcpxmld");
      expect(await runCli(["convert", file, "-o", bundle, "--no-markers"])).toBe(0);
      expect(discoverBatchInputs(input)).toEqual([bundle]);
      expect(discoverBatchInputs(bundle)).toEqual([bundle]);
      expect(scanLocalDrafts(input).drafts).toMatchObject([{ app: "Final Cut Pro", status: "ready" }]);
      const back = readTimelineFile(bundle).ir;
      const single = put("outside.fcpxml", serializeTimeline(ir, "fcpxml").content);
      const reference = readTimelineFile(single).ir;
      expect(back.tracks).toEqual(reference.tracks);
      const handoff = JSON.parse(serializeTimeline(back, "manifest").content);
      expect(new Set(handoff.tracks.map((track: { id: string }) => track.id)).size).toBe(
        handoff.tracks.length,
      );
      expect(
        await runCli(["convert", bundle, "--to", "manifest", "-o", output + ".shot-manifest.json"]),
      ).toBe(0);
      expect(back.markers).toEqual(reference.markers);
      expect(await runCli(["convert", bundle, "-o", output + ".otio"])).toBe(0);
      expect(await runCli(["lint", bundle, "--json"])).toBe(0);
    },
  );
  it("resolves encoded media locally, handles NTSC and refuses escape", async () => {
    const ir = manifest();
    ir.fps = { num: 30000, den: 1001, dropFrame: true };
    const bundle = join(input, "Cuts.fcpxmld");
    await writeSerializedOutput(serializeTimeline(ir, "fcpxmld"), bundle);
    const info = join(bundle, "Info.fcpxml");
    const bytes = readFileSync(info, "utf8").replaceAll("file:///api/files/p/input.mp4", "Media/a%20b.mp4");
    writeFileSync(info, bytes);
    const back = readTimelineFile(bundle).ir;
    expect(back.fps.num / back.fps.den).toBeCloseTo(30000 / 1001);
    expect(basename(back.assets[0]!.path)).toBe("a b.mp4");
    expect(back.assets[0]!.path).toBe(join(bundle, "Media", "a b.mp4"));
    writeFileSync(info, bytes.replaceAll("Media/", "%2e%2e/"));
    expect(() => readTimelineFile(bundle)).toThrow("inside");
  });
  it("validates the last chapter too, sanitizes titles and prints hours", () => {
    const ir = edit();
    const marker = (sec: number) => ({
      id: String(sec),
      name: "Part\n" + sec,
      color: "blue" as const,
      note: "",
      time: fromSeconds(sec),
    });
    ir.markers = [marker(1), marker(10), marker(10)];
    expect(exportChapters(ir).warnings.join(" ")).toMatch(/00:00.*10 seconds.*strictly increasing/);
    ir.markers = [marker(0), marker(10), marker(20)];
    expect(exportChapters(ir).warnings).toContain("Chapter 3 needs at least 10 seconds.");
    ir.tracks[0]!.trailingGap = fromSeconds(3700);
    ir.markers.push(marker(3601));
    const chapters = exportChapters(ir);
    expect(chapters.valid).toBe(true);
    expect(chapters.text).toContain("01:00:01 Part 3601\n");
    expect(exportChapters(manifest(), "youtube", true).warnings.join(" ")).toContain("at least 3");
    expect(exportChapters(manifest(), "bilibili", true).text).toContain("00:00:02 ");
  });
  it.each(["capcut", "fcpxml", "xmeml", "otio", "edl", "manifest"] as const)(
    "exports primary clips from %s",
    async (fmt) => {
      const file = join(input, fmt === "capcut" ? "draft" : "test." + fmt);
      const [target] = await writeSerializedOutput(serializeTimeline(manifest(), fmt), file);
      const out = join(output + ".json");
      expect(
        await runCli(["chapters", target!, "--from", fmt, "--from-clips", "--format", "json", "-o", out]),
      ).toBe(0);
      expect(JSON.parse(readFileSync(out, "utf8")).chapters).toHaveLength(2);
    },
  );
});
