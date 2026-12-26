import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  importMarkersCsv,
  parseMarkersCsv,
  serializeMarkersCsv,
} from "../src/adapters/markers-csv.js";
import {
  detectSubtitleFormat,
  injectSubtitles,
  parseAssClips,
  serializeAss,
  serializeSrt,
  serializeVtt,
} from "../src/adapters/subtitles.js";
import { convertTimeline, detectFormat, parseTimelineString, readTimelineFile } from "../src/core/formats.js";
import { getSubtitleClips } from "../src/core/ir.js";
import { formatAssTime, parseAssTime, toSeconds } from "../src/core/rational.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

const SAMPLE_ASS = `[Script Info]
Title: Bilingual Promo
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,54,&H0000FFFF,&H000000FF,&H0009090B,&H8009090B,-1,0,0,0,100,100,0,0,1,2,1,2,40,40,50,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.25,0:00:04.50,Default,Host,0,0,0,,Hello, world!\\NSecond line of caption.
Dialogue: 0,0:00:05.00,0:00:08.75,Default,Guest,0,0,0,,{\\b1\\c&H003399FF&}Styled inline cue with comma, preserved.
`;

describe("Subtitle Suite (SRT / VTT / ASS + Injection) & DaVinci Resolve Marker CSV", () => {
  it("handles exact centisecond ASS timestamps cleanly", () => {
    const t = parseAssTime("1:02:03.45");
    expect(toSeconds(t)).toBeCloseTo(3723.45, 3);
    expect(formatAssTime(t)).toBe("1:02:03.45");
  });

  it("parses and serializes ASS subtitles with basic styles, speakers, colors & multiline breaks", () => {
    expect(detectSubtitleFormat(SAMPLE_ASS)).toBe("ass");
    expect(detectFormat(SAMPLE_ASS)).toBe("ass");

    const clips = parseAssClips(SAMPLE_ASS);
    expect(clips.length).toBe(2);
    expect(clips[0]!.text).toBe("Hello, world!\nSecond line of caption.");
    expect(clips[0]!.textStyle?.speaker).toBe("Host");
    expect(clips[0]!.textStyle?.color).toBe("#FFFF00"); // &H0000FFFF (BB=00, GG=FF, RR=FF) -> #FFFF00
    expect(clips[0]!.textStyle?.bold).toBe(true);
    expect(clips[0]!.textStyle?.fontSize).toBe(54);

    // Inline override color &H003399FF -> RR=FF, GG=99, BB=33 -> #FF9933
    expect(clips[1]!.text).toBe("Styled inline cue with comma, preserved.");
    expect(clips[1]!.textStyle?.color).toBe("#FF9933");
    expect(clips[1]!.textStyle?.speaker).toBe("Guest");

    const ir = parseTimelineString(SAMPLE_ASS);
    const outAss = serializeAss(ir);
    expect(outAss).toContain("[V4+ Styles]");
    expect(outAss).toContain("Dialogue: 0,0:00:01.25,0:00:04.50,Default,Host");
    expect(outAss).toContain("Hello, world!\\NSecond line of caption.");

    const reparsed = parseAssClips(outAss);
    expect(reparsed.length).toBe(2);
    expect(reparsed[0]!.text).toBe(clips[0]!.text);
  });

  it("injects ASS, SRT, and VTT subtitles cleanly into CapCut, FCPXML, and Premiere xmeml timelines", () => {
    const { ir: baseCapCut } = readTimelineFile(SAMPLE_CAPCUT_DIR);

    // Replace with ASS -> serialize to FCPXML -> re-parse
    const withAss = injectSubtitles(baseCapCut, SAMPLE_ASS, "ass", "replace");
    expect(getSubtitleClips(withAss).length).toBe(2);
    const fcp = convertTimeline(withAss, { to: "fcpxml" });
    expect(fcp.output.content).toContain("Hello, world!");
    const reparsedFcp = parseTimelineString(fcp.output.content);
    expect(getSubtitleClips(reparsedFcp).length).toBe(2);

    // Append VTT -> serialize to Premiere xmeml & CapCut
    const vtt = "WEBVTT\n\n1\n00:00:10.000 --> 00:00:13.000\n<v Narrator>Appended caption cue.</v>\n";
    const appended = injectSubtitles(withAss, vtt, "vtt", "append");
    expect(getSubtitleClips(appended).length).toBe(3);

    const xm = convertTimeline(appended, { to: "xmeml" });
    expect(xm.output.content).toContain("Appended caption cue.");
    const cap = convertTimeline(appended, { to: "capcut" });
    expect(cap.output.content).toContain("Appended caption cue.");
  });

  it("extracts SRT, VTT, and ASS from bundled CapCut draft consistently", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    expect(serializeSrt(ir)).toContain("00:00:00,300 --> 00:00:04,500");
    expect(serializeVtt(ir)).toContain("00:00:00.300 --> 00:00:04.500");
    expect(serializeAss(ir)).toContain("Dialogue: 0,0:00:00.30,0:00:04.50");
  });

  it("exports and imports DaVinci Resolve Marker CSV with quoted commas, colors & merge deduplication", () => {
    const { ir } = readTimelineFile(SAMPLE_FCPXML);
    const csv = serializeMarkersCsv(ir);
    expect(csv).toContain("#,Record In,Record Out,Color,Name,Notes");
    expect(csv).toContain("Client Approved Cut v2");

    const parsed = parseMarkersCsv(csv, ir.fps);
    expect(parsed.length).toBe(ir.markers.length);
    expect(parsed.some((m) => m.name === "Client Approved Cut v2" && m.color === "green")).toBe(true);

    // Import new marker with quoted comma & escaped quotes
    const extraCsv = `#,Record In,Record Out,Color,Name,Notes
1,00:00:02:00,00:00:03:00,Red,"VFX Fix, Shot 1","Clean wire & ""sky"" replacement"
2,00:00:11:00,00:00:11:01,Green,Client Approved Cut v2,Duplicate should not re-add
`;
    const merged = importMarkersCsv(ir, extraCsv, "merge");
    expect(merged.markers.length).toBe(ir.markers.length + 1);
    const vfx = merged.markers.find((m) => m.name === "VFX Fix, Shot 1");
    expect(vfx?.color).toBe("red");
    expect(vfx?.note).toBe('Clean wire & "sky" replacement');
    expect(toSeconds(vfx!.duration!)).toBeCloseTo(1, 2);

    const replaced = importMarkersCsv(ir, extraCsv, "replace");
    expect(replaced.markers.length).toBe(2);
  });

  it("parses simplified Timecode/Duration Marker CSV headers and rejects invalid CSV without timecode column", () => {
    const fps = { num: 30, den: 1, dropFrame: false };
    const simpleCsv = `Timecode,Duration,Color,Name,Notes
00:00:03:00,15,Cyan,Intro Beat,Punch in camera
00:00:09:15,00:00:01:00,Yellow,Color Check,Match skin tones
`;
    const markers = parseMarkersCsv(simpleCsv, fps);
    expect(markers.length).toBe(2);
    expect(markers[0]!.color).toBe("cyan");
    expect(toSeconds(markers[0]!.duration!)).toBeCloseTo(0.5, 2);
    expect(toSeconds(markers[1]!.duration!)).toBeCloseTo(1.0, 2);

    expect(() => parseMarkersCsv("Foo,Bar\n1,2\n", fps)).toThrow(/Invalid Resolve Marker CSV/);
  });
});
