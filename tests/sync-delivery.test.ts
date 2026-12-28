import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterAll, describe, it, expect } from "vitest";
import { runCli } from "../src/cli.js";
import { executeCutBridgeTool } from "../src/mcp/protocol.js";
import { parseEdl, serializeEdl } from "../src/adapters/edl.js";
import { parseTimelineString } from "../src/core/formats.js";
import { diagnoseMedia, inspectMediaFile } from "../src/core/media-diagnostics.js";
import { toFrames, toMicroseconds, toSeconds } from "../src/core/rational.js";
import { renderSyncHtml } from "../src/core/sync-report.js";
import { serializeFixMarkers, writeSyncOutputs } from "../src/core/sync-fixes.js";
import type { SyncReport } from "../src/core/verify-sync.js";

const path = mkdtempSync(join(tmpdir(), "cb-evidence-"));
const file = (n: string) => join(path, n);
afterAll(() => rmSync(path, { recursive: true, force: true }));
const hasMedia = ["ffmpeg", "ffprobe"].every((cmd) => spawnSync(cmd, ["-version"]).status === 0);
const report: SyncReport = {
  schema: "cutbridge.verify-sync.v1", status: "fail", sampleRate: 48000, toleranceSamples: 240,
  searchSamples: 4800, windowMs: 10, videoFps: [30000, 1001], dropFrame: true, startTimecode: "01:00:00;00",
  cuts: [{ id: "shot</script><img src=x onerror=alert(1)>", programSamples: [0, 96000], sourceSamples: [0, 96000],
    lockedByEditor: true, audioLeadSamples: 0, track: "Presenter", status: "fail", windows: 200,
    passWindows: 198, reviewWindows: 0, failedWindows: 2, findings: [
      { status: "fail", code: "offset", startSample: 48000, endSample: 48480, offsetSamples: -720 },
      { status: "fail", code: "wrong-track", startSample: 72000, endSample: 72480, matchedTrack: "Guest|D:9\n002" },
    ] }],
  uncovered: [[96000, 100000]],
};

describe("sync evidence", () => {
  it("escapes hostile labels, signs delays and shows actual coverage", () => {
    const html = renderSyncHtml(report);
    expect(html).toContain("-15.000 ms · -720 samples");
    expect(html).toContain("720 samples later");
    expect(html).toContain("Review coverage");
    expect(html).not.toContain("<img");
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain("script-src 'sha256-");
    expect(html).toContain("01:00:00;29");
  });

  it.each(["edl", "fcpxml", "json"] as const)("reads a %s marker list without spurious footage", (format) => {
    const raw = serializeFixMarkers(report, format);
    const ir = parseTimelineString(raw);
    expect(ir.markers).toHaveLength(3);
    expect(ir.tracks.flatMap(t => t.clips)).toHaveLength(0);
    expect(ir.markers[0]!.name).toContain("-15.000 ms");
    expect(ir.markers[1]!.note).toContain("Presenter");
    expect(ir.markers[2]!.name).toContain("uncovered");
    if (format === "json") {
      expect(toMicroseconds(ir.markers[0]!.time)).toBe(1000000);
      expect(toMicroseconds(ir.markers[0]!.duration!)).toBe(10000);
    } else {
      expect(ir.startTimecode).toBe("01:00:00;00");
      expect(toFrames(ir.markers[0]!.time, ir.fps)).toBe(29);
      expect(toFrames(ir.markers[0]!.duration!, ir.fps)).toBe(2);
    }
    if (format === "edl") {
      expect(raw).toMatch(/001\s+001\s+V\s+C\s+01:00:00;29/);
      expect(raw).toContain("|C:ResolveColorRed |M:");
      expect(raw).toContain("|C:ResolveColorYellow |M:");
      expect(raw).not.toContain("|D:9");
    }
  });

  it("does not clobber a pre-existing or duplicate output, even on a later error", async () => {
    writeFileSync(file("old.edl"), "keep");
    const out = { path: file("new.html"), content: "html" };
    await expect(writeSyncOutputs([out, { path: file("old.edl"), content: "edl" }])).rejects.toThrow();
    await expect(writeSyncOutputs([out, out])).rejects.toThrow();
    expect(existsSync(out.path)).toBe(false);
    expect(readFileSync(file("old.edl"), "utf8")).toBe("keep");
  });

  it.skipIf(!hasMedia)("preserves CLI dispositions when writing reports and marker lists", async () => {
    execFileSync(process.execPath, ["examples/verify-sync/create.mjs", file("sync")]);
    for (const [name, code, total] of [["clean", 0, 0], ["handoff", 1, 3], ["silence", 2, 1]] as const) {
      const html = file(name + ".html"), edl = file(name + ".edl");
      expect(await runCli(["verify-sync", file("sync/" + name + ".json"), "--html", html,
        "--markers-out", edl, "--fps", "25", "--start-tc", "01:00:00:00"])).toBe(code);
      expect(readFileSync(html, "utf8")).toContain("25 fps NDF");
      const ir = parseEdl(readFileSync(edl, "utf8"));
      expect(ir.markers).toHaveLength(total);
      if (total) expect(toSeconds(ir.markers[0]!.time)).toBe(6);
    }
  }, 30000);
});

describe("CMX channel assignments", () => {
  it("preserves combined A/V, A2, AUD and independent video lanes through round trips", () => {
    const edit = "C        00:00:00:00 00:00:03:00 01:00:00:00 01:00:03:00";
    const ir = parseEdl(`TITLE: Test
FCM: NON-DROP FRAME
001  ONE AA/V ${edit}
AUD 3 4
* FROM CLIP NAME: Camera
* SOURCE FILE: cam.mov
002  TWO V2 ${edit}
* SOURCE FILE: alt.mov
003  MIX A2 C        00:00:00:00 00:00:02:00 01:00:03:00 01:00:05:00
* SOURCE FILE: wav.wav
`);
    for (const timeline of [ir, parseEdl(serializeEdl(ir))]) {
      const clips = timeline.tracks.flatMap(t => t.clips);
      expect(new Set(clips.map(c => c.id)).size).toBe(7);
      expect(timeline.tracks.map(t => t.id)).toEqual(["v1", "v2", "a1", "a2", "a3", "a4"]);
      expect(timeline.tracks[3]?.clips.map(c => c.sourcePath)).toEqual(["cam.mov", "wav.wav"]);
      expect(timeline.tracks[1]?.kind).toBe("overlay");
      expect(timeline.startTimecode).toBe("01:00:00:00");
      expect(toSeconds(clips[0]!.timelineIn)).toBe(0);
    }
    expect(serializeEdl(ir)).toMatch(/\bA2\s+C/);
  });
});

describe("media diagnostics", () => {
  it("exposes all four risks without opening paths in MCP inline content", async () => {
    const content = JSON.stringify({ name: "offline", fps: 25, tracks: [], materials: { videos: [
      { id: "a", path: "one.mp4", fps: 25, color_space: "bt709", is_vfr: true, sample_rate: 44100 },
      { id: "b", path: "two.mp4", fps: 24, color_space: "bt2020", audio_sample_rate: 48000 },
    ] } });
    const data = JSON.parse(await executeCutBridgeTool("inspect_timeline", { content, checkMediaExists: false }));
    expect(data.mediaDiagnostics.assets[0].probe).toBe("not-requested");
    expect(data.mediaDiagnostics.warnings.map((w: { code: string }) => w.code)).toEqual([
      "vfr", "mixed-frame-rates", "mixed-color-spaces", "mixed-sample-rates",
    ]);
    const timeline = parseTimelineString(content);
    timeline.assets[0]!.path = "https://invalid.example/no-fetch.mp4";
    timeline.assets[1]!.path = "../outside.mov";
    expect(diagnoseMedia(timeline, { root: path }).assets.map(a => a.probe)).toEqual(["skipped", "outside-project"]);
  });

  it.skipIf(!hasMedia)("probes packet cadence, color and sample rates from actual local media", async () => {
    for (const [id, hz, color] of [["a", "48000", "bt709"], ["b", "44100", "bt2020nc"]] as const) {
      execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=black:s=32x32:r=25:d=1",
        "-f", "lavfi", "-i", "anullsrc=r=" + hz + ":cl=mono:d=1",
        ...(id === "b" ? ["-vf", "select=not(eq(n\\,10))", "-fps_mode", "vfr"] : []),
        "-c:v", "mpeg4", "-c:a", "aac", "-colorspace", color, "-color_primaries", id === "a" ? "bt709" : "bt2020",
        "-color_trc", "bt709", "-movflags", "+write_colr", file(id + ".mp4")]);
    }
    expect(inspectMediaFile(file("a.mp4"))?.mediaDiagnostics.assets[0]?.vfr).toBe("no-variation-observed");
    const direct = execFileSync(process.execPath, ["dist/cli.js", "inspect", file("a.mp4"), "--json"], { encoding: "utf8" });
    expect(JSON.parse(direct)).toMatchObject({ sourceFormat: "media", mediaChecked: true });
    const inputPath = file("check.json");
    writeFileSync(inputPath, JSON.stringify({ fps: 25, tracks: [], materials: {
      videos: ["a", "b"].map(id => ({ id, path: id + ".mp4" })),
    } }));
    const data = JSON.parse(await executeCutBridgeTool("inspect_timeline", { inputPath }));
    expect(data.mediaDiagnostics.warnings).toHaveLength(4);
    expect(data.mediaDiagnostics.assets[1]).toMatchObject({ source: "ffprobe", vfr: "suspected", sampleRates: [44100] });
  }, 30000);
});
