import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { parseTimelineString, readTimelineFile, serializeTimeline } from "../src/core/formats.js";
import { type TimelineIR, computeTimelineDuration, getSubtitleClips } from "../src/core/ir.js";
import { lintTimeline } from "../src/core/linter.js";
import { FPS_PRESETS, fromSeconds, toSeconds, zeroTime } from "../src/core/rational.js";
import { diffTimelines } from "../src/core/diff.js";
import { rippleTimeline } from "../src/core/ripple.js";
import { handleMcpMessage } from "../src/mcp/protocol.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

function buildRippleFixture(): TimelineIR {
  const fps = FPS_PRESETS["30"]!;
  const s = (sec: number) => fromSeconds(sec, fps);
  return {
    schemaVersion: "1.0",
    id: "ripple-fixture",
    name: "Ripple_Test_Timeline",
    sourceFormat: "fcpxml",
    fps,
    width: 1920,
    height: 1080,
    audioSampleRate: 48000,
    assets: [
      { id: "a1", name: "Clip1.mov", path: "/media/Clip1.mov", mediaType: "video", duration: s(20), hasVideo: true, hasAudio: true },
      { id: "a2", name: "Clip2.mov", path: "/media/Clip2.mov", mediaType: "video", duration: s(20), hasVideo: true, hasAudio: true },
      { id: "a3", name: "Clip3.mov", path: "/media/Clip3.mov", mediaType: "video", duration: s(20), hasVideo: true, hasAudio: true },
      { id: "a4", name: "VO.wav", path: "/media/VO.wav", mediaType: "audio", duration: s(20), hasVideo: false, hasAudio: true },
    ],
    tracks: [
      {
        id: "v1",
        name: "V1 Main",
        kind: "video",
        index: 0,
        clips: [
          {
            id: "v-c1",
            name: "Clip1.mov",
            assetId: "a1",
            sourcePath: "/media/Clip1.mov",
            sourceIn: s(0),
            sourceOut: s(4),
            timelineIn: s(0),
            timelineOut: s(4),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
          },
          {
            id: "v-c2",
            name: "Clip2.mov",
            assetId: "a2",
            sourcePath: "/media/Clip2.mov",
            sourceIn: s(1),
            sourceOut: s(7),
            timelineIn: s(4),
            timelineOut: s(10),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            keyframes: {
              scaleX: [
                { offset: s(0), value: 1.0, interpolation: "linear" },
                { offset: s(1), value: 1.1, interpolation: "linear" },
                { offset: s(5), value: 1.4, interpolation: "ease" },
              ],
            },
            audioFade: { fadeIn: s(0.5), fadeOut: s(0.5) },
            transitionIn: { type: "Cross Dissolve", duration: s(0.5) },
            transitionOut: { type: "Dip to Black", duration: s(0.5) },
          },
          {
            id: "v-c3",
            name: "Clip3.mov",
            assetId: "a3",
            sourcePath: "/media/Clip3.mov",
            sourceIn: s(0),
            sourceOut: s(5),
            timelineIn: s(10),
            timelineOut: s(15),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
          },
        ],
      },
      {
        id: "a1",
        name: "A1 Voiceover",
        kind: "voiceover",
        index: 0,
        clips: [
          {
            id: "vo-full",
            name: "VO.wav",
            assetId: "a4",
            sourcePath: "/media/VO.wav",
            sourceIn: s(0),
            sourceOut: s(15),
            timelineIn: s(0),
            timelineOut: s(15),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            audioFade: { fadeIn: s(0.5), fadeOut: s(1.0) },
          },
        ],
      },
      {
        id: "t1",
        name: "T1 Subtitles",
        kind: "subtitle",
        index: 0,
        clips: [
          {
            id: "sub-1",
            name: "Intro",
            sourceIn: zeroTime(30),
            sourceOut: s(3),
            timelineIn: s(0.5),
            timelineOut: s(3.5),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            text: "Intro caption",
          },
          {
            id: "sub-2",
            name: "Middle",
            sourceIn: zeroTime(30),
            sourceOut: s(6),
            timelineIn: s(4),
            timelineOut: s(10),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            text: "Spanning caption",
          },
          {
            id: "sub-3",
            name: "Outro",
            sourceIn: zeroTime(30),
            sourceOut: s(4),
            timelineIn: s(10.5),
            timelineOut: s(14.5),
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            text: "Outro caption",
          },
        ],
      },
    ],
    markers: [
      { id: "m1", name: "Before", note: "", time: s(2), color: "blue", origin: "user" },
      { id: "m2", name: "AtCut", note: "", time: s(6), color: "yellow", origin: "user" },
      { id: "m3", name: "InsideDel", note: "", time: s(7.5), color: "red", origin: "user" },
      { id: "m4", name: "After", note: "", time: s(10), color: "green", origin: "user" },
    ],
  };
}

describe("Timeline Ripple Edit Engine (`cutbridge ripple`)", () => {
  it("inserts gap (+delta) at exact cut boundary: clips before untouched, clips after & markers/subtitles shifted cleanly", () => {
    const ir = buildRippleFixture();
    // Insert +2s gap at exact cut boundary 4.0s (between Clip1 [0-4] and Clip2 [4-10])
    const res = rippleTimeline(ir, { atSec: 4, deltaSec: 2 });

    expect(res.stats.operation).toBe("insert-gap");
    expect(res.stats.durationBeforeSec).toBe(15);
    expect(res.stats.durationAfterSec).toBe(17);

    const v1 = res.ir.tracks.find((t) => t.kind === "video")!.clips;
    expect(v1.length).toBe(3);
    // Clip1 untouched [0, 4]
    expect(toSeconds(v1[0]!.timelineIn)).toBe(0);
    expect(toSeconds(v1[0]!.timelineOut)).toBe(4);
    // Clip2 shifted [6, 12], Clip3 shifted [12, 17]
    expect(toSeconds(v1[1]!.timelineIn)).toBe(6);
    expect(toSeconds(v1[1]!.timelineOut)).toBe(12);
    expect(toSeconds(v1[2]!.timelineIn)).toBe(12);
    expect(toSeconds(v1[2]!.timelineOut)).toBe(17);

    // Spanning voiceover [0, 15] splits cleanly at 4s into [0, 4] and [6, 17] with exact source continuity!
    const vo = res.ir.tracks.find((t) => t.kind === "voiceover")!.clips;
    expect(vo.length).toBe(2);
    expect(toSeconds(vo[0]!.timelineIn)).toBe(0);
    expect(toSeconds(vo[0]!.timelineOut)).toBe(4);
    expect(toSeconds(vo[0]!.sourceIn)).toBe(0);
    expect(toSeconds(vo[0]!.sourceOut)).toBe(4);
    expect(vo[0]!.audioFade?.fadeIn).toBeDefined();
    expect(vo[0]!.audioFade?.fadeOut).toBeUndefined();

    expect(toSeconds(vo[1]!.timelineIn)).toBe(6);
    expect(toSeconds(vo[1]!.timelineOut)).toBe(17);
    expect(toSeconds(vo[1]!.sourceIn)).toBe(4);
    expect(toSeconds(vo[1]!.sourceOut)).toBe(15);
    expect(vo[1]!.audioFade?.fadeIn).toBeUndefined();
    expect(vo[1]!.audioFade?.fadeOut).toBeDefined();

    // Subtitles: sub-1 [0.5, 3.5] untouched, sub-2 [4, 10] -> [6, 12], sub-3 [10.5, 14.5] -> [12.5, 16.5]
    const subs = getSubtitleClips(res.ir);
    expect(subs.map((c) => [toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      [0.5, 3.5],
      [6, 12],
      [12.5, 16.5],
    ]);

    // Markers: m1 (2s) untouched; m2 (6s -> 8s), m3 (7.5s -> 9.5s), m4 (10s -> 12s)
    expect(res.ir.markers.map((m) => toSeconds(m.time))).toEqual([2, 8, 9.5, 12]);
  });

  it("splits spanning clips cleanly on positive delta (+3s at 6s), preserving keyframes, transitions, fades & A/V sync", () => {
    const ir = buildRippleFixture();
    // 6s falls inside Clip2 [4, 10], VO [0, 15], and sub-2 [4, 10]
    const res = rippleTimeline(ir, { atSec: 6, deltaSec: 3 });

    expect(res.stats.clipsSplit).toBe(3); // v-c2, vo-full, sub-2
    expect(res.stats.durationAfterSec).toBe(18);

    const v1 = res.ir.tracks.find((t) => t.kind === "video")!.clips;
    expect(v1.length).toBe(4);
    // Left half of Clip2: [4, 6], source [1, 3], keeps transitionIn & fadeIn & keyframes <= 2s
    expect(v1[1]!.id).toBe("v-c2-L");
    expect(toSeconds(v1[1]!.timelineIn)).toBe(4);
    expect(toSeconds(v1[1]!.timelineOut)).toBe(6);
    expect(toSeconds(v1[1]!.sourceIn)).toBe(1);
    expect(toSeconds(v1[1]!.sourceOut)).toBe(3);
    expect(v1[1]!.transitionIn?.type).toBe("Cross Dissolve");
    expect(v1[1]!.transitionOut).toBeUndefined();
    expect(v1[1]!.keyframes?.scaleX?.map((k) => toSeconds(k.offset))).toEqual([0, 1, 2]);

    // Right half of Clip2: [9, 13], source [3, 7], keeps transitionOut & fadeOut & keyframe (5-2=3s)
    expect(v1[2]!.id).toBe("v-c2-R");
    expect(toSeconds(v1[2]!.timelineIn)).toBe(9);
    expect(toSeconds(v1[2]!.timelineOut)).toBe(13);
    expect(toSeconds(v1[2]!.sourceIn)).toBe(3);
    expect(toSeconds(v1[2]!.sourceOut)).toBe(7);
    expect(v1[2]!.transitionIn).toBeUndefined();
    expect(v1[2]!.transitionOut?.type).toBe("Dip to Black");
    expect(v1[2]!.keyframes?.scaleX?.map((k) => toSeconds(k.offset))).toEqual([0, 3]);

    // Marker at exact 6s shifts to 9s (pinned to start of right half)
    expect(res.ir.markers.find((m) => m.id === "m2") && toSeconds(res.ir.markers.find((m) => m.id === "m2")!.time)).toBe(9);
  });

  it("ripple-deletes (-delta) middle of spanning clip, keeping tracks contiguous with exact source excision & zero A/V drift", () => {
    const ir = buildRippleFixture();
    // Delete [6, 8] (2 seconds inside Clip2 [4, 10], VO [0, 15], sub-2 [4, 10])
    const res = rippleTimeline(ir, { atSec: 6, deltaSec: -2 });

    expect(res.stats.operation).toBe("ripple-delete");
    expect(res.stats.durationBeforeSec).toBe(15);
    expect(res.stats.durationAfterSec).toBe(13);

    const v1 = res.ir.tracks.find((t) => t.kind === "video")!.clips;
    expect(v1.length).toBe(4);
    // Clip1 [0, 4], Clip2-L [4, 6] (src 1..3), Clip2-R [6, 8] (src 5..7), Clip3 [8, 13]
    expect(v1.map((c) => [toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      [0, 4],
      [4, 6],
      [6, 8],
      [8, 13],
    ]);
    expect([toSeconds(v1[1]!.sourceIn), toSeconds(v1[1]!.sourceOut)]).toEqual([1, 3]);
    expect([toSeconds(v1[2]!.sourceIn), toSeconds(v1[2]!.sourceOut)]).toEqual([5, 7]);
    // Keyframe at offset 5s inside Clip2 (abs 9s -> 1s into Clip2-R [8..10] -> offset 1s)
    expect(v1[2]!.keyframes?.scaleX?.map((k) => toSeconds(k.offset))).toEqual([0, 1]);

    // Voiceover excised [6, 8] -> [0, 6] (src 0..6) and [6, 13] (src 8..15)
    const vo = res.ir.tracks.find((t) => t.kind === "voiceover")!.clips;
    expect(vo.map((c) => [toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      [0, 6],
      [6, 13],
    ]);
    expect([toSeconds(vo[1]!.sourceIn), toSeconds(vo[1]!.sourceOut)]).toEqual([8, 15]);

    // Markers: m1(2s) kept, m2(6s) & m3(7.5s) inside [6, 8) deleted, m4(10s) shifted to 8s
    expect(res.ir.markers.map((m) => [m.id, toSeconds(m.time)])).toEqual([
      ["m1", 2],
      ["m4", 8],
    ]);
    expect(res.stats.markersDeleted).toBe(2);
    expect(res.stats.markersShifted).toBe(1);

    // Passes pre-delivery linter with 0 errors and 0 overlaps
    expect(lintTimeline(res.ir).errorCount).toBe(0);
  });

  it("handles ripple-delete edge cases: exact clip deletion, left/right partial trims, at=0 clamping, and full timeline deletion", () => {
    const ir = buildRippleFixture();

    // Edge 1: Exact deletion of Clip2 [4, 10] -> Clip1 [0, 4] + Clip3 [4, 9], Clip2 & sub-2 dropped
    const exactDel = rippleTimeline(ir, { atSec: 4, deltaSec: -6 });
    const v1Exact = exactDel.ir.tracks.find((t) => t.kind === "video")!.clips;
    expect(v1Exact.map((c) => [c.id, toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      ["v-c1", 0, 4],
      ["v-c3", 4, 9],
    ]);
    expect(exactDel.stats.clipsDeleted).toBe(2); // v-c2 + sub-2
    expect(exactDel.ir.markers.map((m) => [m.id, toSeconds(m.time)])).toEqual([
      ["m1", 2],
      ["m4", 4], // marker at exact right boundary 10s shifts cleanly to 4s!
    ]);

    // Edge 2: Partial overlap across two clips [3, 12] -> Clip1 left-trimmed [0, 3], Clip2 dropped, Clip3 right-trimmed [3, 6]
    const spanMulti = rippleTimeline(ir, { atSec: 3, deltaSec: -9 });
    const v1Span = spanMulti.ir.tracks.find((t) => t.kind === "video")!.clips;
    expect(v1Span.map((c) => [c.id, toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      ["v-c1", 0, 3],
      ["v-c3", 3, 6],
    ]);
    // Clip3 originally [10, 15] src [0, 5]; deleted head [10, 12] = 2s -> new srcIn = 2s, srcOut = 5s
    expect([toSeconds(v1Span[1]!.sourceIn), toSeconds(v1Span[1]!.sourceOut)]).toEqual([2, 5]);
    expect(lintTimeline(spanMulti.ir).errorCount).toBe(0);

    // Edge 3: Ripple delete starting at t=0 (delete [0, 5]) -> never produces negative times/durations
    const fromZero = rippleTimeline(ir, { atSec: 0, deltaSec: -5 });
    for (const track of fromZero.ir.tracks) {
      for (const clip of track.clips) {
        expect(toSeconds(clip.timelineIn)).toBeGreaterThanOrEqual(0);
        expect(toSeconds(clip.timelineOut)).toBeGreaterThan(toSeconds(clip.timelineIn));
        expect(toSeconds(clip.sourceIn)).toBeGreaterThanOrEqual(0);
        expect(toSeconds(clip.sourceOut)).toBeGreaterThan(toSeconds(clip.sourceIn));
      }
    }
    expect(toSeconds(computeTimelineDuration(fromZero.ir))).toBe(10);

    // Edge 4: Full deletion (at=0, delta=-999) -> drops all clips & markers cleanly with duration 0
    const fullDel = rippleTimeline(ir, { atSec: 0, deltaSec: -999 });
    expect(fullDel.ir.tracks.every((t) => t.clips.length === 0)).toBe(true);
    expect(fullDel.ir.markers.length).toBe(0);
    expect(toSeconds(computeTimelineDuration(fullDel.ir))).toBe(0);
  });

  it("inverse property: ripple insert (+D) followed by ripple delete (-D) restores exact timeline duration & downstream alignment", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const inserted = rippleTimeline(ir, { atSec: 5, deltaSec: 3.5 });
    expect(toSeconds(computeTimelineDuration(inserted.ir))).toBeCloseTo(27.5, 2);

    const restored = rippleTimeline(inserted.ir, { atSec: 5, deltaSec: -3.5 });
    expect(toSeconds(computeTimelineDuration(restored.ir))).toBeCloseTo(24, 2);
    expect(restored.ir.markers.map((m) => toSeconds(m.time))).toEqual(ir.markers.map((m) => toSeconds(m.time)));

    // Serialize rippled timeline to FCPXML & re-parse cleanly
    const fcp = serializeTimeline(restored.ir, "fcpxml").content;
    const reparsed = parseTimelineString(fcp);
    expect(toSeconds(computeTimelineDuration(reparsed))).toBeCloseTo(24, 2);
  });

  it("runs `cutbridge ripple` CLI cleanly with signed --delta (-sec / +sec), format auto-detect, and --json", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-ripple-cli-"));
    try {
      const delOut = join(dir, "rippled-del.fcpxml");
      // Specifically test negative numeric argument `--delta -3` (not `=`)!
      expect(
        await runCli(["ripple", SAMPLE_FCPXML, "--at", "4.5", "--delta", "-3", "-o", delOut, "--json"])
      ).toBe(0);
      expect(existsSync(delOut)).toBe(true);
      const parsedDel = parseTimelineString(readFileSync(delOut, "utf8"));
      expect(toSeconds(computeTimelineDuration(parsedDel))).toBeCloseTo(18, 1);

      const insOut = join(dir, "rippled-ins.xml");
      expect(
        await runCli(["ripple", SAMPLE_CAPCUT_DIR, "--at", "5", "--delta", "+2.5", "-o", insOut])
      ).toBe(0);
      expect(existsSync(insOut)).toBe(true);
      const xmlText = readFileSync(insOut, "utf8");
      expect(xmlText).toContain('<xmeml version="4">');
      const parsedIns = parseTimelineString(xmlText);
      expect(toSeconds(computeTimelineDuration(parsedIns))).toBeCloseTo(26.5, 1);

      // Invalid negative --at returns non-zero exit code
      expect(await runCli(["ripple", SAMPLE_FCPXML, "--at", "-1", "--delta", "2"])).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes `ripple_timeline` MCP tool with validation and structured outputs", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-ripple-mcp-"));
    try {
      const outPath = join(dir, "mcp-rippled.fcpxml");
      const resp = await handleMcpMessage({
        jsonrpc: "2.0",
        id: 201,
        method: "tools/call",
        params: {
          name: "ripple_timeline",
          arguments: {
            inputPath: SAMPLE_FCPXML,
            atSec: 4.5,
            deltaSec: -3,
            outputPath: outPath,
          },
        },
      });
      const res = resp?.result as { content: Array<{ text: string }>; isError: boolean };
      expect(res.isError).toBe(false);
      const payload = JSON.parse(res.content[0]!.text) as {
        targetFormat: string;
        stats: { operation: string; durationBeforeSec: number; durationAfterSec: number };
      };
      expect(payload.targetFormat).toBe("fcpxml");
      expect(payload.stats.operation).toBe("ripple-delete");
      expect(payload.stats.durationBeforeSec).toBeCloseTo(21, 1);
      expect(payload.stats.durationAfterSec).toBeCloseTo(18, 1);
      expect(existsSync(outPath)).toBe(true);

      // Validation error for negative atSec
      const errResp = await handleMcpMessage({
        jsonrpc: "2.0",
        id: 202,
        method: "tools/call",
        params: {
          name: "ripple_timeline",
          arguments: {
            inputPath: SAMPLE_FCPXML,
            atSec: -2,
            deltaSec: 1,
          },
        },
      });
      expect((errResp?.result as { isError: boolean }).isError).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports spanningMode='extend', speed-scaled source splits, track filtering, and delta=0 noop", () => {
    const ir = buildRippleFixture();
    // Speed-ramped clip (2x): timeline [4, 10] (6s) -> source [1, 13] (12s)
    const v1Clip2 = ir.tracks[0]!.clips[1]!;
    v1Clip2.speed = 2;
    v1Clip2.sourceIn = fromSeconds(1, ir.fps);
    v1Clip2.sourceOut = fromSeconds(13, ir.fps);

    // Split at 6s (2s into timeline -> 4s into 2x source -> source split at 5s!)
    const split2x = rippleTimeline(ir, { atSec: 6, deltaSec: 2 });
    const v1Split = split2x.ir.tracks[0]!.clips;
    expect([toSeconds(v1Split[1]!.sourceIn), toSeconds(v1Split[1]!.sourceOut)]).toEqual([1, 5]);
    expect([toSeconds(v1Split[2]!.sourceIn), toSeconds(v1Split[2]!.sourceOut)]).toEqual([5, 13]);

    // spanningMode = "extend" extends spanning clip instead of splitting
    const ext = rippleTimeline(buildRippleFixture(), { atSec: 6, deltaSec: 2, spanningMode: "extend" });
    const v1Ext = ext.ir.tracks[0]!.clips;
    expect(v1Ext.length).toBe(3);
    expect([toSeconds(v1Ext[1]!.timelineIn), toSeconds(v1Ext[1]!.timelineOut)]).toEqual([4, 12]);
    // Keyframe past 2s offset shifted right by +2s (5s -> 7s)
    expect(v1Ext[1]!.keyframes?.scaleX?.map((k) => toSeconds(k.offset))).toEqual([0, 1, 7]);

    // Track filter: only ripple video track, leaving voiceover & subtitles untouched
    const vidOnly = rippleTimeline(buildRippleFixture(), { atSec: 4, deltaSec: 3, tracks: ["video"] });
    expect(toSeconds(vidOnly.ir.tracks[0]!.clips[1]!.timelineIn)).toBe(7);
    expect(vidOnly.ir.tracks[1]!.clips.length).toBe(1);
    expect(toSeconds(vidOnly.ir.tracks[1]!.clips[0]!.timelineOut)).toBe(15);

    // No-op delta=0 leaves timeline unchanged
    const noop = rippleTimeline(buildRippleFixture(), { atSec: 5, deltaSec: 0 });
    expect(noop.stats.operation).toBe("noop");
    expect(noop.stats.durationDeltaSec).toBe(0);
    expect(noop.stats.tracksAffected).toBe(0);
  });
});

it("detects equal-count curve edits and carries interpolated values across a split", () => {
  const ir = buildRippleFixture();
  const t = (s: number) => fromSeconds(s);
  const clip = ir.tracks[0]!.clips[0]!;
  ir.tracks = [{ ...ir.tracks[0]!, clips: [clip] }];
  clip.sourceIn = clip.timelineIn = t(0);
  clip.sourceOut = clip.timelineOut = t(20);
  clip.keyframes = {
    positionX: [{ offset: t(0), value: 0 }, { offset: t(2), value: 1, interpolation: "bezier" }],
    positionY: [{ offset: t(1), value: 0.2 }, { offset: t(3), value: 0.4 }],
    opacity: [{ offset: t(0), value: 0 }, { offset: t(20), value: 1 }],
    rotation: [{ offset: t(0), value: 2, interpolation: "hold" }, { offset: t(20), value: 4 }],
  };
  clip.speedPoints = [0, 20].map((s) => ({ sourceOffset: t(s), timelineOffset: t(s) }));
  const changed = structuredClone(ir);
  const edit = changed.tracks[0]!.clips[0]!;
  edit.keyframes!.positionX![1] = { offset: t(9), value: 777, interpolation: "ease" };
  expect(diffTimelines(ir, changed).stats.modified).toBe(1);
  delete edit.speedPoints;
  const diff = diffTimelines(ir, changed);
  expect(diff.stats).toMatchObject({ modified: 1, unchanged: 0 });
  expect(diff.changes[0]!.deltas.map((d) => d.field)).toEqual(["keyframes", "speed_points"]);
  edit.keyframes = structuredClone(clip.keyframes);
  expect(diffTimelines(ir, changed).stats.modified).toBe(1);
  const pieces = rippleTimeline(ir, { atSec: 10, deltaSec: 1, spanningMode: "split" }).ir.tracks[0]!.clips;
  expect(pieces.map((c) => c.keyframes?.opacity?.map((p) => p.value))).toEqual([[0, 0.5], [0.5, 1]]);
  expect(pieces[1]!.keyframes!.rotation![0]!.value).toBe(2);
  expect(pieces[1]!.speedPoints!.map((p) => [toSeconds(p.timelineOffset), toSeconds(p.sourceOffset)]))
    .toEqual([[0, 0], [10, 10]]);
  clip.speedPoints = [{ timelineOffset: t(5), sourceOffset: t(10) }];
  const deleted = rippleTimeline(ir, { atSec: 5, deltaSec: -3 }).ir.tracks[0]!.clips;
  expect(toSeconds(deleted[0]!.sourceOut)).toBe(10);
  expect(toSeconds(deleted[1]!.sourceIn)).toBe(12);
  expect(deleted[1]!.keyframes!.opacity![0]!.value).toBe(0.4);
  clip.keyframes.opacity![0]!.interpolation = "bezier";
  expect(rippleTimeline(ir, { atSec: 10, deltaSec: 1 }).stats.warnings?.[0]).toContain("opacity");
});
