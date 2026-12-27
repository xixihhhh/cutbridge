import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCapCutDraft } from "../src/adapters/capcut.js";
import { parseShotManifest } from "../src/adapters/manifest.js";
import { auditConversionFidelity } from "../src/core/fidelity.js";
import { convertTimeline, parseTimelineString, readTimelineFile, serializeTimeline } from "../src/core/formats.js";
import { fromSeconds } from "../src/core/rational.js";

const dir = "examples/sample-capcut-draft";
const draft = () => JSON.parse(readFileSync(dir + "/draft_content.json", "utf8"));

describe("CapCut native material graph", () => {
  it("retains both effects, their native placement and exactly one marker through four cycles", () => {
    let { ir } = readTimelineFile(dir);
    const source = draft();
    for (let i = 0; i < 4; i++) {
      const { output, report } = convertTimeline(ir, { to: "capcut" });
      const doc = JSON.parse(output.content);
      expect(doc.materials.effects).toEqual(source.materials.effects);
      expect(doc.materials.stickers).toEqual(source.materials.stickers);
      expect(doc.tracks.at(-1)).toEqual(source.tracks.at(-1));
      expect(doc.tracks[0].segments[0].extra_material_refs).toEqual(["spd_100", "flt_glow_001"]);
      expect(doc.materials.speeds).toEqual(source.materials.speeds);
      expect(doc.time_marks).toBeNull();
      expect(doc.materials.time_marks).toHaveLength(1);
      ir = parseCapCutDraft(output.content);
      expect(ir.markers.map((m) => m.id)).toEqual(["tm_001"]);
      expect(ir.tracks.flatMap((t) => t.clips.flatMap((c) => c.effects?.map((e) => e.name) ?? [])))
        .toEqual(["Soft Glow Pro", "Viral Arrow Bounce"]);
      expect(report.generatedMarkers).toHaveLength(0);
      expect(report.score).toBe(100);
    }
  });

  it("repairs mirrored markers from older drafts without merging distinct simultaneous IDs", () => {
    const doc = draft();
    const mark = { ...doc.materials.time_marks[0], duration: 33333 };
    const anonymous = { time: 2, title: "anonymous" };
    doc.materials.time_marks = [mark, anonymous];
    doc.time_marks = [mark, mark, anonymous, { ...mark, id: "tm_002" }];
    const ir = parseCapCutDraft(doc);
    const again = parseCapCutDraft(convertTimeline(ir, { to: "capcut" }).output.content);
    expect(again.markers).toHaveLength(3);
    expect(again.markers.filter((m) => m.duration)).toHaveLength(2);
  });

  it("updates edited fields without dropping opaque refs, curve speeds, holds or Bézier controls", () => {
    const doc = draft();
    const seg = doc.tracks[0].segments[0];
    const pt = { id: "k", time_offset: 0, values: [1], curveType: "Bezier", left_control: { x: 2, y: 3 } };
    seg.common_keyframes = [
      { id: "k1", property_type: "KFTypeScaleX", keyframe_list: [pt, { ...pt, time_offset: 500000, curveType: "Hold" }] },
      { id: "k2", property_type: "KFTypeCustom", keyframe_list: [pt] },
    ];
    doc.materials.speeds[0].curve_speed = { points: [0, 4] };
    doc.materials.masks = [{ id: "mask-1", opaque: true }];
    seg.extra_material_refs.push("mask-1");
    const ir = parseCapCutDraft(doc);
    ir.tracks[0]!.clips[0]!.volumeDb = -6;
    const out = JSON.parse(convertTimeline(ir, { to: "capcut" }).output.content);
    const restored = out.tracks[0].segments[0];
    expect(restored.volume).toBeCloseTo(0.501, 3);
    expect(restored.extra_material_refs).toEqual(seg.extra_material_refs);
    expect(restored.common_keyframes).toEqual(expect.arrayContaining(seg.common_keyframes));
    expect(out.materials.speeds).toEqual(doc.materials.speeds);
    expect(out.materials.masks).toEqual(doc.materials.masks);
    const other = auditConversionFidelity(ir, "fcpxml");
    expect(other.items.filter((i) => i.level !== "green").map((i) => i.feature))
      .toEqual(expect.arrayContaining(["CapCut speed curve", "CapCut keyframe data"]));
  });
});

describe("Fidelity Doctor reads the serialized output", () => {
  it("names missing effects, a dropped transition, a changed point and a missing marker even within one format", () => {
    const { ir } = readTimelineFile(dir);
    ir.tracks[0]!.clips[0]!.keyframes = { positionX: [{ offset: fromSeconds(2), value: 1, interpolation: "bezier" }] };
    const altered = structuredClone(ir);
    for (const track of altered.tracks) for (const clip of track.clips) {
      delete clip.effects;
      delete clip.transitionOut;
    }
    altered.tracks[0]!.clips[0]!.keyframes!.positionX![0] = { offset: fromSeconds(9), value: 777, interpolation: "ease" };
    altered.markers = [];
    const report = auditConversionFidelity(ir, "capcut", { serialized: serializeTimeline(altered, "capcut").content });
    expect(report.score).toBeLessThan(100);
    const problems = report.items.filter((i) => i.level !== "green");
    expect(problems.map((i) => i.category)).toEqual(expect.arrayContaining(["effects", "markers", "keyframes", "transitions"]));
    for (const name of ["Soft Glow Pro", "Viral Arrow Bounce", "Hook Beat Drop", "Cross Dissolve", "positionX", "777"]) {
      expect(problems.some((i) => i.message.includes(name))).toBe(true);
    }
  });

  it("reports lost stills and unreadable output as red, and does not inject markers into subtitle files", () => {
    const ir = parseShotManifest({ schema_version: "1.0", source_tool: "dramake", shots: [
      { id: "still01", media_kind: "image", source_uri: "poster.png", timeline_in_s: 0, timeline_out_s: 3 },
    ] });
    const empty = auditConversionFidelity(ir, "manifest", { serialized: '{"schema_version":"1.0","shots":[]}' });
    expect(empty.grade).toBe("red");
    expect(empty.items.some((i) => i.category === "stills" && i.message.includes("still01"))).toBe(true);
    expect(auditConversionFidelity(ir, "otio", { serialized: "{" }).grade).toBe("red");
    const sub = convertTimeline(readTimelineFile(dir).ir, { to: "srt" });
    expect(sub.report.generatedMarkers).toHaveLength(0);
    expect(sub.report.items.some((i) => i.category === "markers" && i.level === "yellow")).toBe(true);
  });
});

describe("losses at the XML import boundary", () => {
  it("flags nonlinear time maps, compound clips, filters and surround before the flat IR hides them", () => {
    const ir = parseTimelineString(`<fcpxml version="1.10"><resources>
      <format id="r1" frameDuration="1/24s"/>
      <asset id="r2" src="file:///still.png" hasVideo="1" duration="20s" audioChannels="6"/>
      </resources><sequence format="r1" audioRate="96k" audioLayout="surround"><spine>
      <asset-clip ref="r2" duration="20s"><timeMap>
        <timept time="0s" value="0s"/><timept time="10s" value="5s"/><timept time="20s" value="0s"/>
      </timeMap><filter-video name="Tint"/></asset-clip>
      <ref-clip name="Nested" duration="18s" ref="r3"/></spine></sequence></fcpxml>`);
    expect(ir.assets[0]!.mediaType).toBe("image");
    const report = auditConversionFidelity(ir, "fcpxml");
    expect(report.grade).toBe("red");
    const issues = report.items.filter((i) => i.level !== "green").map((i) => i.message).join(" ");
    for (const detail of ["3 time points", "Nested", "Tint", "surround", "6 channels"]) expect(issues).toContain(detail);
  });

  it("flags xmeml nested sequences, links, unhandled filters and source channel mapping", () => {
    const ir = parseTimelineString(`<xmeml version="4"><sequence><rate><timebase>24</timebase></rate>
      <media><video><track><clipitem id="inner"><start>0</start><end>48</end><sequence/>
        <sourcetrack><trackindex>5</trackindex></sourcetrack><link><linkclipref>source</linkclipref></link>
        <filter><effect><effectid>filmgrain</effectid></effect></filter>
      </clipitem></track></video></media></sequence></xmeml>`);
    const report = auditConversionFidelity(ir, "xmeml");
    expect(report.grade).toBe("red");
    for (const category of ["cuts", "audio", "effects", "tracks"]) {
      expect(report.items.some((i) => i.level !== "green" && i.category === category)).toBe(true);
    }
  });

  it.each(["fcpxml", "xmeml"] as const)("samples asynchronously keyed axes at their union in %s", (to) => {
    const ir = parseCapCutDraft(draft());
    const clip = ir.tracks[0]!.clips[0]!;
    clip.keyframes = {
      positionX: [{ offset: fromSeconds(0), value: 0 }, { offset: fromSeconds(2), value: 1 }],
      positionY: [{ offset: fromSeconds(1), value: 1 }, { offset: fromSeconds(3), value: 3 }],
    };
    const { output, report } = convertTimeline(ir, { to });
    const keys = parseTimelineString(output.content).tracks[0]!.clips[0]!.keyframes!;
    expect(keys.positionX!.map((p) => p.value)).toEqual([0, 0.5, 1, 1]);
    expect(keys.positionY!.map((p) => p.value)).toEqual([1, 1, 2, 3]);
    expect(report.items.some((i) => i.level === "yellow" && i.category === "keyframes")).toBe(true);
  });
});
