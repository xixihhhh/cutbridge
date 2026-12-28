import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { formatConformance, runConformance } from "../src/conformance.js";
import { parseTimelineString, readTimelineFile, serializeTimeline } from "../src/core/formats.js";
import { parseMarkersCsv } from "../src/adapters/markers-csv.js";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const { reference, ...publicData } = JSON.parse(readFileSync("docs/conformance-matrix.json", "utf8"));
const cli = resolve("dist/cli.js");
const text = (path: string) => readFileSync(path, "utf8");

describe("NLE conformance matrix", () => {
  it("reproduces every published cell without optional tools", async () => {
    const report = await runConformance(version);
    expect(JSON.parse(JSON.stringify(report))).toEqual(publicData);
    expect(report.errors).toBe(0);
    expect(report.cases.map(c => c.file).sort()).toEqual(readdirSync("conformance/corpus").sort());
    expect(new Set(report.cases.map(c => c.sha256)).size).toBe(report.summary.total);
    expect(report.summary.total - report.summary.rejected).toBeGreaterThanOrEqual(50);
    expect(report.summary.fail).toBeGreaterThan(0);
    expect(Object.values(report.byCategory).reduce((sum, c) => sum + c.total, 0)).toBe(report.summary.total);
    expect(reference.otio).toBe("0.18.1");
    expect(Object.keys(reference.samples)).toHaveLength(report.summary.total - report.summary.rejected);
    expect(formatConformance(report)).toContain("Pass / Degraded (Fix Markers) / Rejected (Input Boundary) / Fail");
    for (const row of report.cases) {
      expect(row.results.map(r => r.target)).toEqual(["otio", "fcpxml", "xmeml", "capcut", "manifest"]);
      for (const cell of row.results) {
        expect(cell.commercialNle).toBe("Unverified in Commercial NLE");
        if (row.reject) {
          expect(row.inputBoundary?.code).toBe(row.reject);
          expect(cell).toMatchObject({ status: "rejected", readbackFrames: null, frameDelta: null, fixMarkers: 0 });
        } else {
          expect(cell.frameDelta).toBe(cell.readbackFrames! - row.frames!);
          expect(cell.warningCodes.length === 0).toBe(cell.status === "pass");
          expect(cell.fixMarkers).toBeGreaterThanOrEqual(cell.warningCodes.length);
          expect(cell.redCodes.length > 0).toBe(cell.status === "fail");
          if (cell.frameDelta) expect(cell.status).toBe("fail");
        }
      }
    }
    const sample = (id: string) => report.cases.find(c => c.id === id)!;
    const first = (id: string) => sample(id).results[0]!;
    expect(first("head-dissolve")).toMatchObject({ readbackFrames: 50, frameDelta: -8 });
    expect(first("nested-trim").frameDelta).toBe(60);
    expect(first("dual-overlap").maxCutDelta).toBeGreaterThan(0);
    expect(first("phone-vfr").warningCodes).toContain("vfr");
    expect(first("ramp-up").warningCodes).toContain("nonlinear-or-non-forward-timemap");
    expect(first("offline-file").redCodes).toContain("offline-media");
    expect(first("mic-late").warningCodes).toContain("offset");
    expect(sample("mic-late").sync?.offsets).toEqual([3840, 0]);
    expect(sample("mic-early").sync?.offsets).toEqual([-3840, 0]);
    expect(sample("mic-slate").sync?.offsets).toEqual([0, 0]);
    expect(first("mic-swap").redCodes).toContain("wrong-track");
    expect(first("mic-duplicate").warningCodes).toContain("ambiguous");
    expect(sample("same-take").candidates).toEqual(["A/take.mov", "B/take.mov"]);
    expect(sample("me-stems").results[1]!.warningCodes).toContain("stem-label-changed");
    expect(first("tail-dissolve").readbackFrames).toBe(50);
    expect(reference.samples["tail-dissolve"].otio.frames).toBe(59);
    expect(reference.samples["tail-gap"].xmeml.frames).toBe(67);
  }, 60000);

  it("copies a real source, five parseable targets and a time-anchored sidecar without overwriting files", async () => {
    const directory = mkdtempSync(join(tmpdir(), "cutbridge-corpus-"));
    try {
      const id = "mic-late";
      const file = (part: string) => join(directory, id, part);
      const report = await runConformance(version, { id, output: directory });
      expect(report.summary).toMatchObject({ total: 1, fail: 1 });
      expect(JSON.parse(text(join(directory, "conformance-matrix.json")))).toEqual(JSON.parse(JSON.stringify(report)));
      expect(text(file(id + ".otio"))).toBe(text("conformance/corpus/" + id + ".otio"));
      for (const name of ["target.otio", "target.fcpxml", "target.xml", "draft", "target.shot-manifest.json"]) {
        expect(readTimelineFile(file(name)).ir.tracks.length).toBeGreaterThan(0);
      }
      const markers = parseMarkersCsv(text(file("otio.fixes.csv")), { num: 25, den: 1 });
      expect(markers).toMatchObject([{ time: { value: 0 }, name: "Fix · offset", color: "red" }]);
      expect(markers[0]!.note).toContain("3840 samples earlier");
      const sentinel = join(directory, "keep.txt");
      writeFileSync(sentinel, "keep");
      await expect(runConformance(version, { output: directory })).rejects.toThrow("empty output directory");
      expect(text(sentinel)).toBe("keep");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("retains FCP7 DF and NDF labels, including the numeric frame field", () => {
    for (const [id, frame, label] of [["df-hour", 107892, "01:00:00;00"], ["ndf-hour", 108000, "01:00:00:00"]] as const) {
      const { ir } = readTimelineFile("conformance/corpus/" + id + ".otio");
      const xml = serializeTimeline(ir, "xmeml").content;
      expect(xml).toContain("<frame>" + frame + "</frame>");
      const back = parseTimelineString(xml);
      expect(back.fps).toEqual(ir.fps);
      expect(back.startTimecode).toEqual(label);
    }
    for (const name of ["unsafe-otio.otio", "unsafe-xml.fcpxml", "bad-smpte.xml"]) {
      expect(() => readTimelineFile("conformance/corpus/" + name)).toThrow(/Unsafe time|Invalid SMPTE/);
    }
  });

  it("runs copied commands from another working directory, even with no ffprobe or Python on PATH", () => {
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, "conformance", ...args], {
      cwd: tmpdir(), env: { ...process.env, PATH: "" }, encoding: "utf8", maxBuffer: 1024 * 1024,
    });
    const result = run("run", "--json");
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(publicData);
    expect(run("run", "--case", "head-dissolve", "--strict").status).toBe(1);
    expect(run("run", "--case", "json-nan", "--strict").status).toBe(0);
    expect(run("run", "--case", "unknown").status).toBe(1);
    expect(run("run", "--to", "edl").status).toBe(1);
    expect(run("run", "--output").status).toBe(1);
    expect(run("run", "--case=../../outside").status).toBe(1);
    expect(run("wrong").status).toBe(1);
    const one = JSON.parse(execFileSync(process.execPath, [cli, "conformance", "run", "--case", "ar-rtl",
      "--to", "shot-manifest", "--json"], { encoding: "utf8" }));
    expect(one.summary).toMatchObject({ total: 1, pass: 1 });
    expect(one.cases[0].results).toHaveLength(1);
  }, 60000);
});
