import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readTimelineFile } from "../src/core/formats.js";
import { computeTimelineDuration, getSubtitleClips } from "../src/core/ir.js";
import { fromSeconds, toSeconds } from "../src/core/rational.js";
import {
  batchConvertDirectory,
  concatTimelines,
  transformTimeline,
} from "../src/core/transform.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

describe("Programmatic Timeline Transform, Concat & Batch Pipeline", () => {
  it("conforms frame rate cleanly (29.97 → 30 and 30 → 24) while preserving contiguous cuts", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const to2997 = transformTimeline(ir, { targetFps: "29.97" });
    expect(to2997.ir.fps).toEqual({ num: 30000, den: 1001, dropFrame: true });

    const back30 = transformTimeline(to2997.ir, { targetFps: "30" });
    expect(back30.ir.fps).toEqual({ num: 30, den: 1, dropFrame: false });
    const v1 = back30.ir.tracks.find((t) => t.kind === "video")!;
    // Adjacent clips remain seamlessly connected without gaps
    for (let i = 1; i < v1.clips.length; i++) {
      expect(toSeconds(v1.clips[i]!.timelineIn)).toBeCloseTo(toSeconds(v1.clips[i - 1]!.timelineOut), 2);
    }

    const to24 = transformTimeline(ir, { targetFps: "24" });
    expect(to24.ir.fps).toEqual({ num: 24, den: 1, dropFrame: false });
    expect(Math.round(toSeconds(computeTimelineDuration(to24.ir)))).toBe(24);
  });

  it("reframes aspect ratio 16:9 → 9:16 in both fill (cover scale) and letterbox modes", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    expect(ir.width).toBe(1920);
    expect(ir.height).toBe(1080);

    const fillRes = transformTimeline(ir, { aspectRatio: "9:16", reframeMode: "fill" });
    expect(fillRes.ir.width).toBe(1080);
    expect(fillRes.ir.height).toBe(1920);
    // 16/9 / (9/16) = 3.1605 cover multiplier
    expect(fillRes.ir.tracks[0]!.clips[0]!.transform!.scaleX).toBeCloseTo(3.1605, 2);

    const lbRes = transformTimeline(ir, { aspectRatio: "9:16", reframeMode: "letterbox" });
    expect(lbRes.ir.width).toBe(1080);
    expect(lbRes.ir.height).toBe(1920);
    expect(lbRes.ir.tracks[0]!.clips[0]!.transform!.scaleX).toBeCloseTo(1.0, 2);
    expect(lbRes.ir.tracks[0]!.clips[0]!.metadata?.reframeMode).toBe("letterbox");
  });

  it("supports custom WxH, 1:1 square, and 4:5 portrait aspect ratio reframing", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const sq = transformTimeline(ir, { aspectRatio: "1:1", reframeMode: "fill" });
    expect(sq.ir.width).toBe(1080);
    expect(sq.ir.height).toBe(1080);
    expect(sq.ir.tracks[0]!.clips[0]!.transform!.scaleX).toBeCloseTo(16 / 9, 2);

    const custom = transformTimeline(ir, { aspectRatio: "2560x1080", reframeMode: "letterbox" });
    expect(custom.ir.width).toBe(2560);
    expect(custom.ir.height).toBe(1080);
  });

  it("conforms mismatched frame rates automatically during multi-timeline concat", () => {
    const { ir: t24 } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const conformed24 = transformTimeline(t24, { targetFps: "24" }).ir;
    const { ir: t30 } = readTimelineFile(SAMPLE_FCPXML);

    const merged = concatTimelines([conformed24, t30], {
      targetFps: "30",
      addChapterMarkers: false,
    });
    expect(merged.ir.fps).toEqual({ num: 30, den: 1, dropFrame: false });
    expect(toSeconds(computeTimelineDuration(merged.ir))).toBeCloseTo(45, 1);
    expect(merged.ir.markers.some((m) => m.name.includes("[Chapter"))).toBe(false);
  });

  it("auto-ripple-deletes gaps on V1 and shifts downstream tracks & markers in lockstep", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const v1 = ir.tracks.find((t) => t.kind === "video")!;
    // Remove middle clip (Bloopers_Filler.mov: 11s–14s) creating a 3-second hole
    v1.clips.splice(2, 1);

    const res = transformTimeline(ir, { rippleGaps: true });
    expect(res.stats.gapsRemovedCount).toBe(1);
    expect(res.stats.gapsRemovedSec).toBeCloseTo(3, 2);

    const nextV1 = res.ir.tracks.find((t) => t.kind === "video")!;
    expect(toSeconds(nextV1.clips[2]!.timelineIn)).toBeCloseTo(11, 2);
    expect(toSeconds(nextV1.clips[3]!.timelineOut)).toBeCloseTo(21, 2);
    // Downstream overlay clip that started at 15s should now start at 12s
    const v2 = res.ir.tracks.find((t) => t.kind === "overlay")!;
    expect(toSeconds(v2.clips[1]!.timelineIn)).toBeCloseTo(12, 2);
  });

  it("isolates and strips tracks via --only and --exclude filters", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);

    const onlyVidSub = transformTimeline(ir, { onlyTracks: ["video", "subtitle"] });
    expect(onlyVidSub.ir.tracks.map((t) => t.kind)).toEqual(["video", "subtitle"]);

    const noBgmOverlay = transformTimeline(ir, { excludeTracks: ["bgm", "overlay"] });
    expect(noBgmOverlay.ir.tracks.some((t) => t.kind === "bgm" || t.kind === "overlay")).toBe(false);
    expect(noBgmOverlay.ir.tracks.some((t) => t.kind === "voiceover")).toBe(true);
  });

  it("concatenates multiple timelines end-to-end with exact rational timecode recalculation & chapter markers", () => {
    const { ir: part1 } = readTimelineFile(SAMPLE_CAPCUT_DIR); // 24s
    const { ir: part2 } = readTimelineFile(SAMPLE_FCPXML); // 21s

    const merged = concatTimelines([part1, part2], {
      name: "Combined_Episode",
      gapSec: 1,
      addChapterMarkers: true,
    });

    expect(merged.ir.name).toBe("Combined_Episode");
    // 24s + 1s gap + 21s = 46s
    expect(toSeconds(computeTimelineDuration(merged.ir))).toBeCloseTo(46, 2);
    expect(merged.segmentOffsets.length).toBe(2);
    expect(merged.segmentOffsets[0]!.timecode).toBe("00:00:00:00");
    expect(merged.segmentOffsets[1]!.timecode).toBe("00:00:25:00");

    // V1 clips joined (5 + 4 = 9) and subtitles joined (5 + 5 = 10)
    expect(merged.ir.tracks.find((t) => t.kind === "video")!.clips.length).toBe(9);
    expect(getSubtitleClips(merged.ir).length).toBe(10);
    // Chapter markers inserted at both boundaries
    expect(merged.ir.markers.some((m) => m.name.includes("[Chapter 1]"))).toBe(true);
    expect(merged.ir.markers.some((m) => m.name.includes("[Chapter 2]"))).toBe(true);
  });

  it("batch-converts a mixed directory of CapCut drafts & FCPXML files with summary report", async () => {
    const root = mkdtempSync(join(tmpdir(), "cutbridge-batch-"));
    try {
      const inDir = join(root, "inputs");
      const outDir = join(root, "outputs");
      const draftDir = join(inDir, "MyCapCutDraft");
      const encDir = join(inDir, "EncryptedDraft");
      mkdirSync(draftDir, { recursive: true });
      mkdirSync(encDir, { recursive: true });

      writeFileSync(
        join(draftDir, "draft_content.json"),
        readFileSync(join(SAMPLE_CAPCUT_DIR, "draft_content.json"), "utf8")
      );
      writeFileSync(join(inDir, "edited.fcpxml"), readFileSync(SAMPLE_FCPXML, "utf8"));
      writeFileSync(
        join(encDir, "draft_content.json"),
        "U2FsdGVkX19lbmNyeXB0ZWQtY2FwY3V0LWRyYWZ0LWRhdGE="
      );

      const report = await batchConvertDirectory(inDir, {
        to: "otio",
        outDir,
        runLint: true,
        transform: { targetFps: "30" },
      });

      expect(report.total).toBe(3);
      expect(report.succeeded).toBe(2);
      expect(report.failed).toBe(1);
      expect(existsSync(join(outDir, "MyCapCutDraft.otio"))).toBe(true);
      expect(existsSync(join(outDir, "edited.otio"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
