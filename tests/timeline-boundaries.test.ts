import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseOtio, serializeOtio } from "../src/adapters/otio.js";
import { parseTimelineString, readTimelineFile, serializeTimeline } from "../src/core/formats.js";
import { computeTimelineDuration, getSubtitleClips, type TimelineIR } from "../src/core/ir.js";
import { fromFrames, toFrames, type RationalTime } from "../src/core/rational.js";

const fps = { num: 25, den: 1 };
const frames = (t: RationalTime) => toFrames(t, fps);
const duration = (ir: TimelineIR) => frames(computeTimelineDuration(ir));
const corpus = (name: string) => readTimelineFile("conformance/corpus/" + name).ir;
const rt = (value: number) => ({ value, rate: 25 });
const range = (start: number, length: number) => ({ start_time: rt(start), duration: rt(length) });
const clip = (length: number) => ({ OTIO_SCHEMA: "Clip.1", source_range: range(10, length),
  media_reference: { OTIO_SCHEMA: "ExternalReference.1", target_url: "file:///rushes/a.mov" } });
const gap = (length: number) => ({ OTIO_SCHEMA: "Gap.1", source_range: range(0, length) });
const dissolve = (before: number, after: number) => ({
  OTIO_SCHEMA: "Transition.1", in_offset: rt(before), out_offset: rt(after),
});
const track = (...children: object[]) => ({ OTIO_SCHEMA: "Track.1", children });
const timeline = (...children: object[]) => parseOtio({ OTIO_SCHEMA: "Timeline.1", tracks: { children } });

describe("Timeline boundaries", () => {
  it.each(["otio", "fcpxml", "xmeml", "capcut", "manifest"] as const)(
    "preserves the edit independently of sequence length through repeated %s exports", format => {
      for (const [name, expected] of [["tail-dissolve", 59], ["tail-gap", 67]] as const) {
        let ir = corpus(name + ".otio");
        for (let i = 0; i < 3; i++) {
          const { content } = serializeTimeline(ir, format);
          ir = parseTimelineString(content, { format });
          const item = ir.tracks[0]!.clips[0]!;
          expect([item.timelineIn, item.timelineOut, item.sourceIn, item.sourceOut].map(frames)).toEqual([0, 50, 25, 75]);
          expect(duration(ir)).toBe(expected);
          if (name === "tail-dissolve" && format !== "capcut") {
            expect([item.transitionOut!.inOffset!, item.transitionOut!.outOffset!].map(frames)).toEqual([4, 9]);
          }
        }
      }
    });

  it("counts outside handles once and keeps the transition on its own side of a gap", () => {
    const ir = timeline(track(dissolve(3, 2), clip(20), dissolve(5, 7), clip(27), dissolve(4, 9)));
    expect(duration(ir)).toBe(59);
    const again = parseOtio(serializeOtio(ir));
    expect(duration(again)).toBe(59);
    expect(again.tracks[0]!.clips.map(c => [frames(c.timelineIn), frames(c.timelineOut)])).toEqual([[0, 20], [20, 47]]);
    const againstBlack = timeline(track(clip(20), dissolve(2, 6), gap(3), dissolve(4, 5), clip(27)));
    expect(duration(againstBlack)).toBe(50);
    const children = JSON.parse(serializeOtio(againstBlack)).tracks.children[0].children;
    expect(children.map((c: { OTIO_SCHEMA: string }) => c.OTIO_SCHEMA))
      .toEqual(["Clip.2", "Transition.1", "Gap.1", "Transition.1", "Clip.2"]);
    expect(duration(parseOtio(serializeOtio(againstBlack)))).toBe(50);
  });

  it("does not invent a half-transition beyond the sequence when offsets are absent", () => {
    const ir = timeline(track(clip(50)));
    ir.tracks[0]!.clips[0]!.transitionOut = { type: "Dissolve", duration: fromFrames(13, fps) };
    for (const format of ["otio", "fcpxml", "xmeml"] as const) {
      const back = parseTimelineString(serializeTimeline(ir, format).content, { format });
      expect(duration(back)).toBe(50);
    }
  });

  it("does not add a transition handle to a shorter explicit gap at the end", () => {
    const ir = timeline(track(clip(48), dissolve(4, 9), gap(2)));
    for (const format of ["otio", "fcpxml", "xmeml", "manifest", "capcut"] as const) {
      const back = parseTimelineString(serializeTimeline(ir, format).content, { format });
      expect(duration(back), format).toBe(50);
      expect(frames(back.tracks[0]!.trailingGap!)).toBe(2);
    }
  });

  it("recovers a real trailing FCPXML gap without a duration header and does not truncate a longer clip", () => {
    const xml = serializeTimeline(corpus("tail-gap.otio"), "fcpxml").content;
    expect(xml).toContain('<gap name="Gap" offset="2s" start="0s" duration="17/25s"');
    expect(duration(parseTimelineString(xml.replace(' duration="67/25s"', "")))).toBe(67);
    const xmeml = serializeTimeline(corpus("tail-gap.otio"), "xmeml").content;
    expect(duration(parseTimelineString(xmeml.replace("<duration>67", "<duration>10")))).toBe(50);
    expect(() => parseTimelineString(xmeml.replace("<duration>67", "<duration>9007199254740992")))
      .toThrow(/Unsafe time value/);
  });

  it("retains gap-only sequences and projects a declared tail only once across tracks", () => {
    for (const format of ["fcpxml", "xmeml", "capcut", "manifest", "otio"] as const) {
      for (const ir of [timeline(track(gap(67))), timeline(track(clip(20)), track(clip(50), gap(17)))]) {
        const back = parseTimelineString(serializeTimeline(ir, format).content, { format });
        expect(duration(back), format).toBe(67);
        expect(back.tracks.filter(t => t.trailingGap?.value)).toHaveLength(1);
      }
    }
  });

  it("applies the container source window to child cuts, sampled media and the next edit", () => {
    const ir = corpus("nested-trim.otio");
    const [, tail] = ir.tracks[0]!.clips;
    const child = ir.tracks[1]!.clips[0]!;
    expect([child.timelineIn, child.timelineOut, child.sourceIn, child.sourceOut, tail!.timelineIn].map(frames))
      .toEqual([15, 55, 37, 77, 55]);
    const fast = { ...clip(30), effects: [{ OTIO_SCHEMA: "LinearTimeWarp.1", time_scalar: 2 }] };
    const inner = { ...track(clip(10), fast, clip(15)), source_range: range(15, 20) };
    const nested = timeline(track(clip(10), inner, clip(30)));
    const retained = nested.tracks[1]!.clips;
    expect(retained).toHaveLength(1);
    expect([retained[0]!.sourceIn, retained[0]!.sourceOut, retained[0]!.timelineIn, retained[0]!.timelineOut].map(frames))
      .toEqual([20, 60, 10, 30]);
    expect(duration(nested)).toBe(60);
  });

  it.each([[0, 25], [25, 25], [1, 24], [22, 5], [24, 2]])(
    "clips an interior transition to a parent window starting at %i for %i frames", (start, length) => {
      const ir = timeline({ ...track(clip(25), dissolve(4, 9), clip(25)), source_range: range(start, length) });
      expect(duration(ir)).toBe(length);
      expect(duration(parseOtio(serializeOtio(ir)))).toBe(length);
      expect(ir.importWarnings).toContainEqual(expect.objectContaining({ feature: "Transition trimmed at container edge" }));
    });

  it("flattens simple referenced FCPXML storylines with trim and offset, keeping unresolved compounds red", () => {
    const src = readFileSync("conformance/corpus/fcp-compound.fcpxml", "utf8");
    const trimmed = src.replace('ref="r3" duration="2s"', 'ref="r3" offset="1s" start="10/25s" duration="1s"');
    const ir = parseTimelineString(trimmed);
    const c = ir.tracks[0]!.clips[0]!;
    expect(c.sourcePath).toBe("/rushes/A B.mov");
    expect([c.timelineIn, c.timelineOut, c.sourceIn, c.sourceOut].map(frames)).toEqual([25, 50, 10, 35]);
    expect(ir.importWarnings).toContainEqual(expect.objectContaining({ feature: "Compound clip flattened" }));
    for (const invalid of [src.replace('ref="r3"', 'ref="missing"'), src.replace('asset-clip ref="r2"', 'ref-clip ref="r3"')]) {
      const unresolved = parseTimelineString(invalid);
      expect(unresolved.importWarnings).toContainEqual(expect.objectContaining({ feature: "Unsupported compound clip", severity: "red" }));
      expect(unresolved.tracks[0]!.clips).toHaveLength(0);
    }
  });

  it.each(["dual-overlap", "speaker-overlap"])("keeps %s subtitle intervals by writing parallel tracks", name => {
    const ir = corpus(name + ".shot-manifest.json");
    const cues = (tl: TimelineIR) => getSubtitleClips(tl).map(c => [c.text, frames(c.timelineIn), frames(c.timelineOut)]);
    const back = parseOtio(serializeOtio(ir));
    expect(back.tracks.filter(t => t.kind === "subtitle")).toHaveLength(2);
    expect(cues(back)).toEqual(cues(ir));
    expect(ir.tracks.filter(t => t.kind === "subtitle")).toHaveLength(1);
  });
});
