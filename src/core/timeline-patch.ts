/**
 * Open Agent Non-Destructive Timeline Editing Protocol (`cutbridge.timeline-patch.v1`).
 *
 * Pure, zero-dependency, exact rational-frame edit engine shared across CLI (`cutbridge patch`),
 * MCP (`preview_timeline_patch` / `apply_timeline_patch`), and the zero-upload browser workbench.
 *
 * Five atomic non-destructive edit operations + exact reversible `inversePatch` generation:
 *   1. `ripple_delete`    — Ripple-delete a clip ID or rational frame/second interval across tracks.
 *   2. `split_at`         — Razor-split clip(s) at an exact frame with strict sourceIn/sourceOut continuity.
 *   3. `replace_shot`     — Replace target shot media path/name with `fit: "keep-duration" | "ripple"`.
 *   4. `attach_dub_track` — Attach an independent multi-language dub track (RevCut TC & channel metadata compatible).
 *   5. `apply_qc_fix`     — Consume ClipForge `video-qc` findings (tail freeze/black frame, etc.) deterministically.
 *
 * Every applied patch produces a valid `cutbridge.timeline-patch.v1` `inversePatch` such that
 * `applyTimelinePatch(applyTimelinePatch(T, P).ir, inversePatch).ir` equals `T` frame-for-frame.
 */
import { basename } from "node:path";
import { encodeTimeline, type SerializedOutput } from "./codecs.js";
import { diffTimelines, type TimelineDiffResult } from "./diff.js";
import {
  type AudioFade,
  type ClipKeyframe,
  type ClipKeyframes,
  type KeyframeChannel,
  type MediaAsset,
  type TimelineClip,
  type TimelineFormat,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  cloneTimelineIR,
  computeTimelineDuration,
  flattenTrackClips,
  getSubtitleClips,
  normalizeTimelineIR,
  synthesizeReelName,
} from "./ir.js";
import { keyframeSampler } from "./keyframes.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  formatTimecode,
  fromFrames,
  fromSeconds,
  maxRational,
  minRational,
  parseTimecode,
  scaleRational,
  snapToFrame,
  subRational,
  toFrames,
  toSeconds,
  zeroTime,
} from "./rational.js";

export const TIMELINE_PATCH_SCHEMA = "cutbridge.timeline-patch.v1" as const;
export const TIMELINE_PATCH_RESULT_SCHEMA = "cutbridge.timeline-patch-result.v1" as const;

const VALID_TRACK_KINDS = new Set<TrackKind>([
  "video",
  "audio",
  "voiceover",
  "bgm",
  "subtitle",
  "overlay",
]);

export interface RippleDeleteOp {
  op: "ripple_delete";
  clipId?: string;
  trackId?: string;
  startFrame?: number;
  endFrame?: number;
  startSec?: number;
  endSec?: number;
  tracks?: TrackKind[];
  rippleMarkers?: boolean;
  reason?: string;
}

export interface SplitAtOp {
  op: "split_at";
  frame?: number;
  atSec?: number;
  timecode?: string;
  clipId?: string;
  trackId?: string;
  tracks?: TrackKind[];
  leftClipId?: string;
  rightClipId?: string;
  reason?: string;
}

export interface ReplaceShotOp {
  op: "replace_shot";
  clipId: string;
  trackId?: string;
  sourcePath?: string;
  mediaPath?: string;
  source_uri?: string;
  name?: string;
  sourceInFrame?: number;
  sourceOutFrame?: number;
  sourceInSec?: number;
  sourceOutSec?: number;
  durationFrames?: number;
  durationSec?: number;
  fit?: "keep-duration" | "ripple";
  mediaType?: "video" | "audio" | "image";
  reelName?: string;
  speed?: number;
  rippleTracks?: TrackKind[];
  metadata?: Record<string, unknown>;
  /** Internal exact restoration payload generated on inversePatch. */
  restoreSnapshot?: {
    originalClip: TimelineClip;
    originalAssets: MediaAsset[];
    restoredTracks?: TimelineTrack[];
    restoredMarkers?: TimelineMarker[];
  };
  reason?: string;
}

export interface DubSegmentSpec {
  id?: string;
  name?: string;
  sourcePath?: string;
  mediaPath?: string;
  timelineInFrame?: number;
  timelineOutFrame?: number;
  startSec?: number;
  endSec?: number;
  startTimecode?: string;
  endTimecode?: string;
  sourceInFrame?: number;
  sourceOutFrame?: number;
  sourceInSec?: number;
  sourceOutSec?: number;
  dialogueId?: string;
  speaker?: string;
  volumeDb?: number;
  speed?: number;
}

export interface AttachDubTrackOp {
  op: "attach_dub_track";
  trackId?: string;
  name?: string;
  language: string;
  kind?: "voiceover" | "audio";
  sourcePath?: string;
  mediaPath?: string;
  startFrame?: number;
  startSec?: number;
  startTimecode?: string;
  durationFrames?: number;
  durationSec?: number;
  segments?: DubSegmentSpec[];
  channels?: number;
  channelLayout?: string;
  sampleRate?: number;
  volumeDb?: number;
  muted?: boolean;
  muteOriginalVoiceover?: boolean;
  duckOriginalDb?: number;
  metadata?: Record<string, unknown>;
  reason?: string;
}

export interface QcFindingInput {
  id?: string;
  type?: string;
  code?: string;
  clipId?: string;
  shotId?: string;
  shot_id?: string;
  startFrame?: number;
  endFrame?: number;
  start_frame?: number;
  end_frame?: number;
  startSec?: number;
  endSec?: number;
  start_s?: number;
  end_s?: number;
  durationFrames?: number;
  durationSec?: number;
  duration_s?: number;
  action?: string;
  severity?: string;
  message?: string;
}

export interface ApplyQcFixOp {
  op: "apply_qc_fix";
  finding?: QcFindingInput;
  findings?: QcFindingInput[];
  qcReport?: Record<string, unknown>;
  strategy?: "ripple" | "trim-in-place";
  tracks?: TrackKind[];
  addAuditMarkers?: boolean;
  reason?: string;
}

/** Reversible undo primitive emitted by `split_at`. */
export interface MergeSplitOp {
  op: "merge_split";
  splits: Array<{
    trackId: string;
    leftClipId: string;
    rightClipId: string;
    originalClip: TimelineClip;
  }>;
  reason?: string;
}

/** Reversible undo primitive emitted by `ripple_delete` and `apply_qc_fix`. */
export interface RestoreRippleRegionOp {
  op: "restore_ripple_region";
  startFrame?: number;
  endFrame?: number;
  tracks: TimelineTrack[];
  markers: TimelineMarker[];
  assets?: MediaAsset[];
  reason?: string;
}

/** Reversible undo primitive emitted by `attach_dub_track`. */
export interface RemoveTrackOp {
  op: "remove_track";
  trackId: string;
  addedAssetIds?: string[];
  restoredTracks?: TimelineTrack[];
  replacedTrack?: TimelineTrack;
  reason?: string;
}

export type TimelinePatchOperation =
  | RippleDeleteOp
  | SplitAtOp
  | ReplaceShotOp
  | AttachDubTrackOp
  | ApplyQcFixOp
  | MergeSplitOp
  | RestoreRippleRegionOp
  | RemoveTrackOp;

export interface TimelinePatchV1 {
  schema: typeof TIMELINE_PATCH_SCHEMA;
  patchId?: string;
  description?: string;
  source?: string;
  inverseOf?: string;
  baseTimeline?: {
    name?: string;
    totalFrames?: number;
    fps?: { num: number; den: number; dropFrame?: boolean };
  };
  operations: TimelinePatchOperation[];
  metadata?: Record<string, unknown>;
}

export interface TimelineSnapshotMetrics {
  totalFrames: number;
  durationSec: number;
  durationTimecode: string;
  trackCount: number;
  clipCount: number;
  subtitleCount: number;
  markerCount: number;
}

export interface TranslatedQcFix {
  qcId?: string;
  qcType: string;
  clipId?: string;
  startFrame: number;
  endFrame: number;
  framesRemoved: number;
  action: "ripple_delete" | "trim-in-place";
}

export interface AppliedOperationReport {
  index: number;
  op: TimelinePatchOperation["op"];
  summary: string;
  beforeFrames: number;
  afterFrames: number;
  frameDelta: number;
  affectedClipIds: string[];
  affectedTrackIds: string[];
  translatedFixes?: TranslatedQcFix[];
}

export interface ApplyTimelinePatchOptions {
  targetFormat?: TimelineFormat;
  sourceTool?: string;
}

export interface TimelinePatchResult {
  schema: typeof TIMELINE_PATCH_RESULT_SCHEMA;
  patchSchema: typeof TIMELINE_PATCH_SCHEMA;
  patchId: string;
  dryRun: boolean;
  sourceFormat: TimelineFormat;
  targetFormat: TimelineFormat;
  before: TimelineSnapshotMetrics;
  after: TimelineSnapshotMetrics;
  frameDelta: number;
  operations: AppliedOperationReport[];
  diff: TimelineDiffResult;
  inversePatch: TimelinePatchV1;
  ir: TimelineIR;
  output: SerializedOutput;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function asRec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function summarizeSnapshot(ir: TimelineIR): TimelineSnapshotMetrics {
  const dur = computeTimelineDuration(ir);
  return {
    totalFrames: toFrames(dur, ir.fps),
    durationSec: round3(toSeconds(dur)),
    durationTimecode: formatTimecode(dur, ir.fps),
    trackCount: ir.tracks.length,
    clipCount: flattenTrackClips(ir).length,
    subtitleCount: getSubtitleClips(ir).length,
    markerCount: ir.markers.length,
  };
}

function validateTrackList(tracks: unknown, label: string): TrackKind[] | undefined {
  if (tracks === undefined) return undefined;
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error(`${label} must be a non-empty array of track kinds.`);
  }
  const out: TrackKind[] = [];
  for (const item of tracks) {
    if (typeof item !== "string" || !VALID_TRACK_KINDS.has(item as TrackKind)) {
      throw new Error(
        `Invalid track kind "${String(item)}" in ${label}. Expected video, audio, voiceover, bgm, subtitle, or overlay.`
      );
    }
    out.push(item as TrackKind);
  }
  return out;
}

/** Validate raw JSON input against the `cutbridge.timeline-patch.v1` contract. */
export function validateTimelinePatch(input: unknown): TimelinePatchV1 {
  const obj = typeof input === "string" ? asRec(JSON.parse(input)) : asRec(input);
  if (!obj) {
    throw new Error("Timeline patch must be a JSON object.");
  }
  if (obj.schema !== TIMELINE_PATCH_SCHEMA) {
    throw new Error(
      `Unsupported timeline patch schema "${String(obj.schema ?? "")}"; expected "${TIMELINE_PATCH_SCHEMA}".`
    );
  }
  if (!Array.isArray(obj.operations)) {
    throw new Error("Timeline patch must include an `operations` array.");
  }

  for (let i = 0; i < obj.operations.length; i++) {
    const opObj = asRec(obj.operations[i]);
    if (!opObj || typeof opObj.op !== "string") {
      throw new Error(`Patch operation #${i} must be an object with a string \`op\` field.`);
    }
    switch (opObj.op) {
      case "ripple_delete": {
        const hasClip = typeof opObj.clipId === "string" && opObj.clipId.trim().length > 0;
        const hasFrames =
          typeof opObj.startFrame === "number" && typeof opObj.endFrame === "number";
        const hasSecs = typeof opObj.startSec === "number" && typeof opObj.endSec === "number";
        if (!hasClip && !hasFrames && !hasSecs) {
          throw new Error(
            `Operation #${i} (ripple_delete) requires \`clipId\`, \`startFrame\`+\`endFrame\`, or \`startSec\`+\`endSec\`.`
          );
        }
        if (hasFrames) {
          if (
            !Number.isInteger(opObj.startFrame) ||
            !Number.isInteger(opObj.endFrame) ||
            (opObj.startFrame as number) < 0 ||
            (opObj.endFrame as number) <= (opObj.startFrame as number)
          ) {
            throw new Error(
              `Operation #${i} (ripple_delete) has invalid frame range [${String(opObj.startFrame)}, ${String(opObj.endFrame)}).`
            );
          }
        }
        if (hasSecs) {
          if (
            !Number.isFinite(opObj.startSec) ||
            !Number.isFinite(opObj.endSec) ||
            (opObj.startSec as number) < 0 ||
            (opObj.endSec as number) <= (opObj.startSec as number)
          ) {
            throw new Error(
              `Operation #${i} (ripple_delete) has invalid second range [${String(opObj.startSec)}, ${String(opObj.endSec)}).`
            );
          }
        }
        validateTrackList(opObj.tracks, `operation #${i} (ripple_delete).tracks`);
        break;
      }
      case "split_at": {
        const hasFrame = typeof opObj.frame === "number";
        const hasSec = typeof opObj.atSec === "number";
        const hasTc = typeof opObj.timecode === "string" && opObj.timecode.trim().length > 0;
        if (!hasFrame && !hasSec && !hasTc) {
          throw new Error(
            `Operation #${i} (split_at) requires \`frame\`, \`atSec\`, or \`timecode\`.`
          );
        }
        if (hasFrame && (!Number.isInteger(opObj.frame) || (opObj.frame as number) <= 0)) {
          throw new Error(`Operation #${i} (split_at) \`frame\` must be an integer > 0.`);
        }
        if (hasSec && (!Number.isFinite(opObj.atSec) || (opObj.atSec as number) <= 0)) {
          throw new Error(`Operation #${i} (split_at) \`atSec\` must be a finite number > 0.`);
        }
        validateTrackList(opObj.tracks, `operation #${i} (split_at).tracks`);
        break;
      }
      case "replace_shot": {
        if (typeof opObj.clipId !== "string" || !opObj.clipId.trim()) {
          throw new Error(`Operation #${i} (replace_shot) requires non-empty \`clipId\`.`);
        }
        if (
          opObj.fit !== undefined &&
          opObj.fit !== "keep-duration" &&
          opObj.fit !== "ripple"
        ) {
          throw new Error(
            `Operation #${i} (replace_shot) \`fit\` must be "keep-duration" or "ripple".`
          );
        }
        if (
          !opObj.restoreSnapshot &&
          !opObj.sourcePath &&
          !opObj.mediaPath &&
          !opObj.source_uri &&
          !opObj.name
        ) {
          throw new Error(
            `Operation #${i} (replace_shot) requires \`sourcePath\` (or \`mediaPath\`/\`source_uri\`) or \`name\`.`
          );
        }
        validateTrackList(opObj.rippleTracks, `operation #${i} (replace_shot).rippleTracks`);
        break;
      }
      case "attach_dub_track": {
        if (typeof opObj.language !== "string" || !opObj.language.trim()) {
          throw new Error(`Operation #${i} (attach_dub_track) requires non-empty \`language\`.`);
        }
        const hasSingle =
          (typeof opObj.sourcePath === "string" && opObj.sourcePath.trim().length > 0) ||
          (typeof opObj.mediaPath === "string" && opObj.mediaPath.trim().length > 0);
        const hasSegs = Array.isArray(opObj.segments) && opObj.segments.length > 0;
        if (!hasSingle && !hasSegs) {
          throw new Error(
            `Operation #${i} (attach_dub_track) requires either \`sourcePath\`/\`mediaPath\` or non-empty \`segments\`.`
          );
        }
        break;
      }
      case "apply_qc_fix": {
        const hasFinding = Boolean(asRec(opObj.finding));
        const hasFindings = Array.isArray(opObj.findings) && opObj.findings.length > 0;
        const hasReport = Boolean(asRec(opObj.qcReport));
        if (!hasFinding && !hasFindings && !hasReport) {
          throw new Error(
            `Operation #${i} (apply_qc_fix) requires \`finding\`, \`findings\`, or \`qcReport\`.`
          );
        }
        if (
          opObj.strategy !== undefined &&
          opObj.strategy !== "ripple" &&
          opObj.strategy !== "trim-in-place"
        ) {
          throw new Error(
            `Operation #${i} (apply_qc_fix) \`strategy\` must be "ripple" or "trim-in-place".`
          );
        }
        validateTrackList(opObj.tracks, `operation #${i} (apply_qc_fix).tracks`);
        break;
      }
      case "merge_split": {
        if (!Array.isArray(opObj.splits) || opObj.splits.length === 0) {
          throw new Error(`Operation #${i} (merge_split) requires non-empty \`splits\`.`);
        }
        break;
      }
      case "restore_ripple_region": {
        if (!Array.isArray(opObj.tracks) || !Array.isArray(opObj.markers)) {
          throw new Error(
            `Operation #${i} (restore_ripple_region) requires \`tracks\` and \`markers\` arrays.`
          );
        }
        break;
      }
      case "remove_track": {
        if (typeof opObj.trackId !== "string" || !opObj.trackId.trim()) {
          throw new Error(`Operation #${i} (remove_track) requires non-empty \`trackId\`.`);
        }
        break;
      }
      default:
        throw new Error(
          `Unknown timeline patch operation "${opObj.op}" at index ${i}. Supported: ripple_delete, split_at, replace_shot, attach_dub_track, apply_qc_fix.`
        );
    }
  }

  return obj as unknown as TimelinePatchV1;
}

function sourceSpanForDuration(
  tlDur: RationalTime,
  speed: number,
  fps: FrameRate
): RationalTime {
  if (speed === 0) return zeroTime(fps.num);
  if (Math.abs(speed - 1) < 0.0001) return tlDur;
  return snapToFrame(scaleRational(tlDur, speed), fps);
}

function sliceKeyframesExact(
  kf: ClipKeyframes | undefined,
  windowStart: RationalTime,
  windowEnd: RationalTime,
  clipDuration: RationalTime,
  fps: FrameRate
): ClipKeyframes | undefined {
  if (!kf) return undefined;
  const zero = zeroTime(fps.num);
  const out: ClipKeyframes = {};
  let hasAny = false;

  for (const [channel, points] of Object.entries(kf) as Array<
    [KeyframeChannel, ClipKeyframe[] | undefined]
  >) {
    if (!Array.isArray(points) || points.length === 0) continue;
    const kept: ClipKeyframe[] = [];
    for (const pt of points) {
      if (compareRational(pt.offset, windowStart) >= 0 && compareRational(pt.offset, windowEnd) <= 0) {
        const shifted = subRational(pt.offset, windowStart);
        kept.push({ ...pt, offset: compareRational(shifted, zero) < 0 ? zero : shifted });
      }
    }
    const sample = keyframeSampler(points, 0);
    for (const edge of [windowStart, windowEnd]) {
      if (
        compareRational(edge, zero) <= 0 ||
        compareRational(edge, clipDuration) >= 0 ||
        points.some((pt) => compareRational(pt.offset, edge) === 0)
      ) {
        continue;
      }
      const { value, interpolation } = sample(edge);
      kept.push({ offset: subRational(edge, windowStart), value, interpolation });
    }
    if (kept.length > 0) {
      kept.sort((a, b) => compareRational(a.offset, b.offset));
      out[channel] = kept;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function sliceClipMarkersExact(
  markers: TimelineMarker[] | undefined,
  windowStart: RationalTime,
  windowEnd: RationalTime,
  fps: FrameRate
): TimelineMarker[] | undefined {
  if (!markers || markers.length === 0) return undefined;
  const zero = zeroTime(fps.num);
  const kept: TimelineMarker[] = [];
  for (const m of markers) {
    if (compareRational(m.time, windowStart) >= 0 && compareRational(m.time, windowEnd) <= 0) {
      const shifted = subRational(m.time, windowStart);
      kept.push({ ...m, time: compareRational(shifted, zero) < 0 ? zero : shifted });
    }
  }
  return kept.length > 0 ? kept : undefined;
}

function clampLeftFade(fade: AudioFade | undefined, keptDur: RationalTime): AudioFade | undefined {
  if (!fade?.fadeIn) return undefined;
  const clamped = minRational(fade.fadeIn, keptDur);
  return compareRational(clamped, zeroTime(1)) > 0 ? { fadeIn: clamped } : undefined;
}

function clampRightFade(fade: AudioFade | undefined, keptDur: RationalTime): AudioFade | undefined {
  if (!fade?.fadeOut) return undefined;
  const clamped = minRational(fade.fadeOut, keptDur);
  return compareRational(clamped, zeroTime(1)) > 0 ? { fadeOut: clamped } : undefined;
}

function disambiguateSplitSubtitleMetadata(
  meta: Record<string, unknown> | undefined,
  suffix: string
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out = structuredClone(meta);
  if (typeof out.dialogueId === "string" && out.dialogueId.trim()) {
    out.dialogueId = `${out.dialogueId}${suffix}`;
  }
  const dlg = asRec(out.dialogue);
  if (dlg && typeof dlg.dialogueId === "string" && dlg.dialogueId.trim()) {
    dlg.dialogueId = `${dlg.dialogueId}${suffix}`;
  }
  const ms = asRec(out.manifestSubtitle);
  if (ms && typeof ms.dialogue_id === "string" && ms.dialogue_id.trim()) {
    ms.dialogue_id = `${ms.dialogue_id}${suffix}`;
  }
  return out;
}

function splitClipAtExact(
  clip: TimelineClip,
  cutTime: RationalTime,
  isSubtitle: boolean,
  fps: FrameRate,
  usedIds: Set<string>,
  explicitLeftId?: string,
  explicitRightId?: string
): { left: TimelineClip; right: TimelineClip } {
  const zero = zeroTime(fps.num);
  const origDur = subRational(clip.timelineOut, clip.timelineIn);
  const leftDur = subRational(cutTime, clip.timelineIn);
  const rightDur = subRational(clip.timelineOut, cutTime);

  const uniqueId = (base: string): string => {
    let candidate = base;
    let n = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}-${n++}`;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const leftId = explicitLeftId ? uniqueId(explicitLeftId) : uniqueId(`${clip.id}-L`);
  const rightId = explicitRightId ? uniqueId(explicitRightId) : uniqueId(`${clip.id}-R`);

  let leftSourceIn: RationalTime;
  let leftSourceOut: RationalTime;
  let rightSourceIn: RationalTime;
  let rightSourceOut: RationalTime;

  if (isSubtitle) {
    leftSourceIn = zero;
    leftSourceOut = leftDur;
    rightSourceIn = zero;
    rightSourceOut = rightDur;
  } else if (clip.speed === 0) {
    // Freeze frame: preserve exact freeze source reference on both halves.
    leftSourceIn = clip.sourceIn;
    leftSourceOut = clip.sourceOut;
    rightSourceIn = clip.sourceIn;
    rightSourceOut = clip.sourceOut;
  } else {
    // Exact rational continuity: left.sourceOut === right.sourceIn strictly!
    const speed = clip.speed > 0 ? clip.speed : 1;
    const rawDelta =
      Math.abs(speed - 1) < 0.0001
        ? leftDur
        : scaleRational(leftDur, speed);
    const splitPointCandidate = addRational(clip.sourceIn, rawDelta);
    const splitSource =
      compareRational(splitPointCandidate, clip.sourceIn) < 0
        ? clip.sourceIn
        : compareRational(splitPointCandidate, clip.sourceOut) > 0
          ? clip.sourceOut
          : splitPointCandidate;
    leftSourceIn = clip.sourceIn;
    leftSourceOut = splitSource;
    rightSourceIn = splitSource;
    rightSourceOut = clip.sourceOut;
  }

  const left: TimelineClip = {
    ...structuredClone(clip),
    id: leftId,
    timelineIn: clip.timelineIn,
    timelineOut: cutTime,
    sourceIn: leftSourceIn,
    sourceOut: leftSourceOut,
    keyframes: sliceKeyframesExact(clip.keyframes, zero, leftDur, origDur, fps),
    audioFade: clampLeftFade(clip.audioFade, leftDur),
    transitionIn: clip.transitionIn ? structuredClone(clip.transitionIn) : undefined,
    transitionOut: undefined,
    markers: sliceClipMarkersExact(clip.markers, zero, leftDur, fps),
    ...(isSubtitle ? { metadata: disambiguateSplitSubtitleMetadata(clip.metadata, "-L") } : {}),
  };

  const right: TimelineClip = {
    ...structuredClone(clip),
    id: rightId,
    timelineIn: cutTime,
    timelineOut: clip.timelineOut,
    sourceIn: rightSourceIn,
    sourceOut: rightSourceOut,
    keyframes: sliceKeyframesExact(clip.keyframes, leftDur, origDur, origDur, fps),
    audioFade: clampRightFade(clip.audioFade, rightDur),
    transitionIn: undefined,
    transitionOut: clip.transitionOut ? structuredClone(clip.transitionOut) : undefined,
    markers: sliceClipMarkersExact(clip.markers, leftDur, origDur, fps),
    ...(isSubtitle ? { metadata: disambiguateSplitSubtitleMetadata(clip.metadata, "-R") } : {}),
  };

  return { left, right };
}

function trimClipWindowExact(
  clip: TimelineClip,
  isSubtitle: boolean,
  fps: FrameRate,
  params: {
    idSuffix?: string;
    newTimelineIn: RationalTime;
    newTimelineOut: RationalTime;
    relStartInOrig: RationalTime;
    relEndInOrig: RationalTime;
    keepLeftEdges: boolean;
    keepRightEdges: boolean;
  }
): TimelineClip {
  const zero = zeroTime(fps.num);
  const oneFrame = fromFrames(1, fps);
  const origDur = subRational(clip.timelineOut, clip.timelineIn);
  const newDur = subRational(params.newTimelineOut, params.newTimelineIn);
  const speed = clip.speed > 0 ? clip.speed : 1;

  let newSourceIn: RationalTime;
  let newSourceOut: RationalTime;

  if (isSubtitle) {
    newSourceIn = zero;
    newSourceOut = newDur;
  } else if (clip.speed === 0) {
    newSourceIn = clip.sourceIn;
    newSourceOut = clip.sourceOut;
  } else {
    const startDelta =
      Math.abs(speed - 1) < 0.0001
        ? params.relStartInOrig
        : scaleRational(params.relStartInOrig, speed);
    const endDelta =
      Math.abs(speed - 1) < 0.0001
        ? params.relEndInOrig
        : scaleRational(params.relEndInOrig, speed);

    newSourceIn = params.keepLeftEdges
      ? clip.sourceIn
      : minRational(
          addRational(clip.sourceIn, startDelta),
          maxRational(clip.sourceIn, subRational(clip.sourceOut, oneFrame))
        );
    newSourceOut = params.keepRightEdges
      ? clip.sourceOut
      : minRational(
          clip.sourceOut,
          maxRational(addRational(newSourceIn, oneFrame), addRational(clip.sourceIn, endDelta))
        );
  }

  let audioFade: AudioFade | undefined;
  if (params.keepLeftEdges && params.keepRightEdges) {
    audioFade = clip.audioFade ? structuredClone(clip.audioFade) : undefined;
  } else if (params.keepLeftEdges) {
    audioFade = clampLeftFade(clip.audioFade, newDur);
  } else if (params.keepRightEdges) {
    audioFade = clampRightFade(clip.audioFade, newDur);
  }

  return {
    ...structuredClone(clip),
    id: params.idSuffix ? `${clip.id}${params.idSuffix}` : clip.id,
    timelineIn: params.newTimelineIn,
    timelineOut: params.newTimelineOut,
    sourceIn: newSourceIn,
    sourceOut: newSourceOut,
    keyframes: sliceKeyframesExact(
      clip.keyframes,
      params.relStartInOrig,
      params.relEndInOrig,
      origDur,
      fps
    ),
    audioFade,
    transitionIn: params.keepLeftEdges ? structuredClone(clip.transitionIn) : undefined,
    transitionOut: params.keepRightEdges ? structuredClone(clip.transitionOut) : undefined,
    markers: sliceClipMarkersExact(
      clip.markers,
      params.relStartInOrig,
      params.relEndInOrig,
      fps
    ),
    ...(isSubtitle && params.idSuffix
      ? { metadata: disambiguateSplitSubtitleMetadata(clip.metadata, params.idSuffix) }
      : {}),
  };
}

function collectClipIds(ir: TimelineIR): Set<string> {
  const ids = new Set<string>();
  for (const t of ir.tracks) {
    for (const c of t.clips) ids.add(c.id);
  }
  return ids;
}

function findClipLocation(
  ir: TimelineIR,
  clipId: string,
  trackId?: string
): { track: TimelineTrack; clipIndex: number; clip: TimelineClip } | undefined {
  for (const track of ir.tracks) {
    if (trackId && track.id !== trackId) continue;
    const idx = track.clips.findIndex((c) => c.id === clipId);
    if (idx !== -1) {
      return { track, clipIndex: idx, clip: track.clips[idx]! };
    }
  }
  return undefined;
}

function resolveTimePosition(
  fps: FrameRate,
  spec: { frame?: number; atSec?: number; sec?: number; timecode?: string },
  label: string
): RationalTime {
  if (typeof spec.frame === "number") {
    return fromFrames(spec.frame, fps);
  }
  if (typeof spec.timecode === "string" && spec.timecode.trim()) {
    return parseTimecode(spec.timecode, fps);
  }
  const secVal = typeof spec.atSec === "number" ? spec.atSec : spec.sec;
  if (typeof secVal === "number" && Number.isFinite(secVal)) {
    return fromSeconds(secVal, fps);
  }
  throw new Error(`Missing time position for ${label}.`);
}

function executeRippleDeleteInterval(
  ir: TimelineIR,
  delStart: RationalTime,
  delEnd: RationalTime,
  opts: { tracks?: TrackKind[]; rippleMarkers?: boolean; skipClipId?: string }
): {
  affectedClipIds: string[];
  affectedTrackIds: string[];
  snapshotTracks: TimelineTrack[];
  snapshotMarkers: TimelineMarker[];
} {
  const fps = ir.fps;
  const zero = zeroTime(fps.num);
  const oneFrame = fromFrames(1, fps);
  const delta = subRational(delEnd, delStart);
  const trackFilter = opts.tracks && opts.tracks.length > 0 ? new Set<TrackKind>(opts.tracks) : null;
  const affectedClipIds: string[] = [];
  const affectedTrackIds: string[] = [];
  const snapshotTracks = structuredClone(ir.tracks);
  const snapshotMarkers = structuredClone(ir.markers);

  for (const track of ir.tracks) {
    if (trackFilter && !trackFilter.has(track.kind)) continue;
    const isSubtitle = track.kind === "subtitle";
    const nextClips: TimelineClip[] = [];
    let changed = false;

    for (const clip of track.clips) {
      if (opts.skipClipId && clip.id === opts.skipClipId) {
        nextClips.push(clip);
        continue;
      }
      const cIn = clip.timelineIn;
      const cOut = clip.timelineOut;
      const origDur = subRational(cOut, cIn);

      if (compareRational(cOut, delStart) <= 0) {
        nextClips.push(clip);
      } else if (compareRational(cIn, delEnd) >= 0) {
        const newIn = maxRational(zero, subRational(cIn, delta));
        const newOut = addRational(newIn, origDur);
        nextClips.push({ ...clip, timelineIn: newIn, timelineOut: newOut });
        affectedClipIds.push(clip.id);
        changed = true;
      } else if (compareRational(cIn, delStart) >= 0 && compareRational(cOut, delEnd) <= 0) {
        affectedClipIds.push(clip.id);
        changed = true;
      } else if (compareRational(cIn, delStart) < 0 && compareRational(cOut, delEnd) <= 0) {
        const keptDur = subRational(delStart, cIn);
        if (compareRational(keptDur, zero) > 0) {
          nextClips.push(
            trimClipWindowExact(clip, isSubtitle, fps, {
              newTimelineIn: cIn,
              newTimelineOut: delStart,
              relStartInOrig: zero,
              relEndInOrig: keptDur,
              keepLeftEdges: true,
              keepRightEdges: false,
            })
          );
        }
        affectedClipIds.push(clip.id);
        changed = true;
      } else if (compareRational(cIn, delStart) >= 0 && compareRational(cOut, delEnd) > 0) {
        const trimmedHead = subRational(delEnd, cIn);
        const keptDur = subRational(cOut, delEnd);
        if (compareRational(keptDur, zero) > 0) {
          nextClips.push(
            trimClipWindowExact(clip, isSubtitle, fps, {
              newTimelineIn: delStart,
              newTimelineOut: addRational(delStart, keptDur),
              relStartInOrig: trimmedHead,
              relEndInOrig: origDur,
              keepLeftEdges: false,
              keepRightEdges: true,
            })
          );
        }
        affectedClipIds.push(clip.id);
        changed = true;
      } else {
        // Strictly spans [delStart, delEnd]: excise middle and butt left + right at delStart.
        const leftDur = subRational(delStart, cIn);
        const rightSkip = subRational(delEnd, cIn);
        const rightDur = subRational(cOut, delEnd);
        const leftPiece = trimClipWindowExact(clip, isSubtitle, fps, {
          idSuffix: "-L",
          newTimelineIn: cIn,
          newTimelineOut: delStart,
          relStartInOrig: zero,
          relEndInOrig: leftDur,
          keepLeftEdges: true,
          keepRightEdges: false,
        });
        const rightPiece = trimClipWindowExact(clip, isSubtitle, fps, {
          idSuffix: "-R",
          newTimelineIn: delStart,
          newTimelineOut: addRational(delStart, rightDur),
          relStartInOrig: rightSkip,
          relEndInOrig: origDur,
          keepLeftEdges: false,
          keepRightEdges: true,
        });
        nextClips.push(leftPiece, rightPiece);
        affectedClipIds.push(clip.id);
        changed = true;
      }
    }

    track.clips = nextClips;
    if (changed) affectedTrackIds.push(track.id);
  }

  if (opts.rippleMarkers !== false) {
    const nextMarkers: TimelineMarker[] = [];
    for (const m of ir.markers) {
      if (compareRational(m.time, delStart) < 0) {
        if (m.duration && compareRational(m.duration, zero) > 0) {
          const mEnd = addRational(m.time, m.duration);
          if (compareRational(mEnd, delStart) > 0) {
            const newEnd = compareRational(mEnd, delEnd) > 0 ? subRational(mEnd, delta) : delStart;
            const nextDur = subRational(newEnd, m.time);
            nextMarkers.push({
              ...m,
              duration: compareRational(nextDur, oneFrame) >= 0 ? nextDur : oneFrame,
            });
          } else {
            nextMarkers.push(m);
          }
        } else {
          nextMarkers.push(m);
        }
      } else if (compareRational(m.time, delEnd) < 0) {
        // deleted with region
      } else {
        nextMarkers.push({
          ...m,
          time: maxRational(zero, subRational(m.time, delta)),
        });
      }
    }
    ir.markers = nextMarkers;
  }

  return { affectedClipIds, affectedTrackIds, snapshotTracks, snapshotMarkers };
}

function ensureAssetForPath(
  ir: TimelineIR,
  path: string,
  mediaType: MediaAsset["mediaType"],
  duration: RationalTime,
  opts?: { name?: string; reelName?: string; sampleRate?: number }
): { asset: MediaAsset; created: boolean } {
  const cleanPath = path.trim();
  const existing = ir.assets.find((a) => a.path === cleanPath && a.mediaType === mediaType);
  if (existing) {
    if (compareRational(duration, existing.duration) > 0) {
      existing.duration = duration;
    }
    if (opts?.reelName) existing.reelName = opts.reelName;
    return { asset: existing, created: false };
  }
  let idx = ir.assets.length + 1;
  let id = `asset-patch-${idx}`;
  while (ir.assets.some((a) => a.id === id)) {
    idx++;
    id = `asset-patch-${idx}`;
  }
  const name = opts?.name || basename(cleanPath) || id;
  const asset: MediaAsset = {
    id,
    name,
    path: cleanPath,
    mediaType,
    duration,
    ...(mediaType !== "audio" ? { width: ir.width, height: ir.height } : {}),
    ...(opts?.sampleRate ? { sampleRate: opts.sampleRate } : {}),
    reelName: opts?.reelName || synthesizeReelName(cleanPath || name, idx),
    hasVideo: mediaType !== "audio",
    hasAudio: mediaType !== "image",
  };
  ir.assets.push(asset);
  return { asset, created: true };
}

function extractQcFindings(op: ApplyQcFixOp): QcFindingInput[] {
  const out: QcFindingInput[] = [];
  if (op.finding) out.push(op.finding);
  if (Array.isArray(op.findings)) out.push(...op.findings);
  if (op.qcReport) {
    const r = op.qcReport;
    const list =
      (Array.isArray(r.findings) && r.findings) ||
      (Array.isArray(r.issues) && r.issues) ||
      (Array.isArray(r.defects) && r.defects) ||
      (Array.isArray(r.items) && r.items) ||
      [];
    for (const item of list) {
      const rec = asRec(item);
      if (rec) out.push(rec as QcFindingInput);
    }
  }
  return out;
}

function resolveQcInterval(
  ir: TimelineIR,
  f: QcFindingInput
): {
  qcType: string;
  clipId?: string;
  startFrame: number;
  endFrame: number;
  preferredAction: "ripple_delete" | "trim-in-place";
} | null {
  const fps = ir.fps;
  const totalFrames = toFrames(computeTimelineDuration(ir), fps);
  const qcType = String(f.type ?? f.code ?? "qc_defect").trim().toLowerCase();
  const clipId = (f.clipId ?? f.shotId ?? f.shot_id)?.trim() || undefined;
  const loc = clipId ? findClipLocation(ir, clipId) : undefined;
  const anchorStart = loc ? toFrames(loc.clip.timelineIn, fps) : 0;
  const anchorEnd = loc ? toFrames(loc.clip.timelineOut, fps) : totalFrames;

  const rawStartF = typeof f.startFrame === "number" ? f.startFrame : f.start_frame;
  const rawEndF = typeof f.endFrame === "number" ? f.endFrame : f.end_frame;
  const rawStartS = typeof f.startSec === "number" ? f.startSec : f.start_s;
  const rawEndS = typeof f.endSec === "number" ? f.endSec : f.end_s;
  const rawDurF = typeof f.durationFrames === "number" ? f.durationFrames : undefined;
  const rawDurS = typeof f.durationSec === "number" ? f.durationSec : f.duration_s;

  let startFrame: number | undefined;
  let endFrame: number | undefined;

  if (typeof rawStartF === "number" && typeof rawEndF === "number") {
    startFrame = Math.round(rawStartF);
    endFrame = Math.round(rawEndF);
  } else if (typeof rawStartS === "number" && typeof rawEndS === "number") {
    startFrame = toFrames(fromSeconds(rawStartS, fps), fps);
    endFrame = toFrames(fromSeconds(rawEndS, fps), fps);
  } else {
    const durFrames =
      typeof rawDurF === "number"
        ? Math.round(rawDurF)
        : typeof rawDurS === "number"
          ? toFrames(fromSeconds(rawDurS, fps), fps)
          : undefined;
    if (durFrames && durFrames > 0) {
      const isHead =
        qcType.includes("head") ||
        qcType.includes("lead") ||
        String(f.action ?? "").toLowerCase() === "trim_head";
      if (isHead) {
        startFrame = anchorStart;
        endFrame = Math.min(anchorEnd, anchorStart + durFrames);
      } else {
        // Default tail trim for tail_freeze, tail_black, silence_tail, etc.
        endFrame = anchorEnd;
        startFrame = Math.max(anchorStart, anchorEnd - durFrames);
      }
    }
  }

  if (startFrame === undefined || endFrame === undefined) return null;
  startFrame = Math.max(0, startFrame);
  endFrame = Math.min(totalFrames, endFrame);
  if (endFrame <= startFrame) return null;

  const preferredAction: "ripple_delete" | "trim-in-place" =
    String(f.action ?? "").toLowerCase() === "trim-in-place" ? "trim-in-place" : "ripple_delete";

  return { qcType, clipId, startFrame, endFrame, preferredAction };
}

function applySingleOperation(
  ir: TimelineIR,
  op: TimelinePatchOperation,
  index: number
): { report: AppliedOperationReport; inverseOp: TimelinePatchOperation } {
  const fps = ir.fps;
  const zero = zeroTime(fps.num);
  const beforeFrames = toFrames(computeTimelineDuration(ir), fps);

  switch (op.op) {
    case "ripple_delete": {
      let delStart: RationalTime;
      let delEnd: RationalTime;
      let label: string;

      if (op.clipId) {
        const loc = findClipLocation(ir, op.clipId, op.trackId);
        if (!loc) {
          throw new Error(
            `ripple_delete failed: clip "${op.clipId}" not found${op.trackId ? ` on track "${op.trackId}"` : ""}.`
          );
        }
        delStart = loc.clip.timelineIn;
        delEnd = loc.clip.timelineOut;
        label = `clip "${op.clipId}" [${toFrames(delStart, fps)}–${toFrames(delEnd, fps)}f)`;
      } else if (typeof op.startFrame === "number" && typeof op.endFrame === "number") {
        delStart = fromFrames(op.startFrame, fps);
        delEnd = fromFrames(op.endFrame, fps);
        label = `frames [${op.startFrame}–${op.endFrame}f)`;
      } else if (typeof op.startSec === "number" && typeof op.endSec === "number") {
        delStart = fromSeconds(op.startSec, fps);
        delEnd = fromSeconds(op.endSec, fps);
        label = `[${toFrames(delStart, fps)}–${toFrames(delEnd, fps)}f)`;
      } else {
        throw new Error("ripple_delete requires clipId or start/end bounds.");
      }

      if (compareRational(delEnd, delStart) <= 0) {
        throw new Error("ripple_delete interval duration must be > 0 frames.");
      }

      const { affectedClipIds, affectedTrackIds, snapshotTracks, snapshotMarkers } =
        executeRippleDeleteInterval(ir, delStart, delEnd, {
          tracks: op.tracks,
          rippleMarkers: op.rippleMarkers,
        });

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      return {
        report: {
          index,
          op: "ripple_delete",
          summary: `Ripple-deleted ${label} (${afterFrames - beforeFrames}f across ${affectedTrackIds.length} track(s))`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds,
          affectedTrackIds,
        },
        inverseOp: {
          op: "restore_ripple_region",
          startFrame: toFrames(delStart, fps),
          endFrame: toFrames(delEnd, fps),
          tracks: snapshotTracks,
          markers: snapshotMarkers,
          reason: `Undo ripple_delete of ${label}`,
        },
      };
    }

    case "split_at": {
      const cutTime = resolveTimePosition(
        fps,
        { frame: op.frame, atSec: op.atSec, timecode: op.timecode },
        "split_at"
      );
      const cutFrame = toFrames(cutTime, fps);
      const usedIds = collectClipIds(ir);
      const splits: MergeSplitOp["splits"] = [];
      const affectedClipIds: string[] = [];
      const affectedTrackIds: string[] = [];

      if (op.clipId) {
        const loc = findClipLocation(ir, op.clipId, op.trackId);
        if (!loc) {
          throw new Error(
            `split_at failed: clip "${op.clipId}" not found${op.trackId ? ` on track "${op.trackId}"` : ""}.`
          );
        }
        if (
          compareRational(cutTime, loc.clip.timelineIn) <= 0 ||
          compareRational(cutTime, loc.clip.timelineOut) >= 0
        ) {
          throw new Error(
            `split_at failed: cut frame ${cutFrame} is not strictly inside clip "${op.clipId}" [${toFrames(loc.clip.timelineIn, fps)}, ${toFrames(loc.clip.timelineOut, fps)}).`
          );
        }
        const originalClip = structuredClone(loc.clip);
        const { left, right } = splitClipAtExact(
          loc.clip,
          cutTime,
          loc.track.kind === "subtitle",
          fps,
          usedIds,
          op.leftClipId,
          op.rightClipId
        );
        loc.track.clips.splice(loc.clipIndex, 1, left, right);
        splits.push({
          trackId: loc.track.id,
          leftClipId: left.id,
          rightClipId: right.id,
          originalClip,
        });
        affectedClipIds.push(left.id, right.id);
        affectedTrackIds.push(loc.track.id);
      } else {
        const trackFilter = op.tracks && op.tracks.length > 0 ? new Set<TrackKind>(op.tracks) : null;
        for (const track of ir.tracks) {
          if (op.trackId && track.id !== op.trackId) continue;
          if (trackFilter && !trackFilter.has(track.kind)) continue;
          let idx = 0;
          while (idx < track.clips.length) {
            const clip = track.clips[idx]!;
            if (
              compareRational(cutTime, clip.timelineIn) > 0 &&
              compareRational(cutTime, clip.timelineOut) < 0
            ) {
              const originalClip = structuredClone(clip);
              const { left, right } = splitClipAtExact(
                clip,
                cutTime,
                track.kind === "subtitle",
                fps,
                usedIds
              );
              track.clips.splice(idx, 1, left, right);
              splits.push({
                trackId: track.id,
                leftClipId: left.id,
                rightClipId: right.id,
                originalClip,
              });
              affectedClipIds.push(left.id, right.id);
              if (!affectedTrackIds.includes(track.id)) affectedTrackIds.push(track.id);
              idx += 2;
            } else {
              idx += 1;
            }
          }
        }
        if (splits.length === 0) {
          throw new Error(`split_at failed: no clip strictly spans frame ${cutFrame}.`);
        }
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      return {
        report: {
          index,
          op: "split_at",
          summary: `Split ${splits.length} clip(s) at frame ${cutFrame} (${formatTimecode(cutTime, fps)}) with strict source continuity`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds,
          affectedTrackIds,
        },
        inverseOp: {
          op: "merge_split",
          splits,
          reason: `Undo split_at frame ${cutFrame}`,
        },
      };
    }

    case "replace_shot": {
      const loc = findClipLocation(ir, op.clipId, op.trackId);
      if (!loc) {
        throw new Error(
          `replace_shot failed: clip "${op.clipId}" not found${op.trackId ? ` on track "${op.trackId}"` : ""}.`
        );
      }

      // Fast-path exact restoration when replaying an inversePatch replace_shot.
      if (op.restoreSnapshot) {
        const snap = op.restoreSnapshot;
        const currentClip = structuredClone(loc.clip);
        const currentAssets = structuredClone(ir.assets);
        const currentTracks = structuredClone(ir.tracks);
        const currentMarkers = structuredClone(ir.markers);

        if (snap.restoredTracks) {
          ir.tracks = structuredClone(snap.restoredTracks);
        } else {
          loc.track.clips[loc.clipIndex] = structuredClone(snap.originalClip);
        }
        if (snap.restoredMarkers) {
          ir.markers = structuredClone(snap.restoredMarkers);
        }
        ir.assets = structuredClone(snap.originalAssets);

        const afterFrames = toFrames(computeTimelineDuration(ir), fps);
        return {
          report: {
            index,
            op: "replace_shot",
            summary: `Restored clip "${op.clipId}" to original shot "${snap.originalClip.name}"`,
            beforeFrames,
            afterFrames,
            frameDelta: afterFrames - beforeFrames,
            affectedClipIds: [op.clipId],
            affectedTrackIds: [loc.track.id],
          },
          inverseOp: {
            op: "replace_shot",
            clipId: op.clipId,
            trackId: loc.track.id,
            sourcePath: currentClip.sourcePath,
            name: currentClip.name,
            fit: op.fit ?? "keep-duration",
            restoreSnapshot: {
              originalClip: currentClip,
              originalAssets: currentAssets,
              restoredTracks: currentTracks,
              restoredMarkers: currentMarkers,
            },
            reason: `Redo replace_shot on "${op.clipId}"`,
          },
        };
      }

      const originalClip = structuredClone(loc.clip);
      const originalAssets = structuredClone(ir.assets);
      const snapshotTracks = structuredClone(ir.tracks);
      const snapshotMarkers = structuredClone(ir.markers);

      const newPath = (op.sourcePath ?? op.mediaPath ?? op.source_uri ?? loc.clip.sourcePath ?? "").trim();
      const newName = op.name?.trim() || (newPath ? basename(newPath) : loc.clip.name);
      const fit = op.fit ?? "keep-duration";
      const speed = typeof op.speed === "number" && op.speed >= 0 ? op.speed : loc.clip.speed;
      const oldDur = subRational(loc.clip.timelineOut, loc.clip.timelineIn);

      const newSourceIn =
        typeof op.sourceInFrame === "number"
          ? fromFrames(op.sourceInFrame, fps)
          : typeof op.sourceInSec === "number"
            ? fromSeconds(op.sourceInSec, fps)
            : zero;

      let newTimelineDur: RationalTime = oldDur;
      if (fit === "ripple") {
        if (typeof op.durationFrames === "number") {
          newTimelineDur = fromFrames(op.durationFrames, fps);
        } else if (typeof op.durationSec === "number") {
          newTimelineDur = fromSeconds(op.durationSec, fps);
        } else if (typeof op.sourceOutFrame === "number") {
          const srcSpan = subRational(fromFrames(op.sourceOutFrame, fps), newSourceIn);
          newTimelineDur = speed > 0 && Math.abs(speed - 1) >= 0.0001
            ? snapToFrame(scaleRational(srcSpan, 1 / speed), fps)
            : srcSpan;
        } else if (typeof op.sourceOutSec === "number") {
          const srcSpan = subRational(fromSeconds(op.sourceOutSec, fps), newSourceIn);
          newTimelineDur = speed > 0 && Math.abs(speed - 1) >= 0.0001
            ? snapToFrame(scaleRational(srcSpan, 1 / speed), fps)
            : srcSpan;
        }
        if (compareRational(newTimelineDur, zero) <= 0) {
          throw new Error(`replace_shot (ripple) requires positive replacement duration for "${op.clipId}".`);
        }
      }

      const newSourceOut =
        typeof op.sourceOutFrame === "number"
          ? fromFrames(op.sourceOutFrame, fps)
          : typeof op.sourceOutSec === "number"
            ? fromSeconds(op.sourceOutSec, fps)
            : addRational(newSourceIn, sourceSpanForDuration(newTimelineDur, speed, fps));

      const mediaType: MediaAsset["mediaType"] =
        op.mediaType ??
        (loc.track.kind === "audio" || loc.track.kind === "voiceover" || loc.track.kind === "bgm"
          ? "audio"
          : "video");

      const assetDur = maxRational(
        newSourceOut,
        typeof op.durationFrames === "number"
          ? fromFrames(op.durationFrames, fps)
          : typeof op.durationSec === "number"
            ? fromSeconds(op.durationSec, fps)
            : newSourceOut
      );

      let nextAssetId = loc.clip.assetId;
      let nextReelName = op.reelName ?? loc.clip.reelName;
      if (newPath) {
        const ensured = ensureAssetForPath(ir, newPath, mediaType, assetDur, {
          name: newName,
          reelName: op.reelName,
        });
        nextAssetId = ensured.asset.id;
        nextReelName = ensured.asset.reelName;
      }

      const oldOut = loc.clip.timelineOut;
      const newOut = addRational(loc.clip.timelineIn, newTimelineDur);
      const delta = subRational(newTimelineDur, oldDur);
      const affectedClipIds = [loc.clip.id];
      const affectedTrackIds = [loc.track.id];

      loc.clip.name = newName;
      loc.clip.sourcePath = newPath || undefined;
      loc.clip.assetId = nextAssetId;
      loc.clip.reelName = nextReelName;
      loc.clip.speed = speed;
      loc.clip.sourceIn = newSourceIn;
      loc.clip.sourceOut = newSourceOut;
      loc.clip.timelineOut = newOut;
      if (op.metadata) {
        loc.clip.metadata = { ...(loc.clip.metadata ?? {}), ...op.metadata };
      }

      if (fit === "ripple" && compareRational(delta, zero) !== 0) {
        const trackFilter =
          op.rippleTracks && op.rippleTracks.length > 0
            ? new Set<TrackKind>(op.rippleTracks)
            : null;
        if (compareRational(delta, zero) > 0) {
          // Shift downstream clips on all matching tracks right by +delta; cleanly split spanning clips at oldOut to preserve source bounds and downstream A/V sync.
          const usedIds = collectClipIds(ir);
          for (const track of ir.tracks) {
            if (trackFilter && !trackFilter.has(track.kind)) continue;
            const nextClips: TimelineClip[] = [];
            for (const c of track.clips) {
              if (c.id === loc.clip.id) {
                nextClips.push(c);
                continue;
              }
              if (compareRational(c.timelineIn, oldOut) >= 0) {
                nextClips.push({
                  ...c,
                  timelineIn: addRational(c.timelineIn, delta),
                  timelineOut: addRational(c.timelineOut, delta),
                });
                affectedClipIds.push(c.id);
                if (!affectedTrackIds.includes(track.id)) affectedTrackIds.push(track.id);
              } else if (
                compareRational(c.timelineIn, oldOut) < 0 &&
                compareRational(c.timelineOut, oldOut) > 0
              ) {
                const { left, right } = splitClipAtExact(
                  c,
                  oldOut,
                  track.kind === "subtitle",
                  fps,
                  usedIds
                );
                right.timelineIn = addRational(right.timelineIn, delta);
                right.timelineOut = addRational(right.timelineOut, delta);
                nextClips.push(left, right);
                affectedClipIds.push(left.id, right.id);
                if (!affectedTrackIds.includes(track.id)) affectedTrackIds.push(track.id);
              } else {
                nextClips.push(c);
              }
            }
            track.clips = nextClips;
          }
          for (const m of ir.markers) {
            if (compareRational(m.time, oldOut) >= 0) {
              m.time = addRational(m.time, delta);
            }
          }
        } else {
          // Ripple-delete [newOut, oldOut) across all matching tracks (skipping replaced clip itself).
          const del = executeRippleDeleteInterval(ir, newOut, oldOut, {
            tracks: op.rippleTracks,
            rippleMarkers: true,
            skipClipId: loc.clip.id,
          });
          for (const cid of del.affectedClipIds) {
            if (!affectedClipIds.includes(cid)) affectedClipIds.push(cid);
          }
          for (const tid of del.affectedTrackIds) {
            if (!affectedTrackIds.includes(tid)) affectedTrackIds.push(tid);
          }
        }
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      return {
        report: {
          index,
          op: "replace_shot",
          summary: `Replaced clip "${op.clipId}" → "${newName}" (${fit}, ${afterFrames - beforeFrames >= 0 ? "+" : ""}${afterFrames - beforeFrames}f)`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds,
          affectedTrackIds,
        },
        inverseOp: {
          op: "replace_shot",
          clipId: op.clipId,
          trackId: loc.track.id,
          sourcePath: originalClip.sourcePath,
          name: originalClip.name,
          fit,
          restoreSnapshot: {
            originalClip,
            originalAssets,
            ...(fit === "ripple" && compareRational(delta, zero) !== 0
              ? { restoredTracks: snapshotTracks, restoredMarkers: snapshotMarkers }
              : {}),
          },
          reason: `Undo replace_shot on "${op.clipId}"`,
        },
      };
    }

    case "attach_dub_track": {
      const lang = op.language.trim();
      const langSlug = lang.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "dub";
      const trackKind: "voiceover" | "audio" = op.kind === "audio" ? "audio" : "voiceover";
      const existingAudioCount = ir.tracks.filter(
        (t) => t.kind === "audio" || t.kind === "voiceover" || t.kind === "bgm"
      ).length;
      const trackId =
        op.trackId?.trim() ||
        (() => {
          let candidate = `dub-${langSlug}`;
          let n = 2;
          while (ir.tracks.some((t) => t.id === candidate)) {
            candidate = `dub-${langSlug}-${n++}`;
          }
          return candidate;
        })();

      const replacedIdx = ir.tracks.findIndex((t) => t.id === trackId);
      const replacedTrack = replacedIdx >= 0 ? structuredClone(ir.tracks[replacedIdx]!) : undefined;
      const restoredTracks: TimelineTrack[] = [];
      const addedAssetIds: string[] = [];

      const channels = op.channels ?? 1;
      const channelLayout = op.channelLayout ?? (channels >= 6 ? "5.1" : channels === 2 ? "stereo" : "mono");
      const sampleRate = op.sampleRate ?? ir.audioSampleRate ?? 48000;
      const trackVolumeDb = typeof op.volumeDb === "number" ? op.volumeDb : 0;

      // Optional original voiceover mute / ducking (recorded for exact undo)
      if (op.muteOriginalVoiceover || typeof op.duckOriginalDb === "number") {
        for (const existing of ir.tracks) {
          if (existing.id === trackId) continue;
          if (existing.kind === "voiceover" || existing.kind === "audio") {
            restoredTracks.push(structuredClone(existing));
            if (op.muteOriginalVoiceover && existing.kind === "voiceover") {
              existing.muted = true;
            }
            if (typeof op.duckOriginalDb === "number") {
              for (const c of existing.clips) {
                c.volumeDb = Math.max(-96, Math.round((c.volumeDb + op.duckOriginalDb) * 100) / 100);
              }
            }
          }
        }
      }

      const dubClips: TimelineClip[] = [];
      const timelineDur = computeTimelineDuration(ir);

      if (Array.isArray(op.segments) && op.segments.length > 0) {
        for (let si = 0; si < op.segments.length; si++) {
          const seg = op.segments[si]!;
          const segPath = (seg.sourcePath ?? seg.mediaPath ?? op.sourcePath ?? op.mediaPath ?? "").trim();
          const tlIn =
            typeof seg.timelineInFrame === "number"
              ? fromFrames(seg.timelineInFrame, fps)
              : typeof seg.startTimecode === "string" && seg.startTimecode.trim()
                ? parseTimecode(seg.startTimecode, fps)
                : typeof seg.startSec === "number"
                  ? fromSeconds(seg.startSec, fps)
                  : zero;
          const tlOut =
            typeof seg.timelineOutFrame === "number"
              ? fromFrames(seg.timelineOutFrame, fps)
              : typeof seg.endTimecode === "string" && seg.endTimecode.trim()
                ? parseTimecode(seg.endTimecode, fps)
                : typeof seg.endSec === "number"
                  ? fromSeconds(seg.endSec, fps)
                  : addRational(tlIn, fromFrames(Math.max(1, toFrames(timelineDur, fps)), fps));

          if (compareRational(tlOut, tlIn) <= 0) {
            throw new Error(`attach_dub_track segment #${si} must have end > start.`);
          }
          const segDur = subRational(tlOut, tlIn);
          const srcIn =
            typeof seg.sourceInFrame === "number"
              ? fromFrames(seg.sourceInFrame, fps)
              : typeof seg.sourceInSec === "number"
                ? fromSeconds(seg.sourceInSec, fps)
                : zero;
          const srcOut =
            typeof seg.sourceOutFrame === "number"
              ? fromFrames(seg.sourceOutFrame, fps)
              : typeof seg.sourceOutSec === "number"
                ? fromSeconds(seg.sourceOutSec, fps)
                : addRational(srcIn, segDur);

          let assetId: string | undefined;
          let reelName: string | undefined;
          if (segPath) {
            const ensured = ensureAssetForPath(ir, segPath, "audio", maxRational(srcOut, segDur), {
              name: seg.name || basename(segPath),
              sampleRate,
            });
            assetId = ensured.asset.id;
            reelName = ensured.asset.reelName;
            if (ensured.created) addedAssetIds.push(ensured.asset.id);
          }

          dubClips.push({
            id: seg.id?.trim() || `${trackId}-seg-${si + 1}`,
            name: seg.name?.trim() || `Dub ${lang} #${si + 1}`,
            assetId,
            sourcePath: segPath || undefined,
            reelName,
            sourceIn: srcIn,
            sourceOut: srcOut,
            timelineIn: tlIn,
            timelineOut: tlOut,
            speed: typeof seg.speed === "number" && seg.speed > 0 ? seg.speed : 1,
            volumeDb: typeof seg.volumeDb === "number" ? seg.volumeDb : trackVolumeDb,
            opacity: 1,
            enabled: !op.muted,
            metadata: {
              dub: {
                language: lang,
                channels,
                channelLayout,
                sampleRate,
                ...(seg.dialogueId ? { dialogueId: seg.dialogueId } : {}),
                ...(seg.speaker ? { speaker: seg.speaker } : {}),
              },
            },
          });
        }
      } else {
        const singlePath = (op.sourcePath ?? op.mediaPath ?? "").trim();
        const startTime =
          typeof op.startFrame === "number"
            ? fromFrames(op.startFrame, fps)
            : typeof op.startTimecode === "string" && op.startTimecode.trim()
              ? parseTimecode(op.startTimecode, fps)
              : typeof op.startSec === "number"
                ? fromSeconds(op.startSec, fps)
                : zero;
        const dur =
          typeof op.durationFrames === "number"
            ? fromFrames(op.durationFrames, fps)
            : typeof op.durationSec === "number"
              ? fromSeconds(op.durationSec, fps)
              : compareRational(timelineDur, startTime) > 0
                ? subRational(timelineDur, startTime)
                : fromFrames(Math.max(1, toFrames(timelineDur, fps) || 1), fps);

        const endTime = addRational(startTime, dur);
        const ensured = ensureAssetForPath(ir, singlePath, "audio", dur, {
          name: op.name || basename(singlePath) || `Dub (${lang})`,
          sampleRate,
        });
        if (ensured.created) addedAssetIds.push(ensured.asset.id);

        dubClips.push({
          id: `${trackId}-clip-1`,
          name: op.name?.trim() || `Dub (${lang})`,
          assetId: ensured.asset.id,
          sourcePath: singlePath,
          reelName: ensured.asset.reelName,
          sourceIn: zero,
          sourceOut: dur,
          timelineIn: startTime,
          timelineOut: endTime,
          speed: 1,
          volumeDb: trackVolumeDb,
          opacity: 1,
          enabled: !op.muted,
          metadata: {
            dub: {
              language: lang,
              channels,
              channelLayout,
              sampleRate,
              ...(op.startTimecode ? { startTimecode: op.startTimecode } : {}),
            },
          },
        });
      }

      const newTrack: TimelineTrack = {
        id: trackId,
        name: op.name?.trim() || `Dub · ${lang}`,
        kind: trackKind,
        index: replacedTrack ? replacedTrack.index : existingAudioCount,
        muted: Boolean(op.muted),
        volumeDb: trackVolumeDb,
        clips: dubClips,
        metadata: {
          dub: {
            language: lang,
            channels,
            channelLayout,
            sampleRate,
            ...(op.startTimecode ? { startTimecode: op.startTimecode } : {}),
            ...(op.metadata ?? {}),
          },
        },
      };

      if (replacedIdx >= 0) {
        ir.tracks[replacedIdx] = newTrack;
      } else {
        ir.tracks.push(newTrack);
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      return {
        report: {
          index,
          op: "attach_dub_track",
          summary: `Attached ${lang} dub track "${newTrack.name}" (${dubClips.length} clip(s), ${channels}ch ${channelLayout} @ ${sampleRate}Hz)`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds: dubClips.map((c) => c.id),
          affectedTrackIds: [trackId, ...restoredTracks.map((t) => t.id)],
        },
        inverseOp: {
          op: "remove_track",
          trackId,
          ...(addedAssetIds.length > 0 ? { addedAssetIds } : {}),
          ...(restoredTracks.length > 0 ? { restoredTracks } : {}),
          ...(replacedTrack ? { replacedTrack } : {}),
          reason: `Undo attach_dub_track "${trackId}" (${lang})`,
        },
      };
    }

    case "apply_qc_fix": {
      const rawFindings = extractQcFindings(op);
      const resolved = rawFindings
        .map((f) => ({ raw: f, spec: resolveQcInterval(ir, f) }))
        .filter((item): item is { raw: QcFindingInput; spec: NonNullable<ReturnType<typeof resolveQcInterval>> } =>
          Boolean(item.spec)
        );

      if (resolved.length === 0) {
        throw new Error(
          "apply_qc_fix found no actionable frame intervals in the supplied video-qc finding(s)."
        );
      }

      // Sort ascending to merge overlapping intervals, then apply descending (tail-to-head) so coordinates never shift.
      resolved.sort((a, b) => a.spec.startFrame - b.spec.startFrame || a.spec.endFrame - b.spec.endFrame);
      const merged: Array<{
        qcId?: string;
        qcType: string;
        clipId?: string;
        startFrame: number;
        endFrame: number;
        action: "ripple_delete" | "trim-in-place";
      }> = [];

      for (const item of resolved) {
        const chosenAction: "ripple_delete" | "trim-in-place" =
          op.strategy === "trim-in-place"
            ? "trim-in-place"
            : op.strategy === "ripple"
              ? "ripple_delete"
              : item.spec.preferredAction;
        const prev = merged[merged.length - 1];
        if (prev && prev.action === chosenAction && item.spec.startFrame <= prev.endFrame) {
          prev.endFrame = Math.max(prev.endFrame, item.spec.endFrame);
          if (!prev.qcType.includes(item.spec.qcType)) {
            prev.qcType = `${prev.qcType}+${item.spec.qcType}`;
          }
        } else {
          merged.push({
            qcId: item.raw.id,
            qcType: item.spec.qcType,
            clipId: item.spec.clipId,
            startFrame: item.spec.startFrame,
            endFrame: item.spec.endFrame,
            action: chosenAction,
          });
        }
      }

      const snapshotTracks = structuredClone(ir.tracks);
      const snapshotMarkers = structuredClone(ir.markers);
      const affectedClipIds = new Set<string>();
      const affectedTrackIds = new Set<string>();
      const translatedFixes: TranslatedQcFix[] = [];

      // Apply strictly descending (from timeline tail to head) so earlier frame boundaries stay exact.
      const descending = [...merged].sort((a, b) => b.startFrame - a.startFrame);
      for (const fix of descending) {
        const delStart = fromFrames(fix.startFrame, fps);
        const delEnd = fromFrames(fix.endFrame, fps);
        const framesRemoved = fix.endFrame - fix.startFrame;

        if (fix.action === "ripple_delete") {
          const res = executeRippleDeleteInterval(ir, delStart, delEnd, {
            tracks: op.tracks,
            rippleMarkers: true,
          });
          for (const cid of res.affectedClipIds) affectedClipIds.add(cid);
          for (const tid of res.affectedTrackIds) affectedTrackIds.add(tid);
        } else {
          // trim-in-place: trim overlapping clips without moving downstream clips.
          const trackFilter = op.tracks && op.tracks.length > 0 ? new Set<TrackKind>(op.tracks) : null;
          for (const track of ir.tracks) {
            if (trackFilter && !trackFilter.has(track.kind)) continue;
            const isSubtitle = track.kind === "subtitle";
            const nextClips: TimelineClip[] = [];
            for (const clip of track.clips) {
              const cIn = clip.timelineIn;
              const cOut = clip.timelineOut;
              if (compareRational(cOut, delStart) <= 0 || compareRational(cIn, delEnd) >= 0) {
                nextClips.push(clip);
              } else if (compareRational(cIn, delStart) >= 0 && compareRational(cOut, delEnd) <= 0) {
                affectedClipIds.add(clip.id);
                affectedTrackIds.add(track.id);
              } else if (compareRational(cIn, delStart) < 0 && compareRational(cOut, delEnd) <= 0) {
                const keptDur = subRational(delStart, cIn);
                nextClips.push(
                  trimClipWindowExact(clip, isSubtitle, fps, {
                    newTimelineIn: cIn,
                    newTimelineOut: delStart,
                    relStartInOrig: zero,
                    relEndInOrig: keptDur,
                    keepLeftEdges: true,
                    keepRightEdges: false,
                  })
                );
                affectedClipIds.add(clip.id);
                affectedTrackIds.add(track.id);
              } else if (compareRational(cIn, delStart) >= 0 && compareRational(cOut, delEnd) > 0) {
                const origDur = subRational(cOut, cIn);
                const skip = subRational(delEnd, cIn);
                nextClips.push(
                  trimClipWindowExact(clip, isSubtitle, fps, {
                    newTimelineIn: delEnd,
                    newTimelineOut: cOut,
                    relStartInOrig: skip,
                    relEndInOrig: origDur,
                    keepLeftEdges: false,
                    keepRightEdges: true,
                  })
                );
                affectedClipIds.add(clip.id);
                affectedTrackIds.add(track.id);
              } else {
                const origDur = subRational(cOut, cIn);
                const leftDur = subRational(delStart, cIn);
                const rightSkip = subRational(delEnd, cIn);
                nextClips.push(
                  trimClipWindowExact(clip, isSubtitle, fps, {
                    idSuffix: "-L",
                    newTimelineIn: cIn,
                    newTimelineOut: delStart,
                    relStartInOrig: zero,
                    relEndInOrig: leftDur,
                    keepLeftEdges: true,
                    keepRightEdges: false,
                  }),
                  trimClipWindowExact(clip, isSubtitle, fps, {
                    idSuffix: "-R",
                    newTimelineIn: delEnd,
                    newTimelineOut: cOut,
                    relStartInOrig: rightSkip,
                    relEndInOrig: origDur,
                    keepLeftEdges: false,
                    keepRightEdges: true,
                  })
                );
                affectedClipIds.add(clip.id);
                affectedTrackIds.add(track.id);
              }
            }
            track.clips = nextClips;
          }
        }

        if (op.addAuditMarkers) {
          ir.markers.push({
            id: `qc-fix-${fix.startFrame}-${fix.endFrame}`,
            name: `QC Fix · ${fix.qcType}`,
            note: `Auto-trimmed ${framesRemoved}f [${fix.startFrame}–${fix.endFrame}f) via ${fix.action}`,
            time: minRational(delStart, computeTimelineDuration(ir)),
            color: "green",
            origin: "cutbridge-downgrade",
          });
        }

        translatedFixes.push({
          ...(fix.qcId ? { qcId: fix.qcId } : {}),
          qcType: fix.qcType,
          ...(fix.clipId ? { clipId: fix.clipId } : {}),
          startFrame: fix.startFrame,
          endFrame: fix.endFrame,
          framesRemoved,
          action: fix.action,
        });
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      const totalTrimmed = translatedFixes.reduce((acc, x) => acc + x.framesRemoved, 0);
      return {
        report: {
          index,
          op: "apply_qc_fix",
          summary: `Translated ${translatedFixes.length} video-qc fix(es), removed ${totalTrimmed}f (${beforeFrames}f → ${afterFrames}f)`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds: [...affectedClipIds],
          affectedTrackIds: [...affectedTrackIds],
          translatedFixes,
        },
        inverseOp: {
          op: "restore_ripple_region",
          startFrame: merged[0]?.startFrame ?? 0,
          endFrame: merged[merged.length - 1]?.endFrame ?? 0,
          tracks: snapshotTracks,
          markers: snapshotMarkers,
          reason: `Undo apply_qc_fix (${translatedFixes.length} fix(es))`,
        },
      };
    }

    case "merge_split": {
      const affectedClipIds: string[] = [];
      const affectedTrackIds: string[] = [];
      const redoInfo: Array<{ trackId: string; cutFrame: number; clipId: string; leftClipId: string; rightClipId: string }> = [];

      for (const s of op.splits) {
        const track = ir.tracks.find((t) => t.id === s.trackId);
        if (!track) {
          throw new Error(`merge_split failed: track "${s.trackId}" not found.`);
        }
        const leftIdx = track.clips.findIndex((c) => c.id === s.leftClipId);
        const rightIdx = track.clips.findIndex((c) => c.id === s.rightClipId);
        if (leftIdx === -1 || rightIdx === -1) {
          throw new Error(
            `merge_split failed: split pieces "${s.leftClipId}" / "${s.rightClipId}" not found on track "${s.trackId}".`
          );
        }
        const cutFrame = toFrames(track.clips[leftIdx]!.timelineOut, fps);
        const minIdx = Math.min(leftIdx, rightIdx);
        const maxIdx = Math.max(leftIdx, rightIdx);
        track.clips.splice(maxIdx, 1);
        track.clips.splice(minIdx, 1, structuredClone(s.originalClip));
        affectedClipIds.push(s.originalClip.id);
        if (!affectedTrackIds.includes(track.id)) affectedTrackIds.push(track.id);
        redoInfo.push({
          trackId: track.id,
          cutFrame,
          clipId: s.originalClip.id,
          leftClipId: s.leftClipId,
          rightClipId: s.rightClipId,
        });
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      const firstRedo = redoInfo[0]!;
      return {
        report: {
          index,
          op: "merge_split",
          summary: `Merged ${op.splits.length} split clip pair(s) back to original state`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds,
          affectedTrackIds,
        },
        inverseOp:
          redoInfo.length === 1
            ? {
                op: "split_at",
                frame: firstRedo.cutFrame,
                clipId: firstRedo.clipId,
                trackId: firstRedo.trackId,
                leftClipId: firstRedo.leftClipId,
                rightClipId: firstRedo.rightClipId,
                reason: `Redo split_at frame ${firstRedo.cutFrame}`,
              }
            : {
                op: "split_at",
                frame: firstRedo.cutFrame,
                reason: `Redo split_at frame ${firstRedo.cutFrame}`,
              },
      };
    }

    case "restore_ripple_region": {
      const prevTracks = structuredClone(ir.tracks);
      const prevMarkers = structuredClone(ir.markers);
      const prevAssets = structuredClone(ir.assets);

      ir.tracks = structuredClone(op.tracks);
      ir.markers = structuredClone(op.markers);
      if (op.assets) {
        ir.assets = structuredClone(op.assets);
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      return {
        report: {
          index,
          op: "restore_ripple_region",
          summary: `Restored timeline region (${beforeFrames}f → ${afterFrames}f)`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds: flattenTrackClips(ir).map((x) => x.clip.id),
          affectedTrackIds: ir.tracks.map((t) => t.id),
        },
        inverseOp: {
          op: "restore_ripple_region",
          startFrame: op.startFrame,
          endFrame: op.endFrame,
          tracks: prevTracks,
          markers: prevMarkers,
          assets: prevAssets,
          reason: "Redo region edit",
        },
      };
    }

    case "remove_track": {
      const idx = ir.tracks.findIndex((t) => t.id === op.trackId);
      if (idx === -1) {
        throw new Error(`remove_track failed: track "${op.trackId}" not found.`);
      }
      const prevTracks = structuredClone(ir.tracks);
      const prevMarkers = structuredClone(ir.markers);
      const prevAssets = structuredClone(ir.assets);

      if (op.replacedTrack) {
        ir.tracks[idx] = structuredClone(op.replacedTrack);
      } else {
        ir.tracks.splice(idx, 1);
      }

      if (op.restoredTracks && op.restoredTracks.length > 0) {
        for (const rt of op.restoredTracks) {
          const ti = ir.tracks.findIndex((t) => t.id === rt.id);
          if (ti >= 0) ir.tracks[ti] = structuredClone(rt);
        }
      }

      if (op.addedAssetIds && op.addedAssetIds.length > 0) {
        const drop = new Set(op.addedAssetIds);
        ir.assets = ir.assets.filter((a) => !drop.has(a.id));
      }

      const afterFrames = toFrames(computeTimelineDuration(ir), fps);
      return {
        report: {
          index,
          op: "remove_track",
          summary: `Removed track "${op.trackId}" and restored prior audio/asset state`,
          beforeFrames,
          afterFrames,
          frameDelta: afterFrames - beforeFrames,
          affectedClipIds: [],
          affectedTrackIds: [op.trackId],
        },
        inverseOp: {
          op: "restore_ripple_region",
          tracks: prevTracks,
          markers: prevMarkers,
          assets: prevAssets,
          reason: `Redo attach_dub_track "${op.trackId}"`,
        },
      };
    }
  }
}

function runPatchInternal(
  sourceIr: TimelineIR,
  rawPatch: TimelinePatchV1 | unknown,
  dryRun: boolean,
  opts?: ApplyTimelinePatchOptions
): TimelinePatchResult {
  const patch = validateTimelinePatch(rawPatch);
  const working = cloneTimelineIR(sourceIr);
  const before = summarizeSnapshot(sourceIr);
  const patchId = patch.patchId?.trim() || `patch-${before.totalFrames}f-${patch.operations.length}ops`;

  const opReports: AppliedOperationReport[] = [];
  const inverseOps: TimelinePatchOperation[] = [];

  for (let i = 0; i < patch.operations.length; i++) {
    const op = patch.operations[i]!;
    const { report, inverseOp } = applySingleOperation(working, op, i);
    opReports.push(report);
    inverseOps.push(inverseOp);
  }

  const normalized = normalizeTimelineIR(working);
  const after = summarizeSnapshot(normalized);
  const targetFormat: TimelineFormat = opts?.targetFormat ?? sourceIr.sourceFormat;
  const output = encodeTimeline(normalized, targetFormat, { sourceTool: opts?.sourceTool });
  const diff = diffTimelines(sourceIr, normalized);

  const inversePatch: TimelinePatchV1 = {
    schema: TIMELINE_PATCH_SCHEMA,
    patchId: `${patchId}-undo`,
    inverseOf: patchId,
    description: `Inverse undo patch for ${patchId} (${patch.operations.length} op(s))`,
    source: "cutbridge@0.9.0",
    baseTimeline: {
      name: normalized.name,
      totalFrames: after.totalFrames,
      fps: {
        num: normalized.fps.num,
        den: normalized.fps.den,
        dropFrame: Boolean(normalized.fps.dropFrame),
      },
    },
    operations: inverseOps.reverse(),
  };

  return {
    schema: TIMELINE_PATCH_RESULT_SCHEMA,
    patchSchema: TIMELINE_PATCH_SCHEMA,
    patchId,
    dryRun,
    sourceFormat: sourceIr.sourceFormat,
    targetFormat,
    before,
    after,
    frameDelta: after.totalFrames - before.totalFrames,
    operations: opReports,
    diff,
    inversePatch,
    ir: normalized,
    output,
  };
}

/** Dry-run preview of a `cutbridge.timeline-patch.v1` patch (never writes to disk, never mutates input IR). */
export function previewTimelinePatch(
  sourceIr: TimelineIR,
  patch: TimelinePatchV1 | unknown,
  opts?: ApplyTimelinePatchOptions
): TimelinePatchResult {
  return runPatchInternal(sourceIr, patch, true, opts);
}

/** Apply a `cutbridge.timeline-patch.v1` patch non-destructively and return patched IR + exact `inversePatch`. */
export function applyTimelinePatch(
  sourceIr: TimelineIR,
  patch: TimelinePatchV1 | unknown,
  opts?: ApplyTimelinePatchOptions
): TimelinePatchResult {
  return runPatchInternal(sourceIr, patch, false, opts);
}

/** Format a crisp terminal report for `cutbridge patch`. */
export function formatPatchTerminal(
  res: TimelinePatchResult,
  writtenFiles: string[] = [],
  inversePath?: string,
  useColor = false
): string {
  const c = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const deltaSign = res.frameDelta >= 0 ? "+" : "";
  const lines = [
    `${res.dryRun ? c("33", "DRY-RUN") : c("32", "✓ PATCHED")} ${res.patchId} (${res.sourceFormat} → ${res.targetFormat})`,
    `  Frames:   ${res.before.totalFrames}f (${res.before.durationTimecode}) → ${res.after.totalFrames}f (${res.after.durationTimecode}) [${deltaSign}${res.frameDelta}f]`,
    `  Tracks:   ${res.before.trackCount} → ${res.after.trackCount} · Clips: ${res.before.clipCount} → ${res.after.clipCount} · Subtitles: ${res.before.subtitleCount} → ${res.after.subtitleCount}`,
    ...res.operations.map(
      (op) => `  [${op.index + 1}] ${op.op}: ${op.summary}`
    ),
    ...writtenFiles.map((f) => `  Output:   ${f}`),
    ...(inversePath ? [`  Undo:     ${inversePath}`] : []),
  ];
  return lines.join("\n");
}
