import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { parseOtio, serializeOtio } from "../src/adapters/otio.js";
import { convertTimeline, parseTimelineString, readTimelineFile } from "../src/core/formats.js";
import { computeTimelineDuration, getSubtitleClips } from "../src/core/ir.js";
import { toSeconds } from "../src/core/rational.js";

const python = [process.env.CUTBRIDGE_PYTHON, "python3", "python"].find((p) =>
  p && spawnSync(p, ["-c", "import opentimelineio"], { timeout: 10000 }).status === 0);
if (!python && process.env.CUTBRIDGE_REQUIRE_OTIO === "1") {
  throw new Error("The reference job requires Python OpenTimelineIO 0.18.1");
}

function reference(mode: "fixture" | "read", input = "") {
  const result = spawnSync(python!, ["tests/otio_reference.py", mode], {
    encoding: "utf8", input, env: { ...process.env, PYTHONUTF8: "1" }, timeout: 10000,
  });
  expect(result.status, result.stderr || String(result.error)).toBe(0);
  return JSON.parse(result.stdout);
}

describe.skipIf(!python)("Python OpenTimelineIO reference", () => {
  it.each([
    ["plain", 50, 0, 0], ["tail transition", 41, 9, 0], ["trailing gap", 33, 0, 17],
    ["short handle", 47, 3, 0], ["short gap", 48, 0, 2],
  ] as const)("keeps a 50-frame sequence with %s", (_, clipFrames, handle, gap) => {
    const rt = (value: number) => ({ rate: 25, value });
    const clip = { OTIO_SCHEMA: "Clip.1", source_range: { start_time: rt(5), duration: rt(clipFrames) },
      media_reference: { OTIO_SCHEMA: "ExternalReference.1", target_url: "file:///take.mov" } };
    const children: object[] = [clip];
    if (handle) children.push({ OTIO_SCHEMA: "Transition.1", in_offset: rt(4), out_offset: rt(handle) });
    if (gap) children.push({ OTIO_SCHEMA: "Gap.1", source_range: { start_time: rt(0), duration: rt(gap) } });
    const ir = parseOtio({ OTIO_SCHEMA: "Timeline.1", tracks: { children: [{ OTIO_SCHEMA: "Track.1", children }] } });
    const serialized = serializeOtio(ir);
    const actual = reference("read", serialized);
    expect(actual.duration * 25).toBe(50);
    expect(actual.clips[0].duration * 25).toBeCloseTo(clipFrames, 8);
    expect(actual.transitions).toEqual(handle ? [[4, handle]] : []);
    for (const to of ["otio", "fcpxml", "xmeml", "capcut", "manifest"] as const) {
      const output = convertTimeline(ir, { to }).output;
      const back = parseTimelineString(output.content, { format: to });
      expect(toSeconds(computeTimelineDuration(back)) * 25, to).toBeCloseTo(50, 8);
      expect(toSeconds(back.tracks[0]!.clips[0]!.timelineOut) * 25, to).toBeCloseTo(clipFrames, 8);
    }
  });

  it("reads the full CapCut sample with two review markers and one user marker", () => {
    const { ir } = readTimelineFile("examples/sample-capcut-draft");
    const { output, report } = convertTimeline(ir, { to: "otio" });
    const actual = reference("read", output.content);
    if (process.env.CUTBRIDGE_REQUIRE_OTIO === "1") expect(actual.version).toBe("0.18.1");
    expect(actual.duration).toBe(24);
    expect(actual.clips).toHaveLength(14);
    expect(actual.markers).toEqual(expect.arrayContaining([
      ["Hook Beat Drop", 150, 0, "Align B-roll punch-in with vocal emphasis"],
      ...report.generatedMarkers.map((m) => [m.name, toSeconds(m.time) * 30, 0, m.note]),
    ]));
    expect(actual.markers).toHaveLength(3);
    expect(actual.clips[1].effects).toEqual([["LinearTimeWarp", 1.5]]);
    expect(actual.clips[3].effects).toEqual([["LinearTimeWarp", 0.5]]);
  });

  it("keeps the 5-second occupancy and 10-second sample span of a 2× FCPXML edit", () => {
    const ir = parseTimelineString(`<fcpxml version="1.10"><resources>
      <format id="r1" frameDuration="1/24s" width="1920" height="1080"/>
      <asset id="r2" name="Take" start="0s" duration="15s" hasVideo="1" format="r1">
        <media-rep kind="original-media" src="file:///take.mov"/></asset></resources>
      <library><event><project><sequence format="r1" duration="5s"><spine>
        <asset-clip name="Take" ref="r2" start="0s" duration="5s">
          <timeMap><timept time="0s" value="0s"/><timept time="5s" value="10s"/></timeMap>
        </asset-clip></spine></sequence></project></event></library></fcpxml>`);
    const raw = convertTimeline(ir, { to: "otio" }).output.content;
    const actual = reference("read", raw);
    expect(actual.duration).toBe(5);
    expect(actual.clips[0]).toMatchObject({ url: "file:///take.mov", duration: 5, effects: [["LinearTimeWarp", 2]] });
    const back = parseOtio(raw).tracks[0]!.clips[0]!;
    expect([toSeconds(back.sourceOut), toSeconds(back.timelineOut), back.speed]).toEqual([10, 5, 2]);
  });

  it("reads official Clip.2, alternate references, nested stack, FreezeFrame and asymmetric handles", () => {
    const ir = parseOtio(reference("fixture"));
    expect(ir.startTimecode).toBe("01:00:00:00");
    expect(ir.assets).toHaveLength(4);
    expect(toSeconds(computeTimelineDuration(ir))).toBe(11);
    const [fast, held, tail] = ir.tracks[0]!.clips;
    expect(fast!.sourcePath).toBe("/fast.mov");
    expect(toSeconds(fast!.sourceOut)).toBe(12);
    expect(fast!.speed).toBe(2);
    expect(held!.speed).toBe(0);
    expect(toSeconds(held!.timelineIn)).toBe(5);
    expect(toSeconds(ir.tracks[1]!.clips[0]!.timelineIn)).toBe(7);
    expect(toSeconds(tail!.timelineIn)).toBe(10);
    const { output, report } = convertTimeline(ir, { to: "otio" });
    expect(report.items.some((i) => i.feature.includes("Stack") && i.level === "yellow")).toBe(true);
    const actual = reference("read", output.content);
    expect(actual).toMatchObject({ duration: 11, rate: 24, start: 86400, transitions: [[6, 12]],
      markers: [["Review", 96, 12, "first edit"]], track_markers: [["Track", 4, 1, ""]] });
    expect(actual.clips).toHaveLength(4);
    expect(actual.clips[0]).toMatchObject({
      duration: 5, start: 48, active: "full", url: "file:///fast.mov",
      refs: { full: "file:///fast.mov", proxy: "file:///proxy.mov" },
      effects: [["LinearTimeWarp", 2]], markers: [["Take", 72, 5, ""]],
    });
    expect(actual.clips[1]).toMatchObject({ duration: 2, start: 99, effects: [["FreezeFrame", 0]] });
    expect(actual.clips.map((c: { url: string }) => c.url).sort())
      .toEqual(["file:///fast.mov", "file:///held.mov", "file:///nested.mov", "file:///tail.mov"]);
    const other = convertTimeline(ir, { to: "capcut" }).report;
    for (const category of ["tracks", "media", "speed", "transitions", "markers"]) {
      expect(other.items.some((i) => i.category === category && i.level !== "green")).toBe(true);
    }
  });
});

it("reads Clip.1 generator captions, root markers and a source-derived NTSC rate without global start", () => {
  const range = { start_time: { value: 0, rate: 29.97 }, duration: { value: 30, rate: 29.97 } };
  const ir = parseOtio({
    OTIO_SCHEMA: "Timeline.1", markers: [{ OTIO_SCHEMA: "Marker.1", name: "Beat", range }],
    tracks: { children: [{ name: "Subtitles", OTIO_SCHEMA: "Track.1", enabled: false, children: [
      { OTIO_SCHEMA: "Clip.1", source_range: range,
        media_reference: { OTIO_SCHEMA: "GeneratorReference.1", parameters: { text: "字幕" } } },
      { OTIO_SCHEMA: "Gap.1", source_range: range },
    ] }] },
  });
  expect(ir.fps).toMatchObject({ num: 30000, den: 1001 });
  expect(ir.markers[0]!.name).toBe("Beat");
  expect(getSubtitleClips(ir)[0]!.text).toBe("字幕");
  const out = parseOtio(serializeOtio(ir));
  expect(out.tracks[0]!.muted).toBe(true);
  expect(toSeconds(computeTimelineDuration(out))).toBeCloseTo(2.002, 6);
});
