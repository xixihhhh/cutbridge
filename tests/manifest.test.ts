import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseShotManifest, serializeShotManifest } from "../src/adapters/manifest.js";
import { convertTimeline, parseTimelineString } from "../src/core/formats.js";
import { getSubtitleClips } from "../src/core/ir.js";
import { fromSeconds, toSeconds } from "../src/core/rational.js";

// HotClip jump cuts after ClipForge POST → database reopen → GET.
const hotclip = JSON.parse(readFileSync("examples/hotclip.shot-manifest.json", "utf8"));
const effects = [
  { id: "e1", name: "Glow", category: "effect", sourceFormat: "capcut" },
  { id: "e2", name: "Tint", category: "filter", sourceFormat: "capcut" },
];
const markers = [{ id: "m1", name: "approved", timeSec: 1, color: "blue", note: "OK" }];

describe("shot-manifest v1.0 interchange", () => {
  it.each([30, 29.97])("keeps public edited-time cues stable at %s fps", (fps) => {
    const original = { ...hotclip, fps };
    let ir = parseShotManifest(original);
    for (let i = 0; i < 3; i++) {
      const { output } = convertTimeline(ir, { to: "manifest" });
      const out = JSON.parse(output.content);
      expect(out.shots).toEqual(hotclip.shots);
      expect(out.source_tool).toBe("hotclip");
      expect(out.project_id).toBe("probe-hotclip");
      expect(out.metadata).toMatchObject(hotclip.metadata);
      expect(out.tracks).toHaveLength(3);
      ir = parseShotManifest(out);
      expect(getSubtitleClips(ir).map((c) => [toSeconds(c.timelineIn), toSeconds(c.timelineOut)]))
        .toEqual([[0.5, 1], [2.5, 3]]);
    }
  });

  it("keeps both cues through the FCPXML editing path", () => {
    const ir = parseShotManifest(hotclip);
    const out = parseTimelineString(convertTimeline(ir, { to: "fcpxml" }).output.content);
    expect(JSON.parse(serializeShotManifest(out)).shots.map((s: any) => s.subtitles))
      .toEqual(hotclip.shots.map((s: any) => s.subtitles));
  });

  it("preserves producer namespaces, named effects and one marker through repeated conversions", () => {
    const original = {
      ...hotclip, source_tool: "cutbridge", source: "cutbridge", project_id: "probe-cutbridge",
      extensions: { dramake: { approved: ["h_seg_1"] }, future: { value: [0, false, null] } },
      metadata: {
        scriptId: "1cf349bf-4c95-48bc-b1e0-231098786c2c", scriptVersion: 1,
        screenforge: { camera: { zoom: 1.2 } }, nodereel: { run: "seed" },
        cutbridge: { width: 1080, height: 1920, custom: { id: 10 },
          shotExtras: { h_seg_1: { effects, approval: true } }, markers, extraTracks: [] },
      },
    };
    let ir = parseShotManifest(original);
    for (let i = 0; i < 3; i++) {
      const out = JSON.parse(convertTimeline(ir, { to: "manifest" }).output.content);
      expect(out.shots).toEqual(hotclip.shots);
      expect(out.source).toBe("cutbridge");
      expect(out.source_tool).toBe("cutbridge");
      expect(out.extensions).toEqual(original.extensions);
      expect(out.metadata).toMatchObject({
        ...original.metadata, cutbridge: { custom: { id: 10 }, shotExtras: original.metadata.cutbridge.shotExtras, markers },
      });
      ir = parseShotManifest(out);
      expect(ir.tracks[0]!.clips[0]!.effects).toEqual(effects);
      expect(ir.markers).toHaveLength(1);
    }
  });

  it("distinguishes stills from audio by media_kind and referenced track role", () => {
    const image = { ...hotclip.shots[0], track_id: "v1", media_kind: "image", source_uri: "cover.png",
      metadata: { license: "original" }, extensions: { dramake: { accepted: true } } };
    const source = { id: "composition", version: 1 };
    const ir = parseShotManifest({ ...hotclip, source,
      shots: [image, { ...image, id: "a", track_id: "a1" }, { ...image, id: "b", media_kind: "audio" }] });
    expect(ir.assets).toMatchObject([{ path: "cover.png", hasAudio: false, mediaType: "image" }]);
    expect(ir.tracks[0]!.clips).toHaveLength(1);
    const out = JSON.parse(serializeShotManifest(ir));
    expect(out.shots).toEqual([image]);
    expect(out.source).toEqual(source);
    expect(parseShotManifest(out).assets[0]!.mediaType).toBe("image");
  });

  it("round-trips Dramake approval, speed, overlaps and edited transition duration", () => {
    const extensions = { dramake: { shot_metadata: { E01: { approved: true }, E02: { approved: false } } } };
    const ir = parseShotManifest({ ...hotclip, source_tool: "dramake", extensions, fps: 24, shots: [
      { ...hotclip.shots[0], id: "E01", source_in_s: 0, source_out_s: 6, speed: 2, timeline_out_s: 3, transition_out: "fade" },
      { ...hotclip.shots[1], id: "E02", timeline_in_s: 2.5, timeline_out_s: 7.5, transition_in: "fade" },
    ] });
    ir.tracks[0]!.clips[0]!.transitionOut!.duration = fromSeconds(0.375);
    const out = JSON.parse(serializeShotManifest(ir));
    expect(out.extensions).toEqual(extensions);
    expect(out.shots).toMatchObject([{ id: "E01", speed: 2 }, { id: "E02", timeline_in_s: 2.5, timeline_out_s: 7.5 }]);
    expect(toSeconds(parseShotManifest(out).tracks[0]!.clips[0]!.transitionOut!.duration)).toBe(0.375);
  });
});
