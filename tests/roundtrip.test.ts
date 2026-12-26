import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EncryptedCapCutDraftError, isEncryptedCapCutContent, parseCapCutDraft } from "../src/adapters/capcut.js";
import { injectSubtitles, serializeSrt, serializeVtt } from "../src/adapters/subtitles.js";
import {
  convertTimeline,
  detectFormat,
  parseTimelineString,
  readTimelineFile,
  serializeTimeline,
} from "../src/core/formats.js";
import { computeTimelineDuration, getSubtitleClips } from "../src/core/ir.js";
import { toSeconds } from "../src/core/rational.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

describe("Bidirectional NLE adapters & full 6-format round-trip chain", () => {
  it("parses bundled multi-track CapCut draft with speeds, transforms, audio gain, captions & proprietary effects", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    expect(ir.sourceFormat).toBe("capcut");
    expect(ir.name).toBe("ProductLaunch_Ep04_CapCut");
    expect(ir.width).toBe(1920);
    expect(ir.height).toBe(1080);
    expect(Math.round(toSeconds(computeTimelineDuration(ir)))).toBe(24);

    // Multi-track check: V1, V2 overlay, A1 voiceover, A2 BGM, T1 subtitles
    expect(ir.tracks.find((t) => t.kind === "video")?.clips.length).toBe(5);
    expect(ir.tracks.find((t) => t.kind === "overlay")?.clips.length).toBe(2);
    expect(ir.tracks.find((t) => t.kind === "voiceover")?.clips.length).toBe(1);
    expect(ir.tracks.find((t) => t.kind === "bgm")?.clips.length).toBe(1);
    expect(getSubtitleClips(ir).length).toBe(5);

    // Speed ramp + slow-mo check
    const v1 = ir.tracks.find((t) => t.kind === "video")!;
    expect(v1.clips[1]!.speed).toBe(1.5);
    expect(v1.clips[3]!.speed).toBe(0.5);

    // BGM volume ~ -12 dB
    const bgmClip = ir.tracks.find((t) => t.kind === "bgm")!.clips[0]!;
    expect(Math.abs(bgmClip.volumeDb - -12)).toBeLessThan(0.1);

    // Proprietary CapCut filter & sticker detected on V1 clips
    const allFx = v1.clips.flatMap((c) => c.effects ?? []);
    expect(allFx.some((f) => f.name === "Soft Glow Pro" && f.category === "filter")).toBe(true);
    expect(allFx.some((f) => f.name === "Viral Arrow Bounce" && f.category === "sticker")).toBe(true);
  });

  it("completes lossless multi-hop round-trip: capcut → fcpxml → xmeml → otio → manifest → capcut", () => {
    const { ir: startIr } = readTimelineFile(SAMPLE_CAPCUT_DIR);

    // 1. CapCut -> FCPXML v1.10 (with auto-downgrade markers)
    const step1 = convertTimeline(startIr, { to: "fcpxml" });
    expect(step1.output.content).toContain('<fcpxml version="1.10">');
    expect(step1.output.content).toContain("[CutBridge] Downgraded capcut filter: Soft Glow Pro");
    expect(detectFormat(step1.output.content)).toBe("fcpxml");
    const irFromFcp = parseTimelineString(step1.output.content);
    expect(irFromFcp.tracks.find((t) => t.kind === "video")?.clips.length).toBe(5);
    expect(irFromFcp.tracks.find((t) => t.kind === "overlay")?.clips.length).toBe(2);
    expect(getSubtitleClips(irFromFcp).length).toBe(5);
    expect(irFromFcp.markers.some((m) => m.name.includes("Soft Glow Pro"))).toBe(true);

    // 2. FCPXML -> Premiere Pro xmeml v4
    const step2 = convertTimeline(irFromFcp, { to: "xmeml" });
    expect(step2.output.content).toContain('<xmeml version="4">');
    expect(detectFormat(step2.output.content)).toBe("xmeml");
    const irFromXmeml = parseTimelineString(step2.output.content);
    expect(irFromXmeml.tracks.find((t) => t.kind === "video")?.clips.length).toBe(5);
    expect(irFromXmeml.tracks.find((t) => t.kind === "overlay")?.clips.length).toBe(2);
    expect(getSubtitleClips(irFromXmeml).length).toBe(5);
    expect(irFromXmeml.tracks.find((t) => t.kind === "video")!.clips[1]!.speed).toBeCloseTo(1.5, 2);

    // 3. xmeml -> OpenTimelineIO (.otio)
    const step3 = convertTimeline(irFromXmeml, { to: "otio" });
    expect(step3.output.content).toContain('"OTIO_SCHEMA": "Timeline.1"');
    expect(detectFormat(step3.output.content)).toBe("otio");
    const irFromOtio = parseTimelineString(step3.output.content);
    expect(irFromOtio.tracks.find((t) => t.kind === "video")?.clips.length).toBe(5);
    expect(irFromOtio.tracks.find((t) => t.kind === "overlay")?.clips.length).toBe(2);
    expect(getSubtitleClips(irFromOtio).length).toBe(5);

    // 4. OTIO -> shot-manifest.json v1.0
    const step4 = convertTimeline(irFromOtio, { to: "manifest" });
    const parsedManifest = JSON.parse(step4.output.content) as Record<string, unknown>;
    expect(parsedManifest.schema_version).toBe("1.0");
    expect(parsedManifest.source_tool).toBe("hotclip");
    expect(parsedManifest.aspect_ratio).toBe("16:9");
    expect(Array.isArray(parsedManifest.shots)).toBe(true);
    expect((parsedManifest.shots as unknown[]).length).toBe(5);
    // Verify canonical v1.0 track kinds strictly in video|audio|subtitle|overlay
    const trackKinds = (parsedManifest.tracks as Array<{ kind: string }>).map((t) => t.kind);
    expect(trackKinds.every((k) => ["video", "audio", "subtitle", "overlay"].includes(k))).toBe(true);
    expect(detectFormat(step4.output.content)).toBe("manifest");

    const irFromManifest = parseTimelineString(step4.output.content);
    expect(irFromManifest.tracks.find((t) => t.kind === "video")?.clips.length).toBe(5);
    expect(irFromManifest.tracks.find((t) => t.kind === "overlay")?.clips.length).toBe(2);
    expect(getSubtitleClips(irFromManifest).length).toBe(5);

    // 5. shot-manifest -> CapCut plaintext draft bundle
    const step5 = convertTimeline(irFromManifest, { to: "capcut" });
    expect(step5.output.capcutBundle?.draftMetaInfo.draft_name).toBe("ProductLaunch_Ep04_CapCut");
    const irBackToCapCut = parseTimelineString(step5.output.content);
    expect(Math.round(toSeconds(computeTimelineDuration(irBackToCapCut)))).toBe(24);
    expect(irBackToCapCut.tracks.find((t) => t.kind === "video")?.clips.length).toBe(5);
    expect(irBackToCapCut.tracks.find((t) => t.kind === "overlay")?.clips.length).toBe(2);
    expect(getSubtitleClips(irBackToCapCut).length).toBe(5);
    expect(irBackToCapCut.markers.some((m) => m.name.includes("Soft Glow Pro"))).toBe(true);
  });

  it("round-trips CMX 3600 EDL with deterministic Reel Names, M2 speeds & Resolve markers cleanly", () => {
    const { ir } = readTimelineFile(SAMPLE_FCPXML);
    const edlOut = convertTimeline(ir, { to: "edl" });
    expect(edlOut.output.content).toContain("TITLE: ProductLaunch_Ep04_ResolveV2");
    expect(edlOut.output.content).toMatch(/M2\s+[A-Z0-9]{2,8}\s+037\.5/);
    expect(edlOut.output.content).not.toContain("001  AX");
    expect(edlOut.output.content).toContain("Client Approved Cut v2");
    expect(detectFormat(edlOut.output.content)).toBe("edl");

    const reparsed = parseTimelineString(edlOut.output.content);
    expect(reparsed.tracks.find((t) => t.kind === "video")?.clips.length).toBe(4);
    expect(reparsed.tracks.find((t) => t.kind === "video")!.clips[1]!.speed).toBeCloseTo(1.25, 1);
    expect(reparsed.tracks.find((t) => t.kind === "video")!.clips[0]!.reelName).toBeTruthy();
    expect(reparsed.markers.some((m) => m.name.includes("Client Approved Cut v2"))).toBe(true);
  });

  it("imports external HotClip / ClipForge shot-manifest.json v1.0 without CutBridge metadata", () => {
    const clipforgeManifest = JSON.stringify({
      schema_version: "1.0",
      source_tool: "clipforge",
      fps: 30,
      aspect_ratio: "9:16",
      title: "Serum Launch Reel",
      tracks: [
        { id: "v1", kind: "video", name: "Main Video" },
        { id: "a1-vo", kind: "audio", role: "voiceover", uri: "/media/vo.wav", volume: 1 },
        { id: "a2-bgm", kind: "audio", role: "bgm", uri: "/media/bgm.mp3", volume: 0.25 },
        { id: "t1-sub", kind: "subtitle", name: "Subtitles" },
      ],
      shots: [
        {
          id: "shot-001",
          title: "Hook Reveal",
          source_uri: "/media/hook.mp4",
          source_in_s: 0,
          source_out_s: 3.5,
          timeline_in_s: 0,
          timeline_out_s: 3.5,
          speed: 1,
          transition_in: null,
          transition_out: "fade",
          prompt: "Close-up macro shot",
          hook: "3 seconds to glass skin",
          score: 94,
          subtitles: [{ start_s: 0, end_s: 3.5, text: "3 seconds to glass skin", language: "en" }],
        },
        {
          id: "shot-002",
          title: "Demo Application",
          source_uri: "/media/demo.mp4",
          source_in_s: 1.0,
          source_out_s: 5.0,
          timeline_in_s: 3.5,
          timeline_out_s: 7.5,
          speed: 1,
          transition_in: "fade",
          transition_out: null,
          prompt: null,
          hook: null,
          score: 88,
          subtitles: [{ start_s: 3.5, end_s: 7.5, text: "Apply two drops every morning.", language: "en" }],
        },
      ],
    });

    const ir = parseTimelineString(clipforgeManifest);
    expect(ir.width).toBe(1080);
    expect(ir.height).toBe(1920);
    expect(ir.tracks.find((t) => t.kind === "video")?.clips.length).toBe(2);
    expect(ir.tracks.find((t) => t.kind === "voiceover")?.clips.length).toBe(1);
    expect(ir.tracks.find((t) => t.kind === "bgm")?.clips.length).toBe(1);
    expect(getSubtitleClips(ir).length).toBe(2);

    // Export straight to FCPXML & CapCut
    const fcp = serializeTimeline(ir, "fcpxml");
    expect(fcp.content).toContain("3 seconds to glass skin");
    const cap = serializeTimeline(ir, "capcut");
    expect(cap.content).toContain("Serum Launch Reel");
  });

  it("extracts and round-trips SRT & WebVTT subtitles accurately", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const srt = serializeSrt(ir);
    expect(srt).toContain("00:00:00,300 --> 00:00:04,500");
    expect(srt).toContain("剪映草稿 3 秒无损转达芬奇");

    const vtt = serializeVtt(ir);
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("00:00:00.300 --> 00:00:04.500");

    const injected = injectSubtitles(ir, "1\n00:00:01,000 --> 00:00:03,000\nReplaced caption line\n", "srt");
    expect(getSubtitleClips(injected).length).toBe(1);
    expect(getSubtitleClips(injected)[0]!.text).toBe("Replaced caption line");
  });

  it("gracefully detects encrypted CapCut draft_content.json with recovery guidance", () => {
    const fakeEncryptedBase64 = "U2FsdGVkX19xY3V0YnJpZGdlZW5jcnlwdGVkZ2liYmVyaXNoMTIzNDU2Nzg5MA==";
    expect(isEncryptedCapCutContent(fakeEncryptedBase64)).toBe(true);
    expect(() => parseCapCutDraft(fakeEncryptedBase64, { filePath: "/draft/draft_content.json" })).toThrow(
      EncryptedCapCutDraftError
    );
    const validRaw = readFileSync(resolve(SAMPLE_CAPCUT_DIR, "draft_content.json"), "utf8");
    expect(isEncryptedCapCutContent(validRaw)).toBe(false);
  });

  it("preserves exact 29.97fps NTSC rational timebases across FCPXML, xmeml, and OTIO", () => {
    const raw2997 = readFileSync(resolve(SAMPLE_CAPCUT_DIR, "draft_content.json"), "utf8").replace(
      '"fps": 30',
      '"fps": 29.97'
    );
    const ir = parseTimelineString(raw2997, { filePath: "draft_content.json" });
    expect(ir.fps.num).toBe(30000);
    expect(ir.fps.den).toBe(1001);

    const fcp = convertTimeline(ir, { to: "fcpxml" });
    expect(fcp.output.content).toContain('frameDuration="1001/30000s"');
    const fromFcp = parseTimelineString(fcp.output.content);
    expect(fromFcp.fps).toEqual({ num: 30000, den: 1001, dropFrame: true });

    const xmeml = convertTimeline(fromFcp, { to: "xmeml" });
    expect(xmeml.output.content).toContain("<ntsc>TRUE</ntsc>");
    const fromXmeml = parseTimelineString(xmeml.output.content);
    expect(fromXmeml.fps.num).toBe(30000);
    expect(fromXmeml.fps.den).toBe(1001);
  });
});
