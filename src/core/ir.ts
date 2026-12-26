/**
 * Canonical Lossless Timeline Intermediate Representation (TimelineIR v1.0).
 *
 * Every NLE format adapter (CapCut/Jianying, FCPXML v1.10, Premiere xmeml v4,
 * OpenTimelineIO, CMX 3600 EDL, shot-manifest.json v1.0, SRT/VTT) compiles to
 * and from this single lossless graph with exact RationalTime arithmetic.
 */
import {
  type FrameRate,
  type RationalTime,
  compareRational,
  maxRational,
  subRational,
  zeroTime,
  gcdBig,
} from "./rational.js";

export type TimelineFormat =
  | "capcut"
  | "fcpxml"
  | "xmeml"
  | "otio"
  | "edl"
  | "manifest"
  | "srt"
  | "vtt";

export const ALL_FORMATS: TimelineFormat[] = [
  "capcut",
  "fcpxml",
  "xmeml",
  "otio",
  "edl",
  "manifest",
  "srt",
  "vtt",
];

export type TrackKind = "video" | "audio" | "voiceover" | "bgm" | "subtitle" | "overlay";

export type MarkerColor =
  | "blue"
  | "cyan"
  | "green"
  | "yellow"
  | "orange"
  | "red"
  | "pink"
  | "purple";

export interface MediaAsset {
  id: string;
  name: string;
  path: string;
  mediaType: "video" | "audio" | "image";
  duration: RationalTime;
  width?: number;
  height?: number;
  hasVideo?: boolean;
  hasAudio?: boolean;
  missing?: boolean;
}

export interface ClipTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  flipH?: boolean;
  flipV?: boolean;
}

export interface ClipTransition {
  type: string;
  duration: RationalTime;
}

export interface SpeedPoint {
  timelineOffset: RationalTime;
  sourceOffset: RationalTime;
}

export interface TextStyle {
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  positionY?: number;
  bold?: boolean;
  speaker?: string;
  language?: string;
}

export interface ProprietaryEffect {
  id: string;
  name: string;
  category:
    | "filter"
    | "sticker"
    | "effect"
    | "animation"
    | "transition"
    | "keyframe"
    | "audio_effect"
    | "color"
    | "text_template";
  sourceFormat: TimelineFormat;
  params?: Record<string, unknown>;
}

export interface TimelineMarker {
  id: string;
  name: string;
  note: string;
  time: RationalTime;
  duration?: RationalTime;
  color: MarkerColor;
  origin?: "user" | "cutbridge-downgrade" | "relink";
}

export interface TimelineClip {
  id: string;
  name: string;
  assetId?: string;
  sourcePath?: string;
  sourceIn: RationalTime;
  sourceOut: RationalTime;
  timelineIn: RationalTime;
  timelineOut: RationalTime;
  /** Playback speed multiplier (1.0 = normal, 2.0 = 2x fast, 0.5 = slow-mo). */
  speed: number;
  speedPoints?: SpeedPoint[];
  /** Audio volume offset in decibels (0 dB = unity gain). */
  volumeDb: number;
  /** Visual opacity in [0, 1]. */
  opacity: number;
  enabled: boolean;
  transform?: ClipTransform;
  transitionIn?: ClipTransition;
  transitionOut?: ClipTransition;
  /** Caption/title text content for subtitle/title clips. */
  text?: string;
  textStyle?: TextStyle;
  /** Proprietary NLE effects captured for Fidelity Doctor audit & downgrade markers. */
  effects?: ProprietaryEffect[];
  markers?: TimelineMarker[];
  metadata?: Record<string, unknown>;
}

export interface TimelineTrack {
  id: string;
  name: string;
  kind: TrackKind;
  /** 0 = main spine track within its domain, 1+ = higher overlay/secondary lanes. */
  index: number;
  muted?: boolean;
  locked?: boolean;
  volumeDb?: number;
  clips: TimelineClip[];
  metadata?: Record<string, unknown>;
}

export interface TimelineIR {
  schemaVersion: "1.0";
  id: string;
  name: string;
  sourceFormat: TimelineFormat;
  fps: FrameRate;
  width: number;
  height: number;
  startTimecode?: string;
  audioSampleRate?: number;
  assets: MediaAsset[];
  tracks: TimelineTrack[];
  markers: TimelineMarker[];
  metadata?: Record<string, unknown>;
}

/** Calculate total timeline duration as exact RationalTime. */
export function computeTimelineDuration(ir: TimelineIR): RationalTime {
  let maxEnd = zeroTime(ir.fps.num);
  for (const track of ir.tracks) {
    for (const clip of track.clips) {
      if (compareRational(clip.timelineOut, maxEnd) > 0) {
        maxEnd = clip.timelineOut;
      }
    }
  }
  return maxEnd;
}

/** Compute timeline duration of a single clip (`timelineOut - timelineIn`). */
export function clipTimelineDuration(clip: TimelineClip): RationalTime {
  return subRational(clip.timelineOut, clip.timelineIn);
}

/** Compute source duration of a single clip (`sourceOut - sourceIn`). */
export function clipSourceDuration(clip: TimelineClip): RationalTime {
  return subRational(clip.sourceOut, clip.sourceIn);
}

/** Compute reduced aspect ratio string such as `"16:9"`, `"9:16"`, `"1:1"`. */
export function computeAspectRatio(width: number, height: number): string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return "16:9";
  }
  const w = Math.round(width);
  const h = Math.round(height);
  const g = Number(gcdBig(BigInt(w), BigInt(h)));
  return `${w / g}:${h / g}`;
}

/** Parse `"16:9"` / `"9:16"` / `"1:1"` into default canvas dimensions. */
export function dimensionsFromAspectRatio(aspectRatio: string): { width: number; height: number } {
  const clean = aspectRatio.trim();
  if (clean === "9:16") return { width: 1080, height: 1920 };
  if (clean === "16:9") return { width: 1920, height: 1080 };
  if (clean === "1:1") return { width: 1080, height: 1080 };
  if (clean === "4:5") return { width: 1080, height: 1350 };
  if (clean === "4:3") return { width: 1440, height: 1080 };
  const m = clean.match(/^(\d+)\s*:\s*(\d+)$/);
  if (m) {
    const rw = Number(m[1]);
    const rh = Number(m[2]);
    if (rw > 0 && rh > 0) {
      return rw >= rh
        ? { width: 1920, height: Math.round((1920 * rh) / rw) }
        : { width: 1080, height: Math.round((1080 * rh) / rw) };
    }
  }
  return { width: 1920, height: 1080 };
}

/** Deep-clone a TimelineIR safely for pure transformations. */
export function cloneTimelineIR(ir: TimelineIR): TimelineIR {
  return structuredClone(ir);
}

/** Sort clips chronologically inside every track and sort timeline markers. */
export function normalizeTimelineIR(ir: TimelineIR): TimelineIR {
  const out = cloneTimelineIR(ir);
  for (const track of out.tracks) {
    track.clips.sort((a, b) => {
      const cmp = compareRational(a.timelineIn, b.timelineIn);
      if (cmp !== 0) return cmp;
      return compareRational(a.timelineOut, b.timelineOut);
    });
  }
  out.markers.sort((a, b) => compareRational(a.time, b.time));
  return out;
}

/** Determine whether a clip transform differs from identity. */
export function isNonIdentityTransform(t?: ClipTransform): boolean {
  if (!t) return false;
  return (
    Math.abs(t.x) > 0.0001 ||
    Math.abs(t.y) > 0.0001 ||
    Math.abs(t.scaleX - 1) > 0.0001 ||
    Math.abs(t.scaleY - 1) > 0.0001 ||
    Math.abs(t.rotation) > 0.0001 ||
    Boolean(t.flipH) ||
    Boolean(t.flipV)
  );
}

/** Resolve all unique clips across all tracks, paired with their track metadata. */
export function flattenTrackClips(
  ir: TimelineIR
): Array<{ track: TimelineTrack; clip: TimelineClip }> {
  const out: Array<{ track: TimelineTrack; clip: TimelineClip }> = [];
  for (const track of ir.tracks) {
    for (const clip of track.clips) {
      out.push({ track, clip });
    }
  }
  return out;
}

/** Extract all subtitle clips sorted chronologically across subtitle tracks. */
export function getSubtitleClips(ir: TimelineIR): TimelineClip[] {
  const subs: TimelineClip[] = [];
  for (const track of ir.tracks) {
    if (track.kind === "subtitle") {
      for (const clip of track.clips) {
        if (clip.text && clip.text.trim()) {
          subs.push(clip);
        }
      }
    }
  }
  subs.sort((a, b) => compareRational(a.timelineIn, b.timelineIn));
  return subs;
}

/** Helper to compute max end time across a clip list. */
export function maxClipEnd(clips: TimelineClip[], rate = 30): RationalTime {
  return clips.reduce((acc, c) => maxRational(acc, c.timelineOut), zeroTime(rate));
}
