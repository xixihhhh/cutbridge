import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { conformTimeline, formatConformTerminal } from "../src/core/conform.js";
import { parseTimelineString, readTimelineFile, serializeTimeline } from "../src/core/formats.js";
import { type TimelineIR, computeTimelineDuration, getSubtitleClips } from "../src/core/ir.js";
import { lintTimeline } from "../src/core/linter.js";
import {
  type FrameRate,
  FPS_PRESETS,
  compareRational,
  fromFrames,
  parseFrameRateString,
  toFrames,
  toSeconds,
  zeroTime,
} from "../src/core/rational.js";
import { handleMcpMessage } from "../src/mcp/protocol.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

function buildRichTimeline(fps: FrameRate): TimelineIR {
  const f = (n: number) => fromFrames(n, fps);
  // 24fps: 48f = 2s, 37f = 1.54166s, 59f = 2.45833s -> total 144f = 6s
  const t0 = f(0);
  const t1 = f(48);
  const t2 = f(85);
  const t3 = f(144);

  return {
    schemaVersion: "1.0",
    id: "conform-fixture",
    name: "Conform_Master",
    sourceFormat: "fcpxml",
    fps,
    width: 1920,
    height: 1080,
    startTimecode: "01:00:00:00",
    audioSampleRate: 48000,
    assets: [
      {
        id: "a-v1",
        name: "ShotA.mov",
        path: "/media/ShotA.mov",
        mediaType: "video",
        duration: f(240),
        width: 1920,
        height: 1080,
        fps,
        reelName: "SHOTA",
        hasVideo: true,
        hasAudio: true,
      },
      {
        id: "a-v2",
        name: "ShotB.mov",
        path: "/media/ShotB.mov",
        mediaType: "video",
        duration: f(240),
        width: 1920,
        height: 1080,
        fps,
        reelName: "SHOTB",
        hasVideo: true,
        hasAudio: true,
      },
      {
        id: "a-vo",
        name: "Voice.wav",
        path: "/media/Voice.wav",
        mediaType: "audio",
        duration: f(240),
        fps,
        reelName: "VOICE",
        hasVideo: false,
        hasAudio: true,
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
            name: "ShotA.mov",
            assetId: "a-v1",
            sourcePath: "/media/ShotA.mov",
            reelName: "SHOTA",
            sourceIn: f(10),
            sourceOut: f(58),
            timelineIn: t0,
            timelineOut: t1,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            keyframes: {
              scaleX: [
                { offset: f(0), value: 1.0, interpolation: "linear" },
                { offset: f(24), value: 1.15, interpolation: "ease" },
                { offset: f(48), value: 1.25, interpolation: "linear" },
              ],
            },
            transitionOut: { type: "Cross Dissolve", duration: f(12) },
            audioFade: { fadeIn: f(6), fadeOut: f(8) },
          },
          {
            id: "c2",
            name: "ShotB.mov",
            assetId: "a-v2",
            sourcePath: "/media/ShotB.mov",
            reelName: "SHOTB",
            sourceIn: f(5),
            sourceOut: f(42),
            timelineIn: t1,
            timelineOut: t2,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            transitionIn: { type: "Cross Dissolve", duration: f(12) },
            transitionOut: { type: "Dip to Color", duration: f(10) },
          },
          {
            id: "c3",
            name: "ShotA_End.mov",
            assetId: "a-v1",
            sourcePath: "/media/ShotA.mov",
            reelName: "SHOTA",
            sourceIn: f(60),
            sourceOut: f(119),
            timelineIn: t2,
            timelineOut: t3,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            transitionIn: { type: "Dip to Color", duration: f(10) },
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
            id: "vo1",
            name: "Voice.wav",
            assetId: "a-vo",
            sourcePath: "/media/Voice.wav",
            reelName: "VOICE",
            sourceIn: f(0),
            sourceOut: f(85),
            timelineIn: t0,
            timelineOut: t2,
            speed: 1,
            volumeDb: -3,
            opacity: 1,
            enabled: true,
            audioFade: { fadeIn: f(12), fadeOut: f(12) },
          },
          {
            id: "vo2",
            name: "Voice.wav",
            assetId: "a-vo",
            sourcePath: "/media/Voice.wav",
            reelName: "VOICE",
            sourceIn: f(85),
            sourceOut: f(144),
            timelineIn: t2,
            timelineOut: t3,
            speed: 1,
            volumeDb: -3,
            opacity: 1,
            enabled: true,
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
            id: "sub1",
            name: "Line 1",
            sourceIn: zeroTime(fps.num),
            sourceOut: t1,
            timelineIn: t0,
            timelineOut: t1,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            text: "First conformed line",
          },
          {
            id: "sub2",
            name: "Line 2",
            sourceIn: zeroTime(fps.num),
            sourceOut: f(59),
            timelineIn: t2,
            timelineOut: t3,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            text: "Second conformed line",
          },
        ],
      },
    ],
    markers: [
      { id: "m1", name: "Beat 1", note: "Sync cut 1", time: t1, duration: f(1), color: "blue", origin: "user" },
      { id: "m2", name: "Beat 2", note: "Sync cut 2", time: t2, duration: f(4), color: "green", origin: "user" },
    ],
  };
}

describe("Frame-Rate Conform Engine (`cutbridge conform`)", () => {
  it("parses standard fps presets and FCPXML rational frameDuration strings", () => {
    expect(parseFrameRateString("24")).toEqual({ num: 24, den: 1, dropFrame: false });
    expect(parseFrameRateString("25")).toEqual({ num: 25, den: 1, dropFrame: false });
    expect(parseFrameRateString("29.97")).toEqual({ num: 30000, den: 1001, dropFrame: true });
    expect(parseFrameRateString("30")).toEqual({ num: 30, den: 1, dropFrame: false });
    expect(parseFrameRateString("50")).toEqual({ num: 50, den: 1, dropFrame: false });
    expect(parseFrameRateString("60")).toEqual({ num: 60, den: 1, dropFrame: false });
    expect(parseFrameRateString("1001/24000s")).toEqual({ num: 24000, den: 1001, dropFrame: false });
    expect(parseFrameRateString("1001/30000s")).toEqual({ num: 30000, den: 1001, dropFrame: true });
    expect(parseFrameRateString("1001/60000s")).toEqual({ num: 60000, den: 1001, dropFrame: true });
  });

  it("completes exact 24 -> 30 -> 24fps round-trip with ZERO frame & A/V drift across clips, keyframes, transitions, markers & subtitles", () => {
    const src24 = buildRichTimeline(FPS_PRESETS["24"]!);
    const step30 = conformTimeline(src24, { targetFps: "30" });

    expect(step30.targetFps).toEqual({ num: 30, den: 1, dropFrame: false });
    expect(step30.targetFrameDuration).toBe("1/30s");
    expect(step30.diagnostics.offGridAfter).toBe(0);
    expect(step30.diagnostics.maxAvDriftMs).toBe(0);
    expect(step30.diagnostics.maxBoundaryShiftMs).toBeLessThanOrEqual(step30.diagnostics.halfFrameBoundMs + 0.01);
    expect(step30.diagnostics.keyframesConformed).toBe(3);
    expect(step30.diagnostics.transitionsConformed).toBe(4);
    expect(step30.diagnostics.markersConformed).toBe(2);
    expect(step30.diagnostics.subtitlesConformed).toBe(2);

    // Native 24 fps assets stay 24 fps. Mixed-rate lint remains useful after conform.
    const lint30 = lintTimeline(step30.ir);
    expect(lint30.errorCount).toBe(0);
    expect(lint30.issues.some((i) => i.ruleId === "mixed-framerate")).toBe(true);
    expect(step30.ir.assets).toEqual(src24.assets);

    // Round-trip back 30 -> 24fps: EVERY frame boundary recovers identically!
    const back24 = conformTimeline(step30.ir, { targetFps: "24" });
    expect(back24.targetFps).toEqual({ num: 24, den: 1, dropFrame: false });
    expect(back24.diagnostics.offGridAfter).toBe(0);
    expect(back24.diagnostics.maxAvDriftMs).toBe(0);

    const origV1 = src24.tracks.find((t) => t.kind === "video")!.clips;
    const rtV1 = back24.ir.tracks.find((t) => t.kind === "video")!.clips;
    for (let i = 0; i < origV1.length; i++) {
      expect(compareRational(rtV1[i]!.timelineIn, origV1[i]!.timelineIn)).toBe(0);
      expect(compareRational(rtV1[i]!.timelineOut, origV1[i]!.timelineOut)).toBe(0);
      expect(compareRational(rtV1[i]!.sourceIn, origV1[i]!.sourceIn)).toBe(0);
      expect(compareRational(rtV1[i]!.sourceOut, origV1[i]!.sourceOut)).toBe(0);
    }

    // Keyframes, transitions, markers, subtitles all round-trip with 0 frame drift
    const origKfs = origV1[0]!.keyframes!.scaleX!;
    const rtKfs = rtV1[0]!.keyframes!.scaleX!;
    for (let i = 0; i < origKfs.length; i++) {
      expect(compareRational(rtKfs[i]!.offset, origKfs[i]!.offset)).toBe(0);
    }
    expect(compareRational(rtV1[0]!.transitionOut!.duration, origV1[0]!.transitionOut!.duration)).toBe(0);
    expect(compareRational(rtV1[1]!.transitionOut!.duration, origV1[1]!.transitionOut!.duration)).toBe(0);

    for (let i = 0; i < src24.markers.length; i++) {
      expect(compareRational(back24.ir.markers[i]!.time, src24.markers[i]!.time)).toBe(0);
    }
    const origSubs = getSubtitleClips(src24);
    const rtSubs = getSubtitleClips(back24.ir);
    for (let i = 0; i < origSubs.length; i++) {
      expect(compareRational(rtSubs[i]!.timelineIn, origSubs[i]!.timelineIn)).toBe(0);
      expect(compareRational(rtSubs[i]!.timelineOut, origSubs[i]!.timelineOut)).toBe(0);
    }
  });

  it("completes exact NTSC rational 23.976 (1001/24000s) -> 29.97 (1001/30000s) -> 59.94 (1001/60000s) -> 23.976 round-trip through FCPXML with zero drift", () => {
    const src23976 = buildRichTimeline(FPS_PRESETS["23.976"]!);

    // Step 1: 23.976 -> 29.97 via FCPXML rational string & serialize/re-parse FCPXML
    const c2997 = conformTimeline(src23976, { targetFps: "1001/30000s" });
    expect(c2997.targetFps).toEqual({ num: 30000, den: 1001, dropFrame: true });
    expect(c2997.diagnostics.maxAvDriftMs).toBe(0);
    expect(c2997.diagnostics.offGridAfter).toBe(0);

    const fcp2997 = serializeTimeline(c2997.ir, "fcpxml").content;
    expect(fcp2997).toContain('frameDuration="1001/30000s"');
    expect(fcp2997).toContain('tcFormat="DF"');
    expect(fcp2997).toContain("<transition");
    const parsed2997 = parseTimelineString(fcp2997);
    expect(parsed2997.fps).toEqual({ num: 30000, den: 1001, dropFrame: true });

    // Step 2: 29.97 -> 59.94 (1001/60000s)
    const c5994 = conformTimeline(parsed2997, { targetFps: "1001/60000s" });
    expect(c5994.targetFps).toEqual({ num: 60000, den: 1001, dropFrame: true });
    expect(c5994.diagnostics.maxAvDriftMs).toBe(0);
    const fcp5994 = serializeTimeline(c5994.ir, "fcpxml").content;
    expect(fcp5994).toContain('frameDuration="1001/60000s"');
    const parsed5994 = parseTimelineString(fcp5994);

    // Step 3: 59.94 -> 23.976 (1001/24000s)
    const back23976 = conformTimeline(parsed5994, { targetFps: "1001/24000s" });
    expect(back23976.targetFps).toEqual({ num: 24000, den: 1001, dropFrame: false });
    expect(back23976.diagnostics.maxAvDriftMs).toBe(0);
    const fcpBack = serializeTimeline(back23976.ir, "fcpxml").content;
    expect(fcpBack).toContain('frameDuration="1001/24000s"');

    // Exact frame equality across entire V1 + A1 + markers + subtitles after 3-hop NTSC FCPXML round-trip
    const origV1 = src23976.tracks.find((t) => t.kind === "video")!.clips;
    const rtV1 = back23976.ir.tracks.find((t) => t.kind === "video")!.clips;
    for (let i = 0; i < origV1.length; i++) {
      expect(toFrames(rtV1[i]!.timelineIn, back23976.targetFps)).toBe(toFrames(origV1[i]!.timelineIn, src23976.fps));
      expect(toFrames(rtV1[i]!.timelineOut, back23976.targetFps)).toBe(toFrames(origV1[i]!.timelineOut, src23976.fps));
    }
    const origA1 = src23976.tracks.find((t) => t.kind === "voiceover")!.clips;
    const rtA1 = back23976.ir.tracks.find((t) => t.kind === "voiceover")!.clips;
    for (let i = 0; i < origA1.length; i++) {
      expect(toFrames(rtA1[i]!.timelineIn, back23976.targetFps)).toBe(toFrames(origA1[i]!.timelineIn, src23976.fps));
      expect(toFrames(rtA1[i]!.timelineOut, back23976.targetFps)).toBe(toFrames(origA1[i]!.timelineOut, src23976.fps));
    }
  });

  it("conforms across all required frame rates (24, 25, 29.97, 30, 50, 60) and updates CapCut/Premiere/OTIO metadata with zero cumulative drift", () => {
    const { ir: capcutIr } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    for (const target of ["24", "25", "29.97", "30", "50", "60"]) {
      const res = conformTimeline(capcutIr, { targetFps: target });
      expect(res.diagnostics.offGridAfter).toBe(0);
      expect(res.diagnostics.maxAvDriftMs).toBe(0);
      expect(Math.abs(res.diagnostics.totalDurationDriftMs)).toBeLessThanOrEqual(res.diagnostics.halfFrameBoundMs + 1);
      expect(toSeconds(computeTimelineDuration(res.ir))).toBeCloseTo(24, 1);

      // Verify CapCut, Premiere xmeml, and OTIO serialize with updated fps metadata
      const cap = serializeTimeline(res.ir, "capcut");
      expect((cap.capcutBundle?.draftContent.fps as number)).toBeCloseTo(res.targetFps.num / res.targetFps.den, 2);

      const xmeml = serializeTimeline(res.ir, "xmeml").content;
      const parsedXml = parseTimelineString(xmeml);
      expect(parsedXml.fps.num).toBe(res.targetFps.num);
      expect(parsedXml.fps.den).toBe(res.targetFps.den);

      const otio = serializeTimeline(res.ir, "otio").content;
      const parsedOtio = parseTimelineString(otio);
      expect(parsedOtio.fps.num).toBe(res.targetFps.num);
      expect(parsedOtio.fps.den).toBe(res.targetFps.den);
    }
  });

  it("runs `cutbridge conform` CLI with -o extension auto-detection, --to override, --ndf, and --json diagnostics", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-conform-cli-"));
    try {
      const xmlOut = join(dir, "conformed-25p.xml");
      expect(
        await runCli(["conform", SAMPLE_FCPXML, "--fps", "25", "-o", xmlOut, "--json"])
      ).toBe(0);
      expect(existsSync(xmlOut)).toBe(true);
      const xmlText = readFileSync(xmlOut, "utf8");
      expect(xmlText).toContain('<xmeml version="4">');
      expect(xmlText).toContain("<timebase>25</timebase>");
      expect(xmlText).toContain("<ntsc>FALSE</ntsc>");

      const fcpOut = join(dir, "conformed-2997ndf.fcpxml");
      expect(
        await runCli(["conform", SAMPLE_CAPCUT_DIR, "--fps", "29.97", "--ndf", "-o", fcpOut])
      ).toBe(0);
      const fcpText = readFileSync(fcpOut, "utf8");
      expect(fcpText).toContain('frameDuration="1001/30000s"');
      expect(fcpText).toContain('tcFormat="NDF"');

      // Missing --fps returns non-zero exit code
      expect(await runCli(["conform", SAMPLE_FCPXML])).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes `conform_timeline` MCP tool with validation, format auto-detection, and structured drift diagnostics", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-conform-mcp-"));
    try {
      const outPath = join(dir, "mcp-60p.otio");
      const okResp = await handleMcpMessage({
        jsonrpc: "2.0",
        id: 101,
        method: "tools/call",
        params: {
          name: "conform_timeline",
          arguments: {
            inputPath: SAMPLE_CAPCUT_DIR,
            targetFps: "60",
            outputPath: outPath,
          },
        },
      });
      const okResult = okResp?.result as { content: Array<{ text: string }>; isError: boolean };
      expect(okResult.isError).toBe(false);
      const payload = JSON.parse(okResult.content[0]!.text) as {
        targetFormat: string;
        targetFps: { num: number; den: number; frameDuration: string };
        diagnostics: { maxAvDriftMs: number; offGridAfter: number };
        writtenFiles: string[];
      };
      expect(payload.targetFormat).toBe("otio");
      expect(payload.targetFps.num).toBe(60);
      expect(payload.targetFps.frameDuration).toBe("1/60s");
      expect(payload.diagnostics.maxAvDriftMs).toBe(0);
      expect(payload.diagnostics.offGridAfter).toBe(0);
      expect(existsSync(outPath)).toBe(true);

      // Invalid targetFps returns isError: true cleanly
      const errResp = await handleMcpMessage({
        jsonrpc: "2.0",
        id: 102,
        method: "tools/call",
        params: {
          name: "conform_timeline",
          arguments: {
            inputPath: SAMPLE_FCPXML,
            targetFps: "not-a-rate",
          },
        },
      });
      expect((errResp?.result as { isError: boolean }).isError).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("maintains zero cumulative A/V drift across 40-clip timeline (24 -> 29.97) and preserves transitions through Premiere xmeml", () => {
    const fps24 = FPS_PRESETS["24"]!;
    const vClips = [];
    const aClips = [];
    const markers = [];
    let cursorF = 0;
    for (let i = 0; i < 40; i++) {
      const lenF = 17 + (i % 7); // Prime/irregular lengths to stress frame-grid quantization
      const tIn = fromFrames(cursorF, fps24);
      const tOut = fromFrames(cursorF + lenF, fps24);
      vClips.push({
        id: `v-${i}`,
        name: `Shot_${i}.mov`,
        assetId: "a-long",
        sourcePath: "/media/Long.mov",
        sourceIn: tIn,
        sourceOut: tOut,
        timelineIn: tIn,
        timelineOut: tOut,
        speed: 1,
        volumeDb: 0,
        opacity: 1,
        enabled: true,
        ...(i < 39 ? { transitionOut: { type: "Cross Dissolve", duration: fromFrames(12, fps24) } } : {}),
      });
      aClips.push({
        id: `a-${i}`,
        name: `Audio_${i}.wav`,
        assetId: "a-aud",
        sourcePath: "/media/Long.wav",
        sourceIn: tIn,
        sourceOut: tOut,
        timelineIn: tIn,
        timelineOut: tOut,
        speed: 1,
        volumeDb: 0,
        opacity: 1,
        enabled: true,
      });
      markers.push({
        id: `mk-${i}`,
        name: `Cut ${i}`,
        note: "",
        time: tIn,
        color: "cyan" as const,
        origin: "user" as const,
      });
      cursorF += lenF;
    }

    const longIr: TimelineIR = {
      schemaVersion: "1.0",
      id: "long-40",
      name: "Long40_24p",
      sourceFormat: "fcpxml",
      fps: fps24,
      width: 1920,
      height: 1080,
      assets: [
        { id: "a-long", name: "Long.mov", path: "/media/Long.mov", mediaType: "video", duration: fromFrames(cursorF + 100, fps24), fps: fps24 },
        { id: "a-aud", name: "Long.wav", path: "/media/Long.wav", mediaType: "audio", duration: fromFrames(cursorF + 100, fps24), fps: fps24 },
      ],
      tracks: [
        { id: "v1", name: "V1", kind: "video", index: 0, clips: vClips },
        { id: "a1", name: "A1", kind: "audio", index: 0, clips: aClips },
      ],
      markers,
    };

    const conformed = conformTimeline(longIr, { targetFps: "29.97" });
    expect(conformed.diagnostics.offGridAfter).toBe(0);
    expect(conformed.diagnostics.maxAvDriftMs).toBe(0);
    expect(conformed.diagnostics.maxBoundaryShiftMs).toBeLessThanOrEqual(conformed.diagnostics.halfFrameBoundMs + 0.01);
    expect(Math.abs(conformed.diagnostics.totalDurationDriftMs)).toBeLessThanOrEqual(conformed.diagnostics.halfFrameBoundMs + 0.5);

    // Every single one of the 40 cuts stays locked in A/V sync (videoIn == audioIn == markerTime)
    const cV = conformed.ir.tracks[0]!.clips;
    const cA = conformed.ir.tracks[1]!.clips;
    for (let i = 0; i < 40; i++) {
      expect(compareRational(cV[i]!.timelineIn, cA[i]!.timelineIn)).toBe(0);
      expect(compareRational(cV[i]!.timelineOut, cA[i]!.timelineOut)).toBe(0);
      expect(compareRational(cV[i]!.timelineIn, conformed.ir.markers[i]!.time)).toBe(0);
    }

    // Round-trip through Premiere xmeml preserves conformed transitions & 29.97 NTSC timebase
    const xmeml = serializeTimeline(conformed.ir, "xmeml").content;
    expect(xmeml).toContain("<transitionitem>");
    const fromXml = parseTimelineString(xmeml);
    expect(fromXml.fps).toEqual({ num: 30000, den: 1001, dropFrame: true });
    expect(fromXml.tracks[0]!.clips[0]!.transitionOut?.type).toBe("Cross Dissolve");
    expect(toFrames(fromXml.tracks[0]!.clips[0]!.transitionOut!.duration, fromXml.fps)).toBe(15);
  });
});

it("reports 250 ms drift for ten adjacent 60 fps cuts at 24 fps and rejects unsafe exports on request", async () => {
  const source = buildRichTimeline(FPS_PRESETS["60"]!);
  const f = (i: number) => fromFrames(i, source.fps);
  const [video, audio] = source.tracks;
  const makeClip = (id: string, start: number, end: number) => ({
    id, name: id, sourcePath: "/" + id + ".mov",
    timelineIn: f(start), timelineOut: f(end), sourceIn: f(start), sourceOut: f(end),
    speed: 1, volumeDb: 0, opacity: 1, enabled: true,
  });
  video!.clips = Array.from({ length: 10 }, (_, i) => makeClip("short-" + i, i, i + 1));
  audio!.clips = [makeClip("sound", 0, 10)];
  source.tracks = [video!, audio!];
  source.markers = [];
  const result = conformTimeline(source, { targetFps: "24" });
  expect(result.diagnostics).toMatchObject({
    strategy: "preserve-cuts", withinHalfFrame: false, maxBoundaryShiftMs: 250, maxBoundaryShiftFrames: 6,
    maxAvDriftMs: 250, totalDurationDriftMs: 250, halfFrameBoundMs: 20.833, offGridAfter: 0,
    worstBoundary: { id: "short-9", edge: "out" },
  });
  expect(result.diagnostics.minimumFrameClips).toHaveLength(10);
  expect(result.ir.assets).toEqual(source.assets);
  const summary = formatConformTerminal(result, "otio", []);
  expect(summary).toContain("EXCEEDS");
  expect(summary).toContain("250.00ms");
  expect(summary).not.toContain("≤");
  expect(() => conformTimeline(source, { targetFps: "24", strict: true })).toThrow(/250 ms/);
  const dir = mkdtempSync(join(tmpdir(), "cutbridge-short-cuts-"));
  try {
    const input = join(dir, "source.otio");
    const output = join(dir, "result.otio");
    writeFileSync(input, serializeTimeline(source, "otio").content);
    const args = ["conform", input, "--fps", "24", "-o", output];
    expect(await runCli([...args, "--strict", "--json"])).toBe(1);
    expect(existsSync(output)).toBe(false);
    expect(await runCli(args)).toBe(0);
    const back = readTimelineFile(output).ir;
    expect(toFrames(back.tracks[0]!.clips.at(-1)!.timelineOut, back.fps)).toBe(10);
    expect(toFrames(back.tracks[1]!.clips[0]!.timelineOut, back.fps)).toBe(4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
