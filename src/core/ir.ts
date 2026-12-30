/**
 * Canonical Timeline Intermediate Representation (TimelineIR v1.0).
 *
 * Every NLE format adapter (CapCut/Jianying, FCPXML v1.10, Premiere xmeml v4,
 * OpenTimelineIO, CMX 3600 EDL, shot-manifest.json v1.0, SRT/VTT) compiles to
 * and from this shared graph with exact RationalTime arithmetic.
 */
import {
  type FrameRate,
  type RationalTime,
  addRational,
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
  | "vtt"
  | "ass";

export const ALL_FORMATS: TimelineFormat[] = [
  "capcut",
  "fcpxml",
  "xmeml",
  "otio",
  "edl",
  "manifest",
  "srt",
  "vtt",
  "ass",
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
  /** Optional native source frame rate for mixed-fps lint checks. */
  fps?: FrameRate;
  colorSpace?: string;
  sampleRate?: number;
  variableFrameRate?: boolean;
  /** Deterministic Reel Name for DaVinci Resolve / Premiere / EDL conform. */
  reelName?: string;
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

/** Normalized crop insets in [0, 1] from each edge (0 = uncropped). */
export interface ClipCrop {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type KeyframeInterpolation = "linear" | "ease" | "hold" | "bezier";

export type KeyframeChannel =
  | "positionX"
  | "positionY"
  | "scaleX"
  | "scaleY"
  | "rotation"
  | "opacity"
  | "volumeDb";

export interface ClipKeyframe {
  /** Time offset relative to clip timeline start. */
  offset: RationalTime;
  value: number;
  interpolation?: KeyframeInterpolation;
}

export type ClipKeyframes = Partial<Record<KeyframeChannel, ClipKeyframe[]>>;

/** Audio fade-in / fade-out durations on a clip. */
export interface AudioFade {
  fadeIn?: RationalTime;
  fadeOut?: RationalTime;
}

export interface ClipTransition {
  type: string;
  /** OTIO offsets relative to the edit point. They need not be symmetric. */
  inOffset?: RationalTime;
  outOffset?: RationalTime;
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
  /** Native CapCut material table and optional standalone effect placement. */
  capcutBucket?: string;
  capcutPlacement?: { trackId: string; segmentId: string; startUs: number; durationUs: number };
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
  /** Deterministic Reel Name for DaVinci Resolve / Premiere / EDL conform. */
  reelName?: string;
  sourceIn: RationalTime;
  sourceOut: RationalTime;
  timelineIn: RationalTime;
  timelineOut: RationalTime;
  /** Playback multiplier (1 = normal, 2 = double, 0 = OTIO freeze frame). */
  speed: number;
  speedPoints?: SpeedPoint[];
  /** Audio volume offset in decibels (0 dB = unity gain). */
  volumeDb: number;
  /** Visual opacity in [0, 1]. */
  opacity: number;
  enabled: boolean;
  transform?: ClipTransform;
  crop?: ClipCrop;
  keyframes?: ClipKeyframes;
  audioFade?: AudioFade;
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
  /** Explicit empty tail (e.g. a final OTIO Gap). */
  trailingGap?: RationalTime;
  markers?: TimelineMarker[];
  metadata?: Record<string, unknown>;
}

/** Source features that could only be approximated or carried as opaque data. */
export interface ImportWarning {
  category: "cuts" | "effects" | "keyframes" | "markers" | "media" | "speed" | "tracks" | "transitions" | "audio" | "subtitles";
  feature: string;
  message: string;
  clipId?: string;
  /** Opaque payloads can still survive export back to their owning format. */
  preservedIn?: TimelineFormat;
  severity?: "yellow" | "red";
}

export interface TimelineIR {
  importWarnings?: ImportWarning[];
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

/** OTIO counts only the outside handle of an edge transition. An adjacent gap
 * occupies that side of the edit just like another clip. Never grow the media. */
function trackExtent(track: TimelineTrack, rate: number) {
  let first: TimelineClip | undefined, last: TimelineClip | undefined;
  for (const clip of track.clips) {
    if (!first || compareRational(clip.timelineIn, first.timelineIn) < 0) first = clip;
    if (!last || compareRational(clip.timelineOut, last.timelineOut) >= 0) last = clip;
  }
  const end = last?.timelineOut ?? zeroTime(rate);
  const head = first?.timelineIn.value === 0 && first.transitionIn?.inOffset;
  const occupied = head ? addRational(end, head) : end;
  const tail = track.trailingGap?.value ? track.trailingGap : last?.transitionOut?.outOffset;
  return { occupied, duration: tail ? addRational(occupied, tail) : occupied };
}

/** Calculate total timeline duration as exact RationalTime. */
export function computeTimelineDuration(ir: TimelineIR): RationalTime {
  let maxEnd = zeroTime(ir.fps.num);
  for (const track of ir.tracks) {
    maxEnd = maxRational(maxEnd, trackExtent(track, ir.fps.num).duration);
  }
  return maxEnd;
}

/** Some formats store trailing black only in the sequence duration. Restore it
 * once, without shortening edits or adding padding to shorter parallel tracks. */
export function preserveSequenceEnd(tracks: TimelineTrack[], end: RationalTime): void {
  if (end.value <= 0) return;
  if (!tracks.length) tracks.push({ id: "v1", kind: "video", index: 0, name: "V1 Main", clips: [] });
  let longest = tracks[0]!;
  let extent: ReturnType<typeof trackExtent> | undefined;
  for (const track of tracks) {
    const candidate = trackExtent(track, end.rate);
    // When the final gap is shorter than an outgoing handle, the transition
    // overlaps that gap. The sequence ends at the gap, not the inferred handle.
    if (!track.trailingGap?.value && compareRational(end, candidate.occupied) > 0 &&
        compareRational(end, candidate.duration) < 0) {
      track.trailingGap = subRational(end, candidate.occupied);
      candidate.duration = end;
    }
    if (!extent || compareRational(candidate.duration, extent.duration) > 0) {
      longest = track;
      extent = candidate;
    }
  }
  if (extent && compareRational(end, extent.duration) > 0) longest.trailingGap = subRational(end, extent.occupied);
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

/** Determine whether a clip crop has any non-zero inset. */
export function isNonIdentityCrop(c?: ClipCrop): boolean {
  if (!c) return false;
  return (
    Math.abs(c.left) > 0.0001 ||
    Math.abs(c.right) > 0.0001 ||
    Math.abs(c.top) > 0.0001 ||
    Math.abs(c.bottom) > 0.0001
  );
}

/** Determine whether a clip defines any animation keyframes. */
export function hasClipKeyframes(kf?: ClipKeyframes): boolean {
  if (!kf) return false;
  return Object.values(kf).some((arr) => Array.isArray(arr) && arr.length > 0);
}

/** Count total keyframes across all channels on a clip. */
export function countClipKeyframes(kf?: ClipKeyframes): number {
  if (!kf) return 0;
  let total = 0;
  for (const arr of Object.values(kf)) {
    if (Array.isArray(arr)) total += arr.length;
  }
  return total;
}

/** Determine whether a clip defines non-zero audio fade-in or fade-out. */
export function hasAudioFade(fade?: AudioFade): boolean {
  if (!fade) return false;
  const zero = zeroTime(1);
  return Boolean(
    (fade.fadeIn && compareRational(fade.fadeIn, zero) > 0) ||
      (fade.fadeOut && compareRational(fade.fadeOut, zero) > 0)
  );
}

/** Deterministic 32-bit FNV-1a hash rendered as 4-char uppercase base36. */
function fnv1aHash4(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ((h >>> 0) % 1679616).toString(36).toUpperCase().padStart(4, "0");
}

function extractStem(pathOrName: string): string {
  const normalized = pathOrName.replace(/\\/g, "/").trim();
  const base = normalized.split("/").pop() ?? normalized;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

/**
 * Deterministically synthesize a DaVinci Resolve / Premiere compatible Reel Name
 * from a media path or clip name so Resolve never fails with "Clip Not Found".
 */
export function synthesizeReelName(pathOrName: string, fallbackIndex = 1): string {
  const raw = pathOrName.trim();
  if (!raw) return `REEL_${String(fallbackIndex).padStart(3, "0")}`;
  const stem = extractStem(raw);
  const clean = stem
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (clean.length >= 2 && clean.length <= 20) {
    return clean;
  }
  const hash = fnv1aHash4(raw);
  if (clean.length > 20) {
    return `${clean.slice(0, 15)}_${hash}`;
  }
  return `REEL_${hash}`;
}

/**
 * Deterministically synthesize a strict CMX 3600 8-character uppercase alphanumeric Reel Name.
 */
export function synthesizeEdlReelName(pathOrName: string, fallbackIndex = 1): string {
  const raw = pathOrName.trim();
  if (!raw) return `R${String(fallbackIndex).padStart(7, "0")}`;
  const stem = extractStem(raw);
  const alnum = stem.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (alnum.length >= 2 && alnum.length <= 8) {
    return alnum;
  }
  const hash = fnv1aHash4(raw);
  if (alnum.length > 8) {
    return `${alnum.slice(0, 4)}${hash}`;
  }
  return `RL${hash}${String(fallbackIndex % 100).padStart(2, "0")}`;
}

/** Populate deterministic Reel Names on all assets and non-subtitle clips missing one. */
export function ensureTimelineReelNames(ir: TimelineIR): TimelineIR {
  const out = cloneTimelineIR(ir);
  const assetReelById = new Map<string, string>();
  for (let i = 0; i < out.assets.length; i++) {
    const a = out.assets[i]!;
    if (!a.reelName || !a.reelName.trim()) {
      a.reelName = synthesizeReelName(a.path || a.name, i + 1);
    }
    assetReelById.set(a.id, a.reelName);
  }
  let idx = 1;
  for (const track of out.tracks) {
    if (track.kind === "subtitle") continue;
    for (const clip of track.clips) {
      if (!clip.reelName || !clip.reelName.trim()) {
        clip.reelName =
          (clip.assetId ? assetReelById.get(clip.assetId) : undefined) ||
          synthesizeReelName(clip.sourcePath || clip.name, idx);
      }
      idx++;
    }
  }
  return out;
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
