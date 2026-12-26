import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readTimelineFile } from "../src/core/formats.js";
import { type TimelineIR } from "../src/core/ir.js";
import { formatLintTerminal, lintTimeline } from "../src/core/linter.js";
import { fromFrames, fromSeconds, rational, zeroTime } from "../src/core/rational.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");

function makeBaseIr(): TimelineIR {
  const fps = { num: 30, den: 1, dropFrame: false };
  return {
    schemaVersion: "1.0",
    id: "lint-base",
    name: "LintTestSequence",
    sourceFormat: "fcpxml",
    fps,
    width: 1920,
    height: 1080,
    assets: [
      {
        id: "a1",
        name: "ClipA.mov",
        path: "/media/ClipA.mov",
        mediaType: "video",
        duration: fromSeconds(10, fps),
      },
      {
        id: "a2",
        name: "ClipB.mov",
        path: "/media/ClipB.mov",
        mediaType: "video",
        duration: fromSeconds(10, fps),
      },
    ],
    tracks: [
      {
        id: "v1",
        name: "V1 Main",
        kind: "video",
        index: 0,
        clips: [
          {
            id: "c1",
            name: "ClipA.mov",
            assetId: "a1",
            sourcePath: "/media/ClipA.mov",
            sourceIn: zeroTime(30),
            sourceOut: fromSeconds(3, fps),
            timelineIn: zeroTime(30),
            timelineOut: fromSeconds(3, fps),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
          },
          {
            id: "c2",
            name: "ClipB.mov",
            assetId: "a2",
            sourcePath: "/media/ClipB.mov",
            sourceIn: zeroTime(30),
            sourceOut: fromSeconds(3, fps),
            timelineIn: fromSeconds(3, fps),
            timelineOut: fromSeconds(6, fps),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
          },
        ],
      },
    ],
    markers: [],
  };
}

describe("Deterministic NLE Pre-Delivery Linter (cutbridge lint)", () => {
  it("passes cleanly with zero issues on bundled sample CapCut draft", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const report = lintTimeline(ir);
    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(formatLintTerminal(report, false)).toContain("PASS (0 issues)");
  });

  it("detects 1–3 frame flash gaps (black frames) while ignoring intentional large gaps", () => {
    const ir = makeBaseIr();
    // Insert a 2-frame black gap between ClipA (ends at 90f) and ClipB (starts at 92f)
    ir.tracks[0]!.clips[1]!.timelineIn = fromFrames(92, ir.fps);
    ir.tracks[0]!.clips[1]!.timelineOut = fromFrames(182, ir.fps);

    const report = lintTimeline(ir);
    const gap = report.issues.find((i) => i.ruleId === "flash-gap");
    expect(gap).toBeTruthy();
    expect(gap?.details?.gapFrames).toBe(2);

    // 10-frame intentional pause should NOT trigger flash-gap (default max 3 frames)
    const irLargeGap = makeBaseIr();
    irLargeGap.tracks[0]!.clips[1]!.timelineIn = fromFrames(100, ir.fps);
    irLargeGap.tracks[0]!.clips[1]!.timelineOut = fromFrames(190, ir.fps);
    expect(lintTimeline(irLargeGap).issues.some((i) => i.ruleId === "flash-gap")).toBe(false);
  });

  it("detects same-track clip overlaps as errors", () => {
    const ir = makeBaseIr();
    ir.tracks[0]!.clips[1]!.timelineIn = fromSeconds(2.5, ir.fps);
    ir.tracks[0]!.clips[1]!.timelineOut = fromSeconds(5.5, ir.fps);

    const report = lintTimeline(ir);
    expect(report.passed).toBe(false);
    expect(report.errorCount).toBeGreaterThanOrEqual(1);
    const ov = report.issues.find((i) => i.ruleId === "clip-overlap");
    expect(ov?.severity).toBe("error");
    expect(ov?.details?.overlapMs).toBe(500);
  });

  it("detects out-of-bounds source trims past asset duration and inverted source ranges", () => {
    const ir = makeBaseIr();
    // Asset duration is 10s; trim out to 14s
    ir.tracks[0]!.clips[0]!.sourceOut = fromSeconds(14, ir.fps);
    // Second clip has sourceOut <= sourceIn
    ir.tracks[0]!.clips[1]!.sourceIn = fromSeconds(5, ir.fps);
    ir.tracks[0]!.clips[1]!.sourceOut = fromSeconds(4, ir.fps);

    const report = lintTimeline(ir);
    const oob = report.issues.filter((i) => i.ruleId === "source-out-of-bounds");
    expect(oob.length).toBe(2);
    expect(report.passed).toBe(false);
  });

  it("detects mixed frame-rate mismatches via asset fps and off-grid fractional frames", () => {
    const ir = makeBaseIr();
    ir.assets[0]!.fps = { num: 24, den: 1, dropFrame: false };
    // Put clip 2 at 3.016s (half a frame off a 30fps boundary)
    ir.tracks[0]!.clips[1]!.timelineIn = rational(3016, 1000);
    ir.tracks[0]!.clips[1]!.timelineOut = rational(6016, 1000);

    const report = lintTimeline(ir);
    const mixed = report.issues.filter((i) => i.ruleId === "mixed-framerate");
    expect(mixed.length).toBeGreaterThanOrEqual(2);
  });

  it("detects muted master tracks and all-disabled clips on master tracks", () => {
    const ir = makeBaseIr();
    ir.tracks[0]!.muted = true;
    const r1 = lintTimeline(ir);
    expect(r1.issues.some((i) => i.ruleId === "muted-master-track")).toBe(true);

    const ir2 = makeBaseIr();
    for (const c of ir2.tracks[0]!.clips) c.enabled = false;
    const r2 = lintTimeline(ir2);
    expect(r2.issues.some((i) => i.ruleId === "muted-master-track")).toBe(true);
  });

  it("detects offline/missing local media paths when checkMediaExists is enabled", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cutbridge-lint-media-"));
    try {
      const existingFile = join(tmp, "ClipA.mov");
      writeFileSync(existingFile, "data");

      const ir = makeBaseIr();
      ir.assets[0]!.path = existingFile;
      ir.assets[1]!.path = join(tmp, "Missing_ClipB.mov");

      const report = lintTimeline(ir, { checkMediaExists: true });
      const offline = report.issues.filter((i) => i.ruleId === "offline-media");
      expect(offline.length).toBe(1);
      expect(offline[0]!.message).toContain("Missing_ClipB.mov");
      expect(report.passed).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects unreadable high-CPS (>25 chars/sec) captions and <0.6s flash captions", () => {
    const ir = makeBaseIr();
    ir.tracks.push({
      id: "t1",
      name: "T1 Subtitles",
      kind: "subtitle",
      index: 0,
      clips: [
        {
          id: "sub-fast",
          name: "Fast line",
          sourceIn: zeroTime(30),
          sourceOut: fromSeconds(1, ir.fps),
          timelineIn: zeroTime(30),
          timelineOut: fromSeconds(1, ir.fps),
          speed: 1,
          volumeDb: 0,
          opacity: 1,
          enabled: true,
          text: "This subtitle line has way too many characters to read in just one second!",
        },
        {
          id: "sub-flash",
          name: "Blink",
          sourceIn: zeroTime(30),
          sourceOut: rational(4, 10),
          timelineIn: fromSeconds(2, ir.fps),
          timelineOut: rational(24, 10),
          speed: 1,
          volumeDb: 0,
          opacity: 1,
          enabled: true,
          text: "Hi!",
        },
      ],
    });

    const report = lintTimeline(ir);
    expect(report.issues.some((i) => i.ruleId === "subtitle-high-cps" && i.clipId === "sub-fast")).toBe(true);
    expect(report.issues.some((i) => i.ruleId === "subtitle-flash-caption" && i.clipId === "sub-flash")).toBe(true);
    const term = formatLintTerminal(report, false);
    expect(term).toContain("[subtitle-high-cps]");
    expect(term).toContain("[subtitle-flash-caption]");
  });

  it("returns non-zero exit code from `cutbridge lint` when errors or --strict warnings exist", async () => {
    const { runCli } = await import("../src/cli.js");
    const tmp = mkdtempSync(join(tmpdir(), "cutbridge-lint-cli-"));
    try {
      const badSrt = join(tmp, "fast.srt");
      writeFileSync(
        badSrt,
        "1\n00:00:00,000 --> 00:00:00,400\nWay too fast flash caption text for readers!\n"
      );
      // Warning only: passes without --strict, fails with --strict
      expect(await runCli(["lint", badSrt, "--no-color"])).toBe(0);
      expect(await runCli(["lint", badSrt, "--strict", "--no-color"])).toBe(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
