/**
 * SRT and WebVTT bidirectional subtitle adapter.
 *
 * - Parses `.srt` and `.vtt` files into a canonical `TimelineIR` subtitle track.
 * - Extracts subtitles from ANY `TimelineIR` (CapCut, FCPXML, Premiere, OTIO, manifest)
 *   into crisp `.srt` or `.vtt`.
 * - Injects / replaces subtitle tracks onto an existing `TimelineIR`.
 */
import {
  type TimelineClip,
  type TimelineIR,
  type TimelineTrack,
  cloneTimelineIR,
  getSubtitleClips,
} from "../core/ir.js";
import {
  type FrameRate,
  compareRational,
  formatSubtitleTime,
  parseSubtitleTime,
  subRational,
  zeroTime,
} from "../core/rational.js";

export interface SubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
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

export function parseSubtitles(
  content: string,
  format: "srt" | "vtt",
  opts?: { name?: string; fps?: FrameRate }
): TimelineIR {
  const clips = format === "vtt" ? parseVttClips(content) : parseSrtClips(content);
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

/** Inject or replace the subtitle track inside an existing TimelineIR. */
export function injectSubtitles(
  ir: TimelineIR,
  subtitleContent: string,
  format: "srt" | "vtt",
  mode: "replace" | "append" = "replace"
): TimelineIR {
  const out = cloneTimelineIR(ir);
  const clips = format === "vtt" ? parseVttClips(subtitleContent) : parseSrtClips(subtitleContent);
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
