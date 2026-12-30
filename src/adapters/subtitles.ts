/**
 * SRT, WebVTT, and Advanced SubStation Alpha (ASS) bidirectional subtitle adapter.
 *
 * - Parses `.srt`, `.vtt`, and `.ass` (with basic styles: Fontsize, PrimaryColour, Bold, Speaker)
 *   into a canonical `TimelineIR` subtitle track.
 * - Extracts subtitles from ANY `TimelineIR` (CapCut, FCPXML, Premiere, OTIO, manifest)
 *   into crisp `.srt`, `.vtt`, or `.ass`.
 * - Injects / replaces subtitle tracks onto any existing `TimelineIR` (`cutbridge inject-subs`).
 */
import {
  type TextStyle,
  type TimelineClip,
  type TimelineIR,
  type TimelineTrack,
  cloneTimelineIR,
  getSubtitleClips,
} from "../core/ir.js";
import {
  type FrameRate,
  compareRational,
  formatAssTime,
  formatSubtitleTime,
  parseAssTime,
  parseSubtitleTime,
  subRational,
  zeroTime,
} from "../core/rational.js";

export type SubtitleFormat = "srt" | "vtt" | "ass";

export interface SubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
}

/** Convert ASS `&HAABBGGRR` or `&HBBGGRR` color into `#RRGGBB`. */
function assColorToHex(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^&H/i, "").replace(/&$/, "");
  if (clean.length === 8) {
    const bb = clean.slice(2, 4);
    const gg = clean.slice(4, 6);
    const rr = clean.slice(6, 8);
    return `#${rr}${gg}${bb}`.toUpperCase();
  }
  if (clean.length === 6) {
    const bb = clean.slice(0, 2);
    const gg = clean.slice(2, 4);
    const rr = clean.slice(4, 6);
    return `#${rr}${gg}${bb}`.toUpperCase();
  }
  return undefined;
}

/** Convert `#RRGGBB` hex color into ASS `&H00BBGGRR`. */
function hexToAssColor(hex?: string): string {
  if (!hex) return "&H00FFFFFF";
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return "&H00FFFFFF";
  const rr = clean.slice(0, 2).toUpperCase();
  const gg = clean.slice(2, 4).toUpperCase();
  const bb = clean.slice(4, 6).toUpperCase();
  return `&H00${bb}${gg}${rr}`;
}

/** Detect subtitle format (`srt` | `vtt` | `ass`) from content and optional file path. */
export function detectSubtitleFormat(content: string, filePath?: string): SubtitleFormat {
  const lower = (filePath ?? "").toLowerCase();
  if (lower.endsWith(".ass") || lower.endsWith(".ssa")) return "ass";
  if (lower.endsWith(".vtt")) return "vtt";
  if (lower.endsWith(".srt")) return "srt";
  const head = content.replace(/^\uFEFF/, "").trimStart().slice(0, 512);
  if (/^\[Script Info\]/im.test(head) || /^Dialogue:/im.test(head)) return "ass";
  if (/^WEBVTT\b/i.test(head)) return "vtt";
  return "srt";
}

/** Parse SRT text into subtitle clips. */
export function parseSrtClips(content: string): TimelineClip[] {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const clips: TimelineClip[] = [];
  let idx = 0;

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;

    let timeLineIdx = 0;
    if (/^\d+$/.test(lines[0]!.trim())) {
      timeLineIdx = 1;
    }
    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes("-->")) continue;

    const match = timeLine.match(
      /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/
    );
    if (!match) continue;

    const start = parseSubtitleTime(match[1]!);
    const end = parseSubtitleTime(match[2]!);
    if (compareRational(end, start) <= 0) continue;

    const textLines = lines.slice(timeLineIdx + 1);
    const text = textLines.join("\n").trim();
    if (!text) continue;

    idx++;
    const duration = subRational(end, start);
    clips.push({
      id: `sub-${String(idx).padStart(3, "0")}`,
      name: text.split("\n")[0]!.slice(0, 40),
      sourceIn: zeroTime(1000),
      sourceOut: duration,
      timelineIn: start,
      timelineOut: end,
      speed: 1,
      volumeDb: 0,
      opacity: 1,
      enabled: true,
      text,
    });
  }

  return clips;
}

/** Parse WebVTT text into subtitle clips (strips WEBVTT header, NOTE blocks, and `<v Speaker>` tags). */
export function parseVttClips(content: string): TimelineClip[] {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const clips: TimelineClip[] = [];
  let idx = 0;

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;
    if (/^WEBVTT\b/i.test(trimmed) || /^NOTE\b/i.test(trimmed) || /^STYLE\b/i.test(trimmed)) {
      continue;
    }

    const lines = trimmed.split("\n");
    const timeLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx]!;
    const match = timeLine.match(
      /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})/
    );
    if (!match) continue;

    const start = parseSubtitleTime(match[1]!);
    const end = parseSubtitleTime(match[2]!);
    if (compareRational(end, start) <= 0) continue;

    const rawText = lines.slice(timeLineIdx + 1).join("\n").trim();
    if (!rawText) continue;

    let speaker: string | undefined;
    const voiceMatch = rawText.match(/^<v\s+([^>]+)>([\s\S]*?)(?:<\/v>)?$/i);
    let cleanText = rawText;
    if (voiceMatch) {
      speaker = voiceMatch[1]!.trim();
      cleanText = voiceMatch[2]!.trim();
    }
    cleanText = cleanText.replace(/<\/?(?:c|b|i|u|ruby|rt|lang)[^>]*>/gi, "").trim();
    if (!cleanText) continue;

    idx++;
    const duration = subRational(end, start);
    clips.push({
      id: `sub-${String(idx).padStart(3, "0")}`,
      name: cleanText.split("\n")[0]!.slice(0, 40),
      sourceIn: zeroTime(1000),
      sourceOut: duration,
      timelineIn: start,
      timelineOut: end,
      speed: 1,
      volumeDb: 0,
      opacity: 1,
      enabled: true,
      text: cleanText,
      ...(speaker ? { textStyle: { speaker } } : {}),
    });
  }

  return clips;
}

/** Parse Advanced SubStation Alpha (`.ass`) text into subtitle clips with basic style preservation. */
export function parseAssClips(content: string): TimelineClip[] {
  const lines = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  let section = "";
  let styleFields: string[] = [];
  let eventFields: string[] = [];
  const stylesByName = new Map<string, TextStyle>();
  const clips: TimelineClip[] = [];
  let idx = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(";")) continue;

    const secMatch = line.match(/^\[(.+)\]$/);
    if (secMatch) {
      section = secMatch[1]!.trim().toLowerCase();
      continue;
    }

    if (section === "v4+ styles" || section === "v4 styles") {
      if (/^Format:/i.test(line)) {
        styleFields = line
          .replace(/^Format:\s*/i, "")
          .split(",")
          .map((s) => s.trim().toLowerCase());
      } else if (/^Style:/i.test(line)) {
        const vals = line.replace(/^Style:\s*/i, "").split(",").map((s) => s.trim());
        const get = (field: string): string | undefined => {
          const i = styleFields.indexOf(field);
          return i >= 0 ? vals[i] : undefined;
        };
        const styleName = get("name") || "Default";
        const rawFontSize = Number(get("fontsize"));
        const color = assColorToHex(get("primarycolour"));
        const rawBold = get("bold");
        const bold = rawBold === "-1" || rawBold === "1" || rawBold?.toLowerCase() === "true";
        stylesByName.set(styleName, {
          ...(Number.isFinite(rawFontSize) && rawFontSize > 0 ? { fontSize: rawFontSize } : {}),
          ...(color ? { color } : {}),
          ...(rawBold !== undefined ? { bold } : {}),
        });
      }
      continue;
    }

    if (section === "events") {
      if (/^Format:/i.test(line)) {
        eventFields = line
          .replace(/^Format:\s*/i, "")
          .split(",")
          .map((s) => s.trim().toLowerCase());
      } else if (/^Dialogue:/i.test(line)) {
        const payload = line.replace(/^Dialogue:\s*/i, "");
        const fields =
          eventFields.length > 0
            ? eventFields
            : ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];

        // Split into at most fields.length parts so commas inside Text are preserved intact
        const parts: string[] = [];
        let cursor = 0;
        for (let f = 0; f < fields.length - 1; f++) {
          const comma = payload.indexOf(",", cursor);
          if (comma === -1) break;
          parts.push(payload.slice(cursor, comma).trim());
          cursor = comma + 1;
        }
        parts.push(payload.slice(cursor));

        const get = (field: string): string => {
          const i = fields.indexOf(field);
          return i >= 0 && i < parts.length ? parts[i]! : "";
        };

        const rawStart = get("start");
        const rawEnd = get("end");
        const styleName = get("style") || "Default";
        const speaker = get("name").trim();
        const rawText = get("text");
        if (!rawStart || !rawEnd || !rawText) continue;

        let start;
        let end;
        try {
          start = parseAssTime(rawStart);
          end = parseAssTime(rawEnd);
        } catch {
          continue;
        }
        if (compareRational(end, start) <= 0) continue;

        // Capture basic inline override styles ({\b1}, {\c&HBBGGRR&}, {\fs48}) before stripping tags
        const inlineStyle: TextStyle = { ...(stylesByName.get(styleName) ?? {}) };
        const boldOverride = rawText.match(/\{[^}]*\\b([01])[^}]*\}/);
        if (boldOverride) inlineStyle.bold = boldOverride[1] === "1";
        const colorOverride = rawText.match(/\{[^}]*\\(?:1?c)(&H[0-9a-fA-F]{6,8}&?)[^}]*\}/);
        if (colorOverride) {
          const hex = assColorToHex(colorOverride[1]);
          if (hex) inlineStyle.color = hex;
        }
        const fsOverride = rawText.match(/\{[^}]*\\fs(\d+(?:\.\d+)?)[^}]*\}/);
        if (fsOverride) {
          const fsVal = Number(fsOverride[1]);
          if (Number.isFinite(fsVal) && fsVal > 0) inlineStyle.fontSize = fsVal;
        }
        if (speaker) inlineStyle.speaker = speaker;

        const cleanText = rawText
          .replace(/\{[^}]*\}/g, "")
          .replace(/\\N/g, "\n")
          .replace(/\\n/g, "\n")
          .replace(/\\h/g, " ")
          .trim();
        if (!cleanText) continue;

        idx++;
        const duration = subRational(end, start);
        clips.push({
          id: `sub-${String(idx).padStart(3, "0")}`,
          name: cleanText.split("\n")[0]!.slice(0, 40),
          sourceIn: zeroTime(100),
          sourceOut: duration,
          timelineIn: start,
          timelineOut: end,
          speed: 1,
          volumeDb: 0,
          opacity: 1,
          enabled: true,
          text: cleanText,
          ...(Object.keys(inlineStyle).length > 0 ? { textStyle: inlineStyle } : {}),
        });
      }
    }
  }

  return clips;
}

export function parseSubtitles(
  content: string,
  format: SubtitleFormat,
  opts?: { name?: string; fps?: FrameRate }
): TimelineIR {
  const clips =
    format === "ass"
      ? parseAssClips(content)
      : format === "vtt"
        ? parseVttClips(content)
        : parseSrtClips(content);
  const fps = opts?.fps ?? { num: 30, den: 1, dropFrame: false };
  return {
    schemaVersion: "1.0",
    id: `subtitles-${format}`,
    name: opts?.name ?? `Subtitles (${format.toUpperCase()})`,
    sourceFormat: format,
    fps,
    width: 1920,
    height: 1080,
    assets: [],
    tracks: [
      {
        id: "t1",
        name: "Subtitles",
        kind: "subtitle",
        index: 0,
        clips,
      },
    ],
    markers: [],
  };
}

/** Serialize subtitle clips from any TimelineIR into `.srt` format. */
export function serializeSrt(ir: TimelineIR): string {
  const subs = getSubtitleClips(ir);
  if (subs.length === 0) return "";
  return (
    subs
      .map((clip, i) => {
        const start = formatSubtitleTime(clip.timelineIn, ",");
        const end = formatSubtitleTime(clip.timelineOut, ",");
        return `${i + 1}\n${start} --> ${end}\n${(clip.text ?? "").trim()}`;
      })
      .join("\n\n") + "\n"
  );
}

/** Serialize subtitle clips from any TimelineIR into `.vtt` format. */
export function serializeVtt(ir: TimelineIR): string {
  const subs = getSubtitleClips(ir);
  const lines: string[] = ["WEBVTT", ""];
  for (let i = 0; i < subs.length; i++) {
    const clip = subs[i]!;
    const start = formatSubtitleTime(clip.timelineIn, ".");
    const end = formatSubtitleTime(clip.timelineOut, ".");
    const speaker = clip.textStyle?.speaker;
    const text = (clip.text ?? "").trim();
    const rendered = speaker ? `<v ${speaker}>${text}</v>` : text;
    lines.push(`${i + 1}`);
    lines.push(`${start} --> ${end}`);
    lines.push(rendered);
    lines.push("");
  }
  return lines.join("\n");
}

/** Serialize subtitle clips from any TimelineIR into Advanced SubStation Alpha (`.ass`) with styles. */
export function serializeAss(ir: TimelineIR): string {
  const subs = getSubtitleClips(ir);
  const firstStyle = subs.find((c) => c.textStyle)?.textStyle;
  const defaultFontSize = firstStyle?.fontSize
    ? Math.round(firstStyle.fontSize < 16 ? firstStyle.fontSize * 6 : firstStyle.fontSize)
    : 52;
  const defaultColor = hexToAssColor(firstStyle?.color);
  const defaultBold = firstStyle?.bold === false ? 0 : -1;

  const lines: string[] = [
    "[Script Info]",
    `; Exported by CutBridge v0.8.0`,
    `Title: ${ir.name}`,
    "ScriptType: v4.00+",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    `PlayResX: ${ir.width || 1920}`,
    `PlayResY: ${ir.height || 1080}`,
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Arial,${defaultFontSize},${defaultColor},&H000000FF,&H0009090B,&H8009090B,${defaultBold},0,0,0,100,100,0,0,1,2.5,1,2,48,48,54,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  for (const clip of subs) {
    const start = formatAssTime(clip.timelineIn);
    const end = formatAssTime(clip.timelineOut);
    const speaker = (clip.textStyle?.speaker ?? "").replace(/,/g, " ");
    const overrides: string[] = [];
    if (clip.textStyle?.color && hexToAssColor(clip.textStyle.color) !== defaultColor) {
      overrides.push(`\\c${hexToAssColor(clip.textStyle.color)}&`);
    }
    if (clip.textStyle?.bold !== undefined && (clip.textStyle.bold ? -1 : 0) !== defaultBold) {
      overrides.push(`\\b${clip.textStyle.bold ? 1 : 0}`);
    }
    const prefix = overrides.length > 0 ? `{${overrides.join("")}}` : "";
    const text = (clip.text ?? "").trim().replace(/\r?\n/g, "\\N");
    lines.push(`Dialogue: 0,${start},${end},Default,${speaker},0,0,0,,${prefix}${text}`);
  }

  return `${lines.join("\n")}\n`;
}

/** Inject or replace the subtitle track inside an existing TimelineIR (supports SRT, VTT, and ASS). */
export function injectSubtitles(
  ir: TimelineIR,
  subtitleContent: string,
  format?: SubtitleFormat,
  mode: "replace" | "append" = "replace"
): TimelineIR {
  const out = cloneTimelineIR(ir);
  const resolvedFmt = format ?? detectSubtitleFormat(subtitleContent);
  const clips =
    resolvedFmt === "ass"
      ? parseAssClips(subtitleContent)
      : resolvedFmt === "vtt"
        ? parseVttClips(subtitleContent)
        : parseSrtClips(subtitleContent);
  if (mode === "replace") {
    out.tracks = out.tracks.filter((t) => t.kind !== "subtitle");
  }
  const existingSubCount = out.tracks.filter((t) => t.kind === "subtitle").length;
  const newTrack: TimelineTrack = {
    id: `t${existingSubCount + 1}`,
    name: existingSubCount === 0 ? "Subtitles" : `Subtitles ${existingSubCount + 1}`,
    kind: "subtitle",
    index: existingSubCount,
    clips,
  };
  out.tracks.push(newTrack);
  return out;
}
