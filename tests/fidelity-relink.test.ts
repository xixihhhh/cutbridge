import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyDowngradeMarkers, auditConversionFidelity } from "../src/core/fidelity.js";
import { readTimelineFile } from "../src/core/formats.js";
import { toSeconds } from "../src/core/rational.js";
import { applyTimecodeOffset, relinkTimelineMedia } from "../src/core/relink.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");

describe("Fidelity Doctor, Auto-Downgrade Markers, Media Relinker & Timecode Offset", () => {
  it("audits proprietary CapCut effects and emits named timecoded downgrade markers without duplication", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const report = auditConversionFidelity(ir, "fcpxml");

    expect(report.grade).toBe("yellow");
    expect(report.score).toBeGreaterThanOrEqual(80);
    expect(report.summary.downgradedMarkersCount).toBe(2);
    expect(report.generatedMarkers.map((m) => m.name)).toContain(
      "[CutBridge] Downgraded capcut filter: Soft Glow Pro"
    );
    expect(report.generatedMarkers.map((m) => m.name)).toContain(
      "[CutBridge] Downgraded capcut sticker: Viral Arrow Bounce"
    );

    const once = applyDowngradeMarkers(ir, report);
    const twice = applyDowngradeMarkers(once, report);
    expect(once.markers.length).toBe(ir.markers.length + 2);
    expect(twice.markers.length).toBe(once.markers.length);
  });

  it("flags overlay/subtitle limitations when converting to CMX 3600 EDL", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const report = auditConversionFidelity(ir, "edl");
    expect(report.items.some((i) => i.feature.includes("Overlay tracks flattened"))).toBe(true);
    expect(report.items.some((i) => i.feature.includes("Subtitles require sidecar SRT"))).toBe(true);
    expect(report.generatedMarkers.length).toBeGreaterThanOrEqual(4);
  });

  it("relinks broken media paths recursively by basename and flags unresolved files", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "cutbridge-relink-"));
    try {
      const aRollDir = join(tempDir, "CameraA");
      const audioDir = join(tempDir, "Sound");
      mkdirSync(aRollDir, { recursive: true });
      mkdirSync(audioDir, { recursive: true });

      const hookFile = join(aRollDir, "Hook_Open.mov");
      const demoFile = join(aRollDir, "Studio_Demo_A.mov");
      const voFile = join(audioDir, "Voiceover_Master.wav");
      writeFileSync(hookFile, "dummy");
      writeFileSync(demoFile, "dummy");
      writeFileSync(voFile, "dummy");

      const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
      const res = relinkTimelineMedia(ir, tempDir);

      expect(res.relinkedCount).toBe(3);
      expect(res.unresolvedPaths.length).toBeGreaterThan(0);
      const hookAsset = res.ir.assets.find((a) => a.name === "Hook_Open.mov");
      expect(hookAsset?.path).toBe(hookFile);
      expect(hookAsset?.missing).toBe(false);

      // Verify media check triggers RED grade when files are still missing
      const audit = auditConversionFidelity(res.ir, "fcpxml", { checkMediaExists: true });
      expect(audit.grade).toBe("red");
      expect(audit.items.some((i) => i.category === "media" && i.level === "red")).toBe(true);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("applies positive and negative SMPTE & second timecode offsets accurately", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const origSrcIn = toSeconds(ir.tracks[0]!.clips[0]!.sourceIn);
    expect(origSrcIn).toBe(1);

    const shiftedPlus = applyTimecodeOffset(ir, "+01:00:00:00", "source");
    expect(toSeconds(shiftedPlus.tracks[0]!.clips[0]!.sourceIn)).toBe(3601);

    const shiftedMinus = applyTimecodeOffset(shiftedPlus, "-00:00:02:00", "source");
    expect(toSeconds(shiftedMinus.tracks[0]!.clips[0]!.sourceIn)).toBe(3599);

    const shiftedTimeline = applyTimecodeOffset(ir, "+2.5s", "timeline");
    expect(toSeconds(shiftedTimeline.tracks[0]!.clips[0]!.timelineIn)).toBe(2.5);
  });
});
