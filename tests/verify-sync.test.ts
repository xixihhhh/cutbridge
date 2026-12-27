import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executeCutBridgeTool } from "../src/mcp/protocol.js";
import { verifySyncPcm, type SyncPlan, syncPlanFromTimeline } from "../src/core/verify-sync.js";
import { verifySyncFile } from "../src/core/sync-media.js";
import { readTimelineFile } from "../src/core/formats.js";
import { runCli } from "../src/cli.js";

const ffmpeg = ["ffmpeg", "ffprobe"].every((cmd) => spawnSync(cmd, ["-version"]).status === 0);
const opus = ffmpeg && spawnSync("ffmpeg", ["-encoders"], { encoding: "utf8" }).stdout.includes("libopus");
const root = mkdtempSync(join(tmpdir(), "sync-test-"));
const dir = join(root, "sync");
const path = (name: string) => join(dir, name);
const plan = (name: string) => JSON.parse(readFileSync(path(name + ".json"), "utf8"));
function pcm(file: string) {
  const b = readFileSync(path(file)).subarray(44);
  return new Int16Array(b.buffer, b.byteOffset, b.length / 2);
}
function refs(input: Record<string, string>) {
  return Object.fromEntries(Object.entries(input).map(([name, file]) => [name, pcm(file)]));
}
beforeAll(() => execFileSync(process.execPath, ["examples/verify-sync/create.mjs", dir]));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const cases = [
  ["clean", "pass", -1],
  ["late", "fail", 2],
  ["wrong-mic", "fail", 3],
  ["short", "fail", 2],
  ["silence", "review", 2],
  ["applause", "review", 2],
  ["duplicate", "review", 2],
  ["bleed", "review", 2],
] as const;
describe("five edits, three sources, sample clock evidence", () => {
  it.each(cases)("audits %s without any external decoder", (name, verdict, index) => {
    const input = plan(name);
    const before = JSON.stringify(input);
    const result = verifySyncPcm(input, refs(input.tracks), pcm(input.export));
    expect(JSON.stringify(input)).toEqual(before);
    expect(result.status).toBe(verdict);
    expect(result.cuts.reduce((n, c) => n + c.windows, 0)).toBe(1500);
    if (name === "clean") {
      expect(result.cuts.every((c) => c.passWindows === 300 && c.lockedByEditor)).toBe(true);
      expect(result.cuts[1]?.audioLeadSamples).toBe(960);
      return;
    }
    expect(result.cuts[index]?.status).toBe(verdict);
    if (name === "late")
      expect(result.cuts[2]).toMatchObject({
        failedWindows: 300,
        audioOffsetSamples: 3840,
        findings: [{ code: "offset", startSample: 288000, endSample: 432000, offsetSamples: 3840 }],
      });
    if (name === "wrong-mic")
      expect(result.cuts[3]?.findings[0]).toMatchObject({ code: "wrong-track", matchedTrack: "A" });
    if (name === "short")
      expect(result.cuts[2]).toMatchObject({
        failedWindows: 1,
        findings: [{ startSample: 288000, endSample: 288480, code: "wrong-track" }],
      });
    if (verdict === "review") expect(result.cuts[index]?.passWindows).toBe(0);
  });
  it("catches a substitution straddling two windows and a non-central delay within one second", () => {
    const input = plan("clean"),
      program = pcm(input.export),
      tracks = refs(input.tracks);
    program.set(tracks.A!.subarray(144240, 144720), 288240);
    program.set(tracks.C!.subarray(144000 + 9600 - 3840, 144000 + 19200 - 3840), 288000 + 9600);
    const audit = verifySyncPcm(input, tracks, program).cuts[2]!;
    expect(audit.findings.some((x) => x.code === "wrong-track" && x.startSample === 288240)).toBe(true);
    expect(audit.findings.some((x) => x.code === "offset" && x.offsetSamples === 3840)).toBe(true);
  });
  it("marks missing coverage, missing sources, unmeasured picture and unsupported speed for review", () => {
    const input: SyncPlan = plan("clean");
    const program = pcm("clean.wav"),
      tracks = refs(plan("clean").tracks);
    input.cuts[0]!.speed = 2;
    input.cuts[1]!.picture = { track: "camera", sourceFrames: [0, 75] };
    delete tracks.C;
    input.cuts.pop();
    const audit = verifySyncPcm(input, tracks, program);
    expect(audit.status).toBe("review");
    expect(audit.cuts.map((cut) => cut.status)).toEqual(["review", "review", "review", "pass"]);
    expect(audit.uncovered).toEqual([[576000, 720000]]);
    input.cuts[0]!.sourceSamples[0] = 1.1;
    expect(() => verifySyncPcm(input, tracks, program)).toThrow(/Invalid cut/);
  });
  it("reads OTIO/FCPXML edit decisions without endorsing curves or mixed clips", () => {
    const ir = readTimelineFile("examples/sample-edited.fcpxml").ir;
    const video = ir.tracks.find((t) => t.kind === "video")!;
    const sync = syncPlanFromTimeline(ir, 48000, video.id);
    expect(sync.cuts[1]!.speed).toBe(1.25);
    expect(sync.cuts).toHaveLength(video.clips.length);
  });
  it("rejects unsafe manifest references before opening media outside the plan", () => {
    writeFileSync(path("bad.json"), JSON.stringify({ ...plan("clean"), export: "../program.mp4" }));
    expect(() => verifySyncFile(path("bad.json"))).toThrow(/leaves/);
  });
});

describe.skipIf(!ffmpeg)("FFmpeg decode and MCP", () => {
  it("returns the same fail and review through actual file, CLI and MCP paths", async () => {
    const result = JSON.parse(await executeCutBridgeTool("verify_sync", { planPath: path("late.json") }));
    expect(result.cuts[2].audioOffsetSamples).toBe(3840);
    expect(result.referenceSha256.C).toMatch(/^[0-9a-f]{64}$/);
    for (const [name, code] of [
      ["clean", 0],
      ["short", 1],
      ["duplicate", 2],
    ] as const)
      expect(await runCli(["verify-sync", path(name + ".json")])).toBe(code);
  }, 30000);

  it.skipIf(!opus).each(cases)(
    "checks a 96 kbps Opus %s round trip",
    (name, verdict, index) => {
      execFileSync("ffmpeg", [
        "-nostdin",
        "-v",
        "error",
        "-i",
        path(name + ".wav"),
        "-c:a",
        "libopus",
        "-b:a",
        "96k",
        path(name + ".ogg"),
      ]);
      const result = verifySyncFile(path(name + ".json"), { exportPath: name + ".ogg" });
      expect(result.status).toBe(verdict);
      if (index >= 0) expect(result.cuts[index]?.status).toBe(verdict);
      if (name === "late") expect(result.cuts[2]?.audioOffsetSamples).toBe(3840);
    },
    30000,
  );

  it("decodes display timestamps and catches audio and picture both late by two frames", () => {
    const original = plan("late");
    const frames = Buffer.alloc(375 * 16 * 9);
    let seed = 27;
    for (let i = 0; i < frames.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      frames[i] = seed >>> 24;
    }
    const render = (video: Buffer, filename: string) => {
      execFileSync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-f",
          "rawvideo",
          "-pixel_format",
          "gray",
          "-video_size",
          "16x9",
          "-framerate",
          "25",
          "-i",
          "pipe:0",
          "-i",
          path("late.wav"),
          "-c:v",
          "ffv1",
          "-c:a",
          "pcm_s16le",
          path(filename),
        ],
        { input: video },
      );
    };
    render(frames, "camera.mkv");
    const delivered = Buffer.from(frames);
    frames.copy(delivered, 150 * 144, 73 * 144, 148 * 144);
    render(delivered, "output.mkv");
    original.videoFps = [25, 1];
    original.cameras = { camera: "camera.mkv" };
    original.export = "output.mkv";
    original.cuts[2].picture = { track: "camera", sourceFrames: [75, 150] };
    writeFileSync(path("picture.json"), JSON.stringify(original));
    const audit = verifySyncFile(path("picture.json")).cuts[2]!;
    expect(audit.picture).toMatchObject({ status: "fail", frames: 75, offsetSamples: 3840 });
    expect(audit.audioStatus).toBe("fail");
    expect(audit.audioMinusPictureSamples).toBe(0);
    expect(audit.status).toBe("fail");
  }, 30000);
});
