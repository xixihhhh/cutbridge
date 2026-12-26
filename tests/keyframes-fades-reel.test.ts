import { describe, expect, it } from "vitest";
import { diffTimelines } from "../src/core/diff.js";
import { auditConversionFidelity } from "../src/core/fidelity.js";
import { convertTimeline, parseTimelineString } from "../src/core/formats.js";
import {
  type TimelineIR,
  countClipKeyframes,
  ensureTimelineReelNames,
  synthesizeEdlReelName,
  synthesizeReelName,
} from "../src/core/ir.js";
import { fromSeconds, toSeconds, zeroTime } from "../src/core/rational.js";

function buildRichKeyframeIr(): TimelineIR {
  const fps = { num: 30, den: 1, dropFrame: false };
  return {
    schemaVersion: "1.0",
    id: "kf-test-001",
    name: "Keyframe_Fade_Reel_Suite",
    sourceFormat: "capcut",
    fps,
    width: 1920,
    height: 1080,
    audioSampleRate: 48000,
    assets: [
      {
        id: "asset-v1",
        name: "A001_C004_HeroShot.mov",
        path: "/media/cameraA/A001_C004_HeroShot.mov",
        mediaType: "video",
        duration: fromSeconds(20, fps),
        width: 1920,
        height: 1080,
        hasVideo: true,
        hasAudio: true,
      },
      {
        id: "asset-a1",
        name: "Bed_Atmosphere.wav",
        path: "/media/audio/Bed_Atmosphere.wav",
        mediaType: "audio",
        duration: fromSeconds(20, fps),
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
            id: "c-hero",
            name: "A001_C004_HeroShot.mov",
            assetId: "asset-v1",
            sourcePath: "/media/cameraA/A001_C004_HeroShot.mov",
            sourceIn: fromSeconds(1, fps),
            sourceOut: fromSeconds(7, fps),
            timelineIn: zeroTime(30),
            timelineOut: fromSeconds(6, fps),
            speed: 1,
            volumeDb: 0,
            opacity: 0.9,
            enabled: true,
            transform: { x: 0.05, y: -0.02, scaleX: 1.1, scaleY: 1.1, rotation: 3 },
            crop: { left: 0.05, right: 0.05, top: 0.1, bottom: 0.1 },
            keyframes: {
              positionX: [
                { offset: zeroTime(30), value: 0, interpolation: "linear" },
                { offset: fromSeconds(3, fps), value: 0.15, interpolation: "ease" },
              ],
              positionY: [
                { offset: zeroTime(30), value: 0, interpolation: "linear" },
                { offset: fromSeconds(3, fps), value: -0.08, interpolation: "ease" },
              ],
              scaleX: [
                { offset: zeroTime(30), value: 1.0, interpolation: "linear" },
                { offset: fromSeconds(6, fps), value: 1.25, interpolation: "ease" },
              ],
              scaleY: [
                { offset: zeroTime(30), value: 1.0, interpolation: "linear" },
                { offset: fromSeconds(6, fps), value: 1.25, interpolation: "ease" },
              ],
              rotation: [
                { offset: zeroTime(30), value: 0, interpolation: "linear" },
                { offset: fromSeconds(6, fps), value: 6, interpolation: "linear" },
              ],
              opacity: [
                { offset: zeroTime(30), value: 0, interpolation: "linear" },
                { offset: fromSeconds(1, fps), value: 1, interpolation: "linear" },
              ],
            },
          },
        ],
      },
      {
        id: "a1",
        name: "A1 BGM",
        kind: "bgm",
        index: 0,
        clips: [
          {
            id: "c-bgm",
            name: "Bed_Atmosphere.wav",
            assetId: "asset-a1",
            sourcePath: "/media/audio/Bed_Atmosphere.wav",
            sourceIn: zeroTime(30),
            sourceOut: fromSeconds(6, fps),
            timelineIn: zeroTime(30),
            timelineOut: fromSeconds(6, fps),
            speed: 1,
            volumeDb: -6,
            opacity: 1,
            enabled: true,
            audioFade: {
              fadeIn: fromSeconds(1, fps),
              fadeOut: fromSeconds(1.5, fps),
            },
          },
        ],
      },
    ],
    markers: [],
  };
}

describe("Keyframes, Crop, Audio Fades & DaVinci Resolve Reel Name Auto-Synthesis", () => {
  it("synthesizes deterministic, collision-resistant Reel Names for Resolve & CMX 3600 EDL", () => {
    const r1 = synthesizeReelName("/Volumes/SSD/A001_C004.mov");
    const r2 = synthesizeReelName("/Volumes/SSD/A001_C004.mov");
    expect(r1).toBe("A001_C004");
    expect(r1).toBe(r2);

    // Non-ASCII Chinese filenames synthesize distinct deterministic reels
    const zh1 = synthesizeReelName("/Users/editor/素材/开场镜头1.mov");
    const zh2 = synthesizeReelName("/Users/editor/素材/开场镜头2.mov");
    expect(zh1).toMatch(/^REEL_[A-Z0-9]{4}$/);
    expect(zh2).toMatch(/^REEL_[A-Z0-9]{4}$/);
    expect(zh1).not.toBe(zh2);

    // CMX 3600 EDL reels are strictly <= 8 uppercase alphanumeric chars
    const edl1 = synthesizeEdlReelName("/media/Very_Long_Commercial_Master_Shot_001.mov");
    const edl2 = synthesizeEdlReelName("/media/Very_Long_Commercial_Master_Shot_002.mov");
    expect(edl1).toMatch(/^[A-Z0-9]{2,8}$/);
    expect(edl2).toMatch(/^[A-Z0-9]{2,8}$/);
    expect(edl1).not.toBe(edl2);
  });

  it("populates Reel Names on assets and clips via ensureTimelineReelNames", () => {
    const ir = ensureTimelineReelNames(buildRichKeyframeIr());
    expect(ir.assets[0]!.reelName).toBe("A001_C004_HEROSHOT");
    expect(ir.tracks[0]!.clips[0]!.reelName).toBe("A001_C004_HEROSHOT");
    expect(ir.tracks[1]!.clips[0]!.reelName).toBe("BED_ATMOSPHERE");
  });

  it("preserves keyframes, crop, opacity ramp, audio fade-in/out & Resolve Reel metadata across CapCut ↔ FCPXML", () => {
    const ir = buildRichKeyframeIr();
    const toCap = convertTimeline(ir, { to: "capcut" });
    expect(toCap.output.content).toContain("KFTypePositionX");
    expect(toCap.output.content).toContain("KFTypeScaleX");
    expect(toCap.output.content).toContain("KFTypeAlpha");
    expect(toCap.output.content).toContain("fade_in_duration");

    const fromCap = parseTimelineString(toCap.output.content, { format: "capcut" });
    const vCap = fromCap.tracks[0]!.clips[0]!;
    const aCap = fromCap.tracks[1]!.clips[0]!;
    expect(vCap.crop?.left).toBeCloseTo(0.05, 2);
    expect(vCap.crop?.top).toBeCloseTo(0.1, 2);
    expect(vCap.keyframes?.positionX?.length).toBe(2);
    expect(vCap.keyframes?.scaleX?.[1]!.value).toBeCloseTo(1.25, 2);
    expect(vCap.keyframes?.opacity?.length).toBe(2);
    expect(toSeconds(aCap.audioFade!.fadeIn!)).toBeCloseTo(1, 2);
    expect(toSeconds(aCap.audioFade!.fadeOut!)).toBeCloseTo(1.5, 2);

    // CapCut -> FCPXML v1.10
    const toFcp = convertTimeline(fromCap, { to: "fcpxml" });
    expect(toFcp.output.content).toContain('key="com.apple.proapps.studio.reel"');
    expect(toFcp.output.content).toContain("A001_C004_HEROSHOT");
    expect(toFcp.output.content).toContain("<adjust-crop");
    expect(toFcp.output.content).toContain("<keyframeAnimation>");
    expect(toFcp.output.content).toContain("<fadeIn");
    expect(toFcp.output.content).toContain("<fadeOut");

    const fromFcp = parseTimelineString(toFcp.output.content, { format: "fcpxml" });
    const vFcp = fromFcp.tracks[0]!.clips[0]!;
    const aFcp = fromFcp.tracks[1]!.clips[0]!;
    expect(vFcp.reelName).toBe("A001_C004_HEROSHOT");
    expect(vFcp.crop?.top).toBeCloseTo(0.1, 2);
    expect(vFcp.keyframes?.scaleX?.length).toBe(2);
    expect(vFcp.keyframes?.rotation?.[1]!.value).toBeCloseTo(6, 1);
    expect(vFcp.keyframes?.opacity?.[0]!.value).toBeCloseTo(0, 2);
    expect(toSeconds(aFcp.audioFade!.fadeIn!)).toBeCloseTo(1, 2);
    expect(toSeconds(aFcp.audioFade!.fadeOut!)).toBeCloseTo(1.5, 2);
  });

  it("preserves keyframes, crop, audio fade volume ramps & Reel Names across FCPXML ↔ Premiere xmeml ↔ OTIO", () => {
    const ir = buildRichKeyframeIr();
    const toXmeml = convertTimeline(ir, { to: "xmeml" });
    expect(toXmeml.output.content).toContain("<reel>");
    expect(toXmeml.output.content).toContain("<effectid>crop</effectid>");
    expect(toXmeml.output.content).toContain("<keyframe>");

    const fromXmeml = parseTimelineString(toXmeml.output.content, { format: "xmeml" });
    const vXm = fromXmeml.tracks[0]!.clips[0]!;
    const aXm = fromXmeml.tracks[1]!.clips[0]!;
    expect(vXm.reelName).toBe("A001_C004_HEROSHOT");
    expect(vXm.crop?.left).toBeCloseTo(0.05, 2);
    expect(vXm.keyframes?.scaleX?.[1]!.value).toBeCloseTo(1.25, 2);
    expect(vXm.keyframes?.rotation?.[1]!.value).toBeCloseTo(6, 1);
    expect(vXm.keyframes?.opacity?.length).toBe(2);
    expect(aXm.keyframes?.volumeDb?.length).toBe(4);
    expect(toSeconds(aXm.audioFade!.fadeIn!)).toBeCloseTo(1, 2);
    expect(toSeconds(aXm.audioFade!.fadeOut!)).toBeCloseTo(1.5, 2);

    // xmeml -> OTIO -> manifest
    const toOtio = convertTimeline(fromXmeml, { to: "otio" });
    expect(toOtio.output.content).toContain("ReelName");
    const fromOtio = parseTimelineString(toOtio.output.content, { format: "otio" });
    expect(countClipKeyframes(fromOtio.tracks[0]!.clips[0]!.keyframes)).toBeGreaterThanOrEqual(8);
    expect(fromOtio.tracks[0]!.clips[0]!.crop?.top).toBeCloseTo(0.1, 2);
    expect(fromOtio.tracks[0]!.clips[0]!.reelName).toBe("A001_C004_HEROSHOT");

    const toManifest = convertTimeline(fromOtio, { to: "manifest" });
    const fromManifest = parseTimelineString(toManifest.output.content, { format: "manifest" });
    expect(countClipKeyframes(fromManifest.tracks[0]!.clips[0]!.keyframes)).toBeGreaterThanOrEqual(8);
    expect(fromManifest.tracks[0]!.clips[0]!.crop?.left).toBeCloseTo(0.05, 2);
  });

  it("audits keyframes & audio fades in Fidelity Doctor and reports deltas in diffTimelines", () => {
    const base = buildRichKeyframeIr();
    const reportFcp = auditConversionFidelity(base, "fcpxml");
    expect(reportFcp.items.some((i) => i.feature.includes("Keyframes & audio fade"))).toBe(true);

    const edited = buildRichKeyframeIr();
    edited.tracks[0]!.clips[0]!.crop = { left: 0.15, right: 0.15, top: 0.1, bottom: 0.1 };
    edited.tracks[0]!.clips[0]!.keyframes!.rotation!.push({
      offset: fromSeconds(3, edited.fps),
      value: 3,
      interpolation: "linear",
    });
    edited.tracks[1]!.clips[0]!.audioFade = { fadeIn: fromSeconds(2, edited.fps) };

    const diff = diffTimelines(base, edited);
    const vChange = diff.changes.find((c) => c.clipName === "A001_C004_HeroShot.mov");
    const aChange = diff.changes.find((c) => c.clipName === "Bed_Atmosphere.wav");
    expect(vChange?.deltas.some((d) => d.field === "crop")).toBe(true);
    expect(vChange?.deltas.some((d) => d.field === "keyframes")).toBe(true);
    expect(aChange?.deltas.some((d) => d.field === "audio_fade")).toBe(true);
  });
});
