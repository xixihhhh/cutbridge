/**
 * Timeline Ripple Edit Engine (`cutbridge ripple <in> --at <sec> --delta <+sec|-sec> -o <out>`).
 *
 * Performs frame-accurate ripple insert (`delta > 0`) and ripple delete (`delta < 0`)
 * across video, overlay, audio, voiceover, BGM, subtitle, and marker tracks:
 * - Positive delta (`+sec`): inserts a gap at `--at`, keeping earlier clips untouched,
 *   shifting downstream clips/markers/subtitles cleanly by `+delta`, and splitting
 *   (or optionally extending) clips spanning `--at`.
 * - Negative delta (`-sec`): ripple-deletes the exact interval `[at, at + |delta|]`,
 *   dropping fully-covered clips/markers, trimming partially-overlapping clips,
 *   splitting fully-spanning clips cleanly into contiguous pieces, shifting downstream
 *   clips/markers/subtitles left by `-|delta|`, and guaranteeing all timestamps >= 0
 *   and all surviving clip durations > 0.
 */
import { keyframeSampler } from "./keyframes.js";
import {
  type AudioFade,
  type ClipKeyframe,
  type ClipKeyframes,
  type KeyframeChannel,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TrackKind,
  cloneTimelineIR,
  computeTimelineDuration,
  normalizeTimelineIR,
} from "./ir.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  fromFrames,
  fromSeconds,
  maxRational,
  minRational,
  scaleRational,
  snapToFrame,
  subRational,
  toSeconds,
  zeroTime,
} from "./rational.js";

export type RippleSpanningMode = "split" | "extend";

export interface RippleOptions {
  /** Ripple edit timestamp in seconds (must be >= 0). */
  atSec: number;
  /** Signed ripple delta in seconds (> 0 inserts gap; < 0 ripple-deletes [atSec, atSec + |deltaSec|]). */
  deltaSec: number;
  /** How to treat clips strictly spanning `atSec` on gap insert (`deltaSec > 0`). Default: `"split"`. */
  spanningMode?: RippleSpanningMode;
  /** Optional subset of track kinds to ripple (defaults to all tracks). */
  tracks?: TrackKind[];
}

export interface RippleStats {
  atSec: number;
  deltaSec: number;
  operation: "insert-gap" | "ripple-delete" | "noop";
  durationBeforeSec: number;
  durationAfterSec: number;
  durationDeltaSec: number;
  tracksAffected: number;
  clipsUntouched: number;
  clipsShifted: number;
  clipsSplit: number;
  clipsTrimmed: number;
  clipsDeleted: number;
  subtitlesAffected: number;
  markersShifted: number;
  markersDeleted: number;
  warnings?: string[];
}

export interface RippleResult {
  ir: TimelineIR;
  stats: RippleStats;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function sourceSpanForTimelineDur(
  tlDur: RationalTime,
  speed: number,
  fps: FrameRate
): RationalTime {
  const safeSpeed = speed > 0 ? speed : 1;
  if (Math.abs(safeSpeed - 1) < 0.0001) return tlDur;
  return snapToFrame(scaleRational(tlDur, safeSpeed), fps);
}

function sliceKeyframes(
  kf: ClipKeyframes | undefined,
  windowStart: RationalTime,
  windowEnd: RationalTime,
  fps: FrameRate,
  clip: TimelineClip,
  warnings: Set<string>
): ClipKeyframes | undefined {
  if (!kf) return undefined;
  const zero = zeroTime(fps.num);
  const out: ClipKeyframes = {};
  let hasAny = false;

  for (const [channel, points] of Object.entries(kf) as Array<[KeyframeChannel, ClipKeyframe[] | undefined]>) {
    if (!Array.isArray(points) || points.length === 0) continue;
    const kept: ClipKeyframe[] = [];
    for (const pt of points) {
      if (compareRational(pt.offset, windowStart) >= 0 && compareRational(pt.offset, windowEnd) <= 0) {
        const shifted = subRational(pt.offset, windowStart);
        kept.push({
          ...pt,
          offset: compareRational(shifted, zero) < 0 ? zero : shifted,
        });
      }
    }
    // Include the value on both sides of an edit, even if no original key
    // lands in the retained window. Never duplicate an authored endpoint.
    const sample = keyframeSampler(points, 0);
    const duration = subRational(clip.timelineOut, clip.timelineIn);
    for (const edge of [windowStart, windowEnd]) {
      if (compareRational(edge, zero) <= 0 || compareRational(edge, duration) >= 0 ||
          points.some((pt) => compareRational(pt.offset, edge) === 0)) continue;
      const { value, interpolation, approximate } = sample(edge);
      if (approximate) warnings.add(`${clip.id} ${channel} at ${toSeconds(edge)}s: ${interpolation} curve sampled linearly because handles are unavailable.`);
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

function sliceClipMarkers(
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
      kept.push({
        ...m,
        time: compareRational(shifted, zero) < 0 ? zero : shifted,
      });
    }
  }
  return kept.length > 0 ? kept : undefined;
}

function clampFadeForLeftPiece(fade: AudioFade | undefined, keptDur: RationalTime): AudioFade | undefined {
  if (!fade?.fadeIn) return undefined;
  const clamped = minRational(fade.fadeIn, keptDur);
  return compareRational(clamped, zeroTime(1)) > 0 ? { fadeIn: clamped } : undefined;
}

function clampFadeForRightPiece(fade: AudioFade | undefined, keptDur: RationalTime): AudioFade | undefined {
  if (!fade?.fadeOut) return undefined;
  const clamped = minRational(fade.fadeOut, keptDur);
  return compareRational(clamped, zeroTime(1)) > 0 ? { fadeOut: clamped } : undefined;
}

function makeSubClip(
  warnings: Set<string>,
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
  const newDur = subRational(params.newTimelineOut, params.newTimelineIn);
  const speed = clip.speed > 0 ? clip.speed : 1;

  let speedPoints = clip.speedPoints;
  let srcOffsetStart = sourceSpanForTimelineDur(params.relStartInOrig, speed, fps);
  let srcOffsetEnd = sourceSpanForTimelineDur(params.relEndInOrig, speed, fps);
  if (speedPoints?.length) {
    const map = speedPoints.map((pt) => ({ offset: pt.timelineOffset, value: toSeconds(pt.sourceOffset) }));
    const duration = subRational(clip.timelineOut, clip.timelineIn);
    if (!map.some((p) => compareRational(p.offset, zero) === 0)) map.push({ offset: zero, value: 0 });
    if (!map.some((p) => compareRational(p.offset, duration) === 0)) {
      map.push({ offset: duration, value: toSeconds(subRational(clip.sourceOut, clip.sourceIn)) });
    }
    const sample = keyframeSampler(map, 0);
    srcOffsetStart = fromSeconds(sample(params.relStartInOrig).value);
    srcOffsetEnd = fromSeconds(sample(params.relEndInOrig).value);
    speedPoints = [
      { timelineOffset: zero, sourceOffset: zero },
      ...speedPoints.filter((pt) => compareRational(pt.timelineOffset, params.relStartInOrig) > 0 &&
        compareRational(pt.timelineOffset, params.relEndInOrig) < 0).map((pt) => ({
          timelineOffset: subRational(pt.timelineOffset, params.relStartInOrig),
          sourceOffset: subRational(pt.sourceOffset, srcOffsetStart),
        })),
      { timelineOffset: newDur, sourceOffset: subRational(srcOffsetEnd, srcOffsetStart) },
    ];
  }

  let newSourceIn: RationalTime;
  let newSourceOut: RationalTime;

  if (isSubtitle) {
    newSourceIn = zero;
    newSourceOut = newDur;
  } else {
    newSourceIn = params.keepLeftEdges
      ? clip.sourceIn
      : minRational(addRational(clip.sourceIn, srcOffsetStart), maxRational(clip.sourceIn, subRational(clip.sourceOut, oneFrame)));
    newSourceOut = params.keepRightEdges
      ? clip.sourceOut
      : minRational(clip.sourceOut, maxRational(addRational(newSourceIn, oneFrame), addRational(clip.sourceIn, srcOffsetEnd)));
    if (compareRational(newSourceOut, newSourceIn) <= 0) {
      newSourceOut = addRational(newSourceIn, oneFrame);
    }
  }

  let audioFade: AudioFade | undefined;
  if (params.keepLeftEdges && params.keepRightEdges) {
    audioFade = clip.audioFade ? { ...clip.audioFade } : undefined;
  } else if (params.keepLeftEdges) {
    audioFade = clampFadeForLeftPiece(clip.audioFade, newDur);
  } else if (params.keepRightEdges) {
    audioFade = clampFadeForRightPiece(clip.audioFade, newDur);
  }

  const nextKf = sliceKeyframes(clip.keyframes, params.relStartInOrig, params.relEndInOrig, fps, clip, warnings);
  const nextClipMarkers = sliceClipMarkers(clip.markers, params.relStartInOrig, params.relEndInOrig, fps);

  return {
    ...clip,
    id: params.idSuffix ? `${clip.id}${params.idSuffix}` : clip.id,
    timelineIn: params.newTimelineIn,
    timelineOut: params.newTimelineOut,
    sourceIn: newSourceIn,
    sourceOut: newSourceOut,
    keyframes: nextKf,
    speedPoints,
    audioFade,
    transitionIn: params.keepLeftEdges ? clip.transitionIn : undefined,
    transitionOut: params.keepRightEdges ? clip.transitionOut : undefined,
    markers: nextClipMarkers,
  };
}

/**
 * Perform a frame-accurate ripple insert (`deltaSec > 0`) or ripple delete (`deltaSec < 0`)
 * across video, overlay, audio, voiceover, BGM, subtitle, and marker tracks.
 */
export function rippleTimeline(sourceIr: TimelineIR, opts: RippleOptions): RippleResult {
  if (!Number.isFinite(opts.atSec) || opts.atSec < 0) {
    throw new Error(`Ripple position --at must be a finite number >= 0, got: ${opts.atSec}`);
  }
  if (!Number.isFinite(opts.deltaSec)) {
    throw new Error(`Ripple --delta must be a finite number of seconds, got: ${opts.deltaSec}`);
  }
  const spanningMode: RippleSpanningMode = opts.spanningMode ?? "split";
  if (spanningMode !== "split" && spanningMode !== "extend") {
    throw new Error(`Invalid spanningMode "${spanningMode}". Expected "split" or "extend".`);
  }

  const out = cloneTimelineIR(sourceIr);
  const warnings = new Set<string>();
  const fps = out.fps;
  const zero = zeroTime(fps.num);
  const oneFrame = fromFrames(1, fps);
  const durationBefore = computeTimelineDuration(sourceIr);

  const atTime = fromSeconds(opts.atSec, fps);
  const absDeltaRaw = fromSeconds(Math.abs(opts.deltaSec), fps);
  const absDelta =
    opts.deltaSec === 0
      ? zero
      : compareRational(absDeltaRaw, zero) > 0
        ? absDeltaRaw
        : oneFrame;

  const trackFilter = opts.tracks && opts.tracks.length > 0 ? new Set<TrackKind>(opts.tracks) : null;

  let tracksAffected = 0;
  let clipsUntouched = 0;
  let clipsShifted = 0;
  let clipsSplit = 0;
  let clipsTrimmed = 0;
  let clipsDeleted = 0;
  let subtitlesAffected = 0;
  let markersShifted = 0;
  let markersDeleted = 0;

  if (opts.deltaSec === 0) {
    for (const t of out.tracks) {
      clipsUntouched += t.clips.length;
    }
    const durSec = round3(toSeconds(durationBefore));
    return {
      ir: normalizeTimelineIR(out),
      stats: {
        atSec: round3(toSeconds(atTime)),
        deltaSec: 0,
        operation: "noop",
        durationBeforeSec: durSec,
        durationAfterSec: durSec,
        durationDeltaSec: 0,
        tracksAffected: 0,
        clipsUntouched,
        clipsShifted: 0,
        clipsSplit: 0,
        clipsTrimmed: 0,
        clipsDeleted: 0,
        subtitlesAffected: 0,
        markersShifted: 0,
        markersDeleted: 0,
      },
    };
  }

  const isInsert = opts.deltaSec > 0;

  if (isInsert) {
    // ── Positive Delta: Insert Gap of +absDelta at `atTime` ───────────────────
    for (const track of out.tracks) {
      if (trackFilter && !trackFilter.has(track.kind)) {
        clipsUntouched += track.clips.length;
        continue;
      }
      const isSubtitle = track.kind === "subtitle";
      const nextClips: TimelineClip[] = [];
      let trackChanged = false;

      for (const clip of track.clips) {
        if (compareRational(clip.timelineOut, atTime) <= 0) {
          // Strictly before or ending right at `atTime` -> untouched
          nextClips.push(clip);
          clipsUntouched++;
        } else if (compareRational(clip.timelineIn, atTime) >= 0) {
          // Starts at or after `atTime` -> shift right by +absDelta
          nextClips.push({
            ...clip,
            timelineIn: addRational(clip.timelineIn, absDelta),
            timelineOut: addRational(clip.timelineOut, absDelta),
          });
          clipsShifted++;
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        } else {
          // Strictly spans `atTime`: clip.timelineIn < atTime < clip.timelineOut
          const origDur = subRational(clip.timelineOut, clip.timelineIn);
          const leftDur = subRational(atTime, clip.timelineIn);

          if (spanningMode === "extend") {
            const newOut = addRational(clip.timelineOut, absDelta);
            const extendedSrcOut = isSubtitle
              ? addRational(origDur, absDelta)
              : addRational(clip.sourceOut, sourceSpanForTimelineDur(absDelta, clip.speed, fps));
            // Shift any keyframes past `leftDur` right by +absDelta
            let nextKf = clip.keyframes;
            if (nextKf) {
              const updated: ClipKeyframes = {};
              for (const [ch, pts] of Object.entries(nextKf) as Array<[KeyframeChannel, ClipKeyframe[] | undefined]>) {
                if (!pts) continue;
                updated[ch] = pts.map((pt) =>
                  compareRational(pt.offset, leftDur) >= 0
                    ? { ...pt, offset: addRational(pt.offset, absDelta) }
                    : pt
                );
              }
              nextKf = updated;
            }
            nextClips.push({
              ...clip,
              timelineOut: newOut,
              sourceOut: extendedSrcOut,
              keyframes: nextKf,
            });
            clipsTrimmed++;
          } else {
            // Default `"split"`: cleanly razor-split at `atTime` and insert gap between halves
            const leftPiece = makeSubClip(warnings, clip, isSubtitle, fps, {
              idSuffix: "-L",
              newTimelineIn: clip.timelineIn,
              newTimelineOut: atTime,
              relStartInOrig: zero,
              relEndInOrig: leftDur,
              keepLeftEdges: true,
              keepRightEdges: false,
            });
            const rightPiece = makeSubClip(warnings, clip, isSubtitle, fps, {
              idSuffix: "-R",
              newTimelineIn: addRational(atTime, absDelta),
              newTimelineOut: addRational(clip.timelineOut, absDelta),
              relStartInOrig: leftDur,
              relEndInOrig: origDur,
              keepLeftEdges: false,
              keepRightEdges: true,
            });
            nextClips.push(leftPiece, rightPiece);
            clipsSplit++;
          }
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        }
      }

      track.clips = nextClips;
      if (trackChanged) tracksAffected++;
    }

    // Timeline markers: markers at or after `atTime` shift right by +absDelta
    for (const m of out.markers) {
      if (compareRational(m.time, atTime) >= 0) {
        m.time = addRational(m.time, absDelta);
        markersShifted++;
      }
    }
  } else {
    // ── Negative Delta: Ripple Delete [delStart, delEnd] ─────────────────────
    const delStart = atTime;
    const delEnd = addRational(delStart, absDelta);

    for (const track of out.tracks) {
      if (trackFilter && !trackFilter.has(track.kind)) {
        clipsUntouched += track.clips.length;
        continue;
      }
      const isSubtitle = track.kind === "subtitle";
      const nextClips: TimelineClip[] = [];
      let trackChanged = false;

      for (const clip of track.clips) {
        const cIn = clip.timelineIn;
        const cOut = clip.timelineOut;
        const origDur = subRational(cOut, cIn);

        if (compareRational(cOut, delStart) <= 0) {
          // Case 1: Strictly before or touching left boundary -> untouched
          nextClips.push(clip);
          clipsUntouched++;
        } else if (compareRational(cIn, delEnd) >= 0) {
          // Case 2: Strictly after or touching right boundary -> shift left by -absDelta
          const newIn = maxRational(zero, subRational(cIn, absDelta));
          const newOut = addRational(newIn, origDur);
          nextClips.push({
            ...clip,
            timelineIn: newIn,
            timelineOut: newOut,
          });
          clipsShifted++;
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        } else if (compareRational(cIn, delStart) >= 0 && compareRational(cOut, delEnd) <= 0) {
          // Case 3: Fully covered inside [delStart, delEnd] -> delete completely
          clipsDeleted++;
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        } else if (compareRational(cIn, delStart) < 0 && compareRational(cOut, delEnd) <= 0) {
          // Case 4: Left-overlapping (cIn < delStart < cOut <= delEnd) -> trim tail to delStart
          const keptDur = subRational(delStart, cIn);
          if (compareRational(keptDur, zero) > 0) {
            nextClips.push(
              makeSubClip(warnings, clip, isSubtitle, fps, {
                newTimelineIn: cIn,
                newTimelineOut: delStart,
                relStartInOrig: zero,
                relEndInOrig: keptDur,
                keepLeftEdges: true,
                keepRightEdges: false,
              })
            );
            clipsTrimmed++;
          } else {
            clipsDeleted++;
          }
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        } else if (compareRational(cIn, delStart) >= 0 && compareRational(cOut, delEnd) > 0) {
          // Case 5: Right-overlapping (delStart <= cIn < delEnd < cOut) -> trim head & shift to delStart
          const trimmedHead = subRational(delEnd, cIn);
          const keptDur = subRational(cOut, delEnd);
          if (compareRational(keptDur, zero) > 0) {
            nextClips.push(
              makeSubClip(warnings, clip, isSubtitle, fps, {
                newTimelineIn: delStart,
                newTimelineOut: addRational(delStart, keptDur),
                relStartInOrig: trimmedHead,
                relEndInOrig: origDur,
                keepLeftEdges: false,
                keepRightEdges: true,
              })
            );
            clipsTrimmed++;
          } else {
            clipsDeleted++;
          }
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        } else {
          // Case 6: Fully spanning (cIn < delStart && cOut > delEnd) -> excise middle & split contiguously at delStart
          const leftDur = subRational(delStart, cIn);
          const rightSkip = subRational(delEnd, cIn);
          const rightDur = subRational(cOut, delEnd);
          const leftPiece = makeSubClip(warnings, clip, isSubtitle, fps, {
            idSuffix: "-L",
            newTimelineIn: cIn,
            newTimelineOut: delStart,
            relStartInOrig: zero,
            relEndInOrig: leftDur,
            keepLeftEdges: true,
            keepRightEdges: false,
          });
          const rightPiece = makeSubClip(warnings, clip, isSubtitle, fps, {
            idSuffix: "-R",
            newTimelineIn: delStart,
            newTimelineOut: addRational(delStart, rightDur),
            relStartInOrig: rightSkip,
            relEndInOrig: origDur,
            keepLeftEdges: false,
            keepRightEdges: true,
          });
          nextClips.push(leftPiece, rightPiece);
          clipsSplit++;
          trackChanged = true;
          if (isSubtitle) subtitlesAffected++;
        }
      }

      track.clips = nextClips;
      if (trackChanged) tracksAffected++;
    }

    // Timeline markers:
    // - m.time < delStart: keep (trim ranged duration if it enters deleted zone)
    // - delStart <= m.time < delEnd: delete
    // - m.time >= delEnd: shift left by -absDelta
    const nextMarkers: TimelineMarker[] = [];
    for (const m of out.markers) {
      if (compareRational(m.time, delStart) < 0) {
        if (m.duration && compareRational(m.duration, zero) > 0) {
          const mEnd = addRational(m.time, m.duration);
          if (compareRational(mEnd, delStart) > 0) {
            const newEnd =
              compareRational(mEnd, delEnd) > 0
                ? subRational(mEnd, absDelta)
                : delStart;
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
        markersDeleted++;
      } else {
        nextMarkers.push({
          ...m,
          time: maxRational(zero, subRational(m.time, absDelta)),
        });
        markersShifted++;
      }
    }
    out.markers = nextMarkers;
  }

  for (const message of warnings) {
    (out.importWarnings ??= []).push({ category: "keyframes", feature: "Ripple curve approximation", message });
  }
  const normalized = normalizeTimelineIR(out);
  const durationAfter = computeTimelineDuration(normalized);
  const durBeforeSec = toSeconds(durationBefore);
  const durAfterSec = toSeconds(durationAfter);
  const signedEffectiveDelta = isInsert ? toSeconds(absDelta) : -toSeconds(absDelta);

  return {
    ir: normalized,
    stats: {
      atSec: round3(toSeconds(atTime)),
      deltaSec: round3(signedEffectiveDelta),
      operation: isInsert ? "insert-gap" : "ripple-delete",
      durationBeforeSec: round3(durBeforeSec),
      durationAfterSec: round3(durAfterSec),
      durationDeltaSec: round3(durAfterSec - durBeforeSec),
      tracksAffected,
      clipsUntouched,
      clipsShifted,
      clipsSplit,
      clipsTrimmed,
      clipsDeleted,
      subtitlesAffected,
      markersShifted,
      markersDeleted,
      ...(warnings.size ? { warnings: [...warnings] } : {}),
    },
  };
}

/** Format a crisp terminal summary for `cutbridge ripple`. */
export function formatRippleTerminal(
  res: RippleResult,
  targetFormat: string,
  writtenFiles: string[]
): string {
  const s = res.stats;
  const opLabel =
    s.operation === "insert-gap"
      ? `Inserted +${Math.abs(s.deltaSec).toFixed(3)}s gap at ${s.atSec.toFixed(3)}s`
      : s.operation === "ripple-delete"
        ? `Ripple-deleted ${Math.abs(s.deltaSec).toFixed(3)}s window [${s.atSec.toFixed(3)}s–${(s.atSec + Math.abs(s.deltaSec)).toFixed(3)}s]`
        : `No-op ripple (delta 0s at ${s.atSec.toFixed(3)}s)`;
  const lines = [
    `✓ ${opLabel} → ${targetFormat}`,
    `  Duration: ${s.durationBeforeSec.toFixed(3)}s → ${s.durationAfterSec.toFixed(3)}s (${s.durationDeltaSec >= 0 ? "+" : ""}${s.durationDeltaSec.toFixed(3)}s)`,
    `  Clips:    ${s.clipsUntouched} untouched · ${s.clipsShifted} shifted · ${s.clipsSplit} split · ${s.clipsTrimmed} trimmed · ${s.clipsDeleted} deleted`,
    `  Sync:     ${s.tracksAffected} track(s) · ${s.subtitlesAffected} subtitle(s) · ${s.markersShifted} marker(s) shifted, ${s.markersDeleted} deleted`,
    ...(s.warnings ?? []).map((warning) => `  Warning: ${warning}`),
    ...writtenFiles.map((f) => `  Output:   ${f}`),
  ];
  return lines.join("\n");
}
