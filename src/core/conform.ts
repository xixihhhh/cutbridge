/**
 * Exact Frame-Rate Conform Engine (`cutbridge conform <in> --fps <rate> -o <out>`).
 *
 * Re-times every clip start/duration/in/out, keyframe timestamp, speed point,
 * transition duration, audio fade, clip/timeline marker, subtitle cue,
 * and sequence start timecode across arbitrary frame rates
 * (23.976, 24, 25, 29.97, 30, 50, 59.94, 60, or rational FCPXML durations like
 * `1001/24000s`, `1001/30000s`, `1001/60000s`) using BigInt rational arithmetic
 * and absolute-boundary frame-grid quantization. Native media is left intact.
 */
import {
  type AudioFade,
  type ClipKeyframe,
  type ClipKeyframes,
  type KeyframeChannel,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  cloneTimelineIR,
  computeTimelineDuration,
  normalizeTimelineIR,
} from "./ir.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  formatFcpxmlFrameDuration,
  formatTimecode,
  frameRateToNumber,
  fromFrames,
  maxRational,
  minRational,
  parseFrameRateString,
  parseTimecode,
  snapToFrame,
  subRational,
  toSeconds,
  zeroTime,
} from "./rational.js";

export interface ConformOptions {
  /** Target frame rate (e.g. "24", "25", "29.97", "30", "50", "60", "23.976", "59.94", "1001/24000s", or FrameRate). */
  targetFps: string | FrameRate;
  /** Optional explicit SMPTE drop-frame override (valid for 29.97 / 59.94 fps). */
  dropFrame?: boolean;
  /** Reject instead of writing a result with excessive shift or broken sync. */
  strict?: boolean;
}

export interface ConformDriftDiagnostics {
  /** Total timeline duration before conform (seconds). */
  durationBeforeSec: number;
  /** Total timeline duration after conform (seconds). */
  durationAfterSec: number;
  /** Signed total duration difference (`after - before`) in milliseconds. */
  totalDurationDriftMs: number;
  /** This strategy keeps each cut at least one frame long, even on a coarser grid. */
  strategy: "preserve-cuts";
  withinHalfFrame: boolean;
  maxBoundaryShiftFrames: number;
  worstBoundary?: { id: string; edge: "in" | "out" | "marker"; beforeSec: number; afterSec: number };
  minimumFrameClips: string[];
  alignedEventPairs: number;
  warnings: string[];
  /** Observed maximum single edit-point shift across all tracks, in ms. */
  maxBoundaryShiftMs: number;
  /** Theoretical half-frame quantization bound at targetFps (ms). */
  halfFrameBoundMs: number;
  /** Maximum drift across video and audio/subtitle/marker edits originally within 0.5 ms. */
  maxAvDriftMs: number;
  /** Total clips conformed across all tracks. */
  clipsConformed: number;
  /** Total keyframes re-timed across all clips. */
  keyframesConformed: number;
  /** Total transitions re-timed across all clips. */
  transitionsConformed: number;
  /** Total markers (timeline + clip-level) re-timed. */
  markersConformed: number;
  /** Total subtitle cues re-timed. */
  subtitlesConformed: number;
  /** Count of edit boundaries falling off the target frame grid after conform (always 0). */
  offGridAfter: number;
}

export class ConformDriftError extends Error {
  constructor(readonly diagnostics: ConformDriftDiagnostics) {
    super(`Conform refused before export. ${diagnostics.warnings.join(" ")}`);
    this.name = "ConformDriftError";
  }
}

export interface ConformResult {
  ir: TimelineIR;
  sourceFps: FrameRate;
  targetFps: FrameRate;
  sourceFrameDuration: string;
  targetFrameDuration: string;
  diagnostics: ConformDriftDiagnostics;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function resolveTargetFrameRate(spec: string | FrameRate, dropFrameOverride?: boolean): FrameRate {
  const base = typeof spec === "string" ? parseFrameRateString(spec) : { ...spec };
  if (!Number.isFinite(base.num) || !Number.isFinite(base.den) || base.num <= 0 || base.den <= 0) {
    throw new Error(`Invalid target frame rate: ${JSON.stringify(spec)}`);
  }
  const canDrop = base.den === 1001 && (base.num === 30000 || base.num === 60000);
  const dropFrame =
    dropFrameOverride !== undefined ? Boolean(dropFrameOverride && canDrop) : Boolean(base.dropFrame && canDrop);
  return { num: Math.round(base.num), den: Math.round(base.den), dropFrame };
}

function snapNonNegative(rt: RationalTime, fps: FrameRate): RationalTime {
  const snapped = snapToFrame(rt, fps);
  const zero = zeroTime(fps.num);
  return compareRational(snapped, zero) < 0 ? zero : snapped;
}

function snapPositiveDuration(
  dur: RationalTime,
  fps: FrameRate,
  maxDur?: RationalTime
): RationalTime {
  const oneFrame = fromFrames(1, fps);
  let snapped = snapToFrame(dur, fps);
  if (compareRational(snapped, oneFrame) < 0) {
    snapped = oneFrame;
  }
  if (maxDur && compareRational(snapped, maxDur) > 0) {
    snapped = maxRational(oneFrame, maxDur);
  }
  return snapped;
}

function conformKeyframes(
  kf: ClipKeyframes | undefined,
  origClipIn: RationalTime,
  nextClipIn: RationalTime,
  nextClipDur: RationalTime,
  targetFps: FrameRate
): { keyframes: ClipKeyframes | undefined; count: number } {
  if (!kf) return { keyframes: undefined, count: 0 };
  const zero = zeroTime(targetFps.num);
  const out: ClipKeyframes = {};
  let count = 0;

  for (const [channel, points] of Object.entries(kf) as Array<[KeyframeChannel, ClipKeyframe[] | undefined]>) {
    if (!Array.isArray(points) || points.length === 0) continue;
    const conformedPts: ClipKeyframe[] = points.map((pt) => {
      // Quantize keyframe in absolute timeline time so beats, markers, and clip-end anchors never drift
      const absOrig = addRational(origClipIn, pt.offset);
      const absNew = snapNonNegative(absOrig, targetFps);
      let relOffset = subRational(absNew, nextClipIn);
      if (compareRational(relOffset, zero) < 0) relOffset = zero;
      if (compareRational(relOffset, nextClipDur) > 0) relOffset = nextClipDur;
      count++;
      return {
        ...pt,
        offset: relOffset,
      };
    });
    conformedPts.sort((a, b) => compareRational(a.offset, b.offset));
    out[channel] = conformedPts;
  }

  return { keyframes: count > 0 ? out : undefined, count };
}

function conformAudioFade(
  fade: AudioFade | undefined,
  nextClipDur: RationalTime,
  targetFps: FrameRate
): AudioFade | undefined {
  if (!fade) return undefined;
  const zero = zeroTime(targetFps.num);
  const out: AudioFade = {};
  if (fade.fadeIn && compareRational(fade.fadeIn, zero) > 0) {
    out.fadeIn = snapPositiveDuration(fade.fadeIn, targetFps, nextClipDur);
  }
  if (fade.fadeOut && compareRational(fade.fadeOut, zero) > 0) {
    out.fadeOut = snapPositiveDuration(fade.fadeOut, targetFps, nextClipDur);
  }
  return out.fadeIn || out.fadeOut ? out : undefined;
}

function conformClipMarkers(
  markers: TimelineMarker[] | undefined,
  origClipIn: RationalTime,
  nextClipIn: RationalTime,
  nextClipDur: RationalTime,
  targetFps: FrameRate
): { markers: TimelineMarker[] | undefined; count: number } {
  if (!markers || markers.length === 0) return { markers: undefined, count: 0 };
  const zero = zeroTime(targetFps.num);
  const nextMarkers = markers.map((m) => {
    const absOrig = addRational(origClipIn, m.time);
    const absNew = snapNonNegative(absOrig, targetFps);
    let relTime = subRational(absNew, nextClipIn);
    if (compareRational(relTime, zero) < 0) relTime = zero;
    if (compareRational(relTime, nextClipDur) > 0) relTime = nextClipDur;
    return {
      ...m,
      time: relTime,
      ...(m.duration && compareRational(m.duration, zero) > 0
        ? { duration: snapPositiveDuration(m.duration, targetFps) }
        : {}),
    };
  });
  return { markers: nextMarkers, count: nextMarkers.length };
}

/**
 * Conform a `TimelineIR` to a target frame rate with exact rational frame-grid
 * quantization across clips, keyframes, transitions, markers and subtitles.
 */
export function conformTimeline(sourceIr: TimelineIR, opts: ConformOptions): ConformResult {
  const sourceFps: FrameRate = { ...sourceIr.fps };
  const targetFps = resolveTargetFrameRate(opts.targetFps, opts.dropFrame);
  const out = cloneTimelineIR(sourceIr);

  const zero = zeroTime(targetFps.num);
  const oneFrame = fromFrames(1, targetFps);
  const targetFpsNum = frameRateToNumber(targetFps);
  const durationBefore = computeTimelineDuration(sourceIr);

  let maxBoundaryShiftMs = 0;
  let clipsConformed = 0;
  let keyframesConformed = 0;
  let transitionsConformed = 0;
  let markersConformed = 0;
  let subtitlesConformed = 0;

  const minimumFrameClips: string[] = [];
  let worstBoundary: ConformDriftDiagnostics["worstBoundary"];
  function observe(id: string, edge: "in" | "out" | "marker", before: RationalTime, after: RationalTime) {
    const beforeSec = toSeconds(before), afterSec = toSeconds(after);
    const shift = Math.abs(afterSec - beforeSec) * 1000;
    if (shift > maxBoundaryShiftMs) {
      maxBoundaryShiftMs = shift;
      worstBoundary = { id, edge, beforeSec, afterSec };
    }
    return { origSec: beforeSec, newSec: afterSec };
  }
  // Keep both clocks. Independent edits can be on grid but no longer synchronized.
  const videoEvents: Array<{ origSec: number; newSec: number }> = [];
  const syncEvents: Array<{ origSec: number; newSec: number }> = [];


  for (const track of out.tracks) {
    track.clips.sort((a, b) => {
      const cmp = compareRational(a.timelineIn, b.timelineIn);
      return cmp !== 0 ? cmp : compareRational(a.timelineOut, b.timelineOut);
    });

    if (track.trailingGap) track.trailingGap = snapNonNegative(track.trailingGap, targetFps);
    const isVideoDomain = track.kind === "video" || track.kind === "overlay";
    const isSubtitle = track.kind === "subtitle";

    let prevOrigOut: RationalTime | null = null;
    let prevNewOut: RationalTime | null = null;

    for (let i = 0; i < track.clips.length; i++) {
      const clip: TimelineClip = track.clips[i]!;
      const origIn = clip.timelineIn;
      const origOut = clip.timelineOut;
      const origSrcIn = clip.sourceIn;
      const origSrcOut = clip.sourceOut;
      const origTlDur = subRational(origOut, origIn);
      const origSrcDur = subRational(origSrcOut, origSrcIn);

      let nextIn = snapNonNegative(origIn, targetFps);
      let nextOut = snapNonNegative(origOut, targetFps);

      // Preserve seamless cuts & prevent snapping from introducing same-track overlaps
      if (prevOrigOut && prevNewOut) {
        const origGapSec = toSeconds(subRational(origIn, prevOrigOut));
        if (Math.abs(origGapSec) < 0.0005) {
          nextIn = prevNewOut;
        } else if (origGapSec >= 0 && compareRational(nextIn, prevNewOut) < 0) {
          nextIn = prevNewOut;
        }
      }

      if (compareRational(nextOut, nextIn) <= 0) {
        minimumFrameClips.push(clip.id);
        nextOut = addRational(nextIn, oneFrame);
      }

      const nextTlDur = subRational(nextOut, nextIn);

      const events = isVideoDomain ? videoEvents : syncEvents;
      events.push(observe(clip.id, "in", origIn, nextIn), observe(clip.id, "out", origOut, nextOut));

      clip.timelineIn = nextIn;
      clip.timelineOut = nextOut;

      // Conform source in/out
      if (isSubtitle) {
        clip.sourceIn = zero;
        clip.sourceOut = nextTlDur;
        subtitlesConformed++;
      } else {
        const nextSrcIn = snapNonNegative(origSrcIn, targetFps);
        const speed = clip.speed > 0 ? clip.speed : 1;
        const isUnitSpeedSynced =
          Math.abs(speed - 1) < 0.0001 &&
          Math.abs(toSeconds(origSrcDur) - toSeconds(origTlDur)) < 0.002;

        let nextSrcOut: RationalTime;
        if (isUnitSpeedSynced) {
          // Keep 1x source duration 100% locked to conformed timeline duration
          nextSrcOut = addRational(nextSrcIn, nextTlDur);
        } else {
          nextSrcOut = snapNonNegative(origSrcOut, targetFps);
          if (compareRational(nextSrcOut, nextSrcIn) <= 0) {
            nextSrcOut = addRational(nextSrcIn, oneFrame);
          }
        }

        clip.sourceIn = nextSrcIn;
        clip.sourceOut = nextSrcOut;
      }

      // Conform keyframes
      if (clip.keyframes) {
        const kfRes = conformKeyframes(clip.keyframes, origIn, nextIn, nextTlDur, targetFps);
        clip.keyframes = kfRes.keyframes;
        keyframesConformed += kfRes.count;
      }

      // Conform speed ramp points
      if (clip.speedPoints && clip.speedPoints.length > 0) {
        clip.speedPoints = clip.speedPoints.map((pt) => {
          const absOrig = addRational(origIn, pt.timelineOffset);
          const absNew = snapNonNegative(absOrig, targetFps);
          const relTl = minRational(
            nextTlDur,
            maxRational(zero, subRational(absNew, nextIn))
          );
          return {
            timelineOffset: relTl,
            sourceOffset: snapNonNegative(pt.sourceOffset, targetFps),
          };
        });
      }

      // Conform transitions
      for (const side of ["transitionIn", "transitionOut"] as const) {
        const transition = clip[side];
        if (!transition) continue;
        const duration = snapPositiveDuration(transition.duration, targetFps);
        const next = { ...transition, duration };
        if (transition.inOffset && transition.outOffset) {
          next.inOffset = minRational(duration, snapNonNegative(transition.inOffset, targetFps));
          next.outOffset = subRational(duration, next.inOffset);
        }
        clip[side] = next;
        transitionsConformed++;
      }

      // Conform audio fades
      if (clip.audioFade) {
        clip.audioFade = conformAudioFade(clip.audioFade, nextTlDur, targetFps);
      }

      // Conform clip-level markers
      if (clip.markers && clip.markers.length > 0) {
        const cmRes = conformClipMarkers(clip.markers, origIn, nextIn, nextTlDur, targetFps);
        clip.markers = cmRes.markers;
        markersConformed += cmRes.count;
      }

      prevOrigOut = origOut;
      prevNewOut = nextOut;
      clipsConformed++;
    }
  }

  // Conform timeline and track markers
  for (const m of [...out.markers, ...out.tracks.flatMap((t) => t.markers ?? [])]) {
    const origTime = m.time;
    const nextTime = snapNonNegative(origTime, targetFps);
    syncEvents.push(observe(m.id, "marker", origTime, nextTime));

    m.time = nextTime;
    if (m.duration && compareRational(m.duration, zero) > 0) {
      m.duration = snapPositiveDuration(m.duration, targetFps);
    }
    markersConformed++;
  }

  // A new sequence rate does not change the native media fps or duration.
  // Conform optional sequence start timecode
  if (out.startTimecode) {
    try {
      const startRt = parseTimecode(out.startTimecode, sourceFps);
      out.startTimecode = formatTimecode(snapNonNegative(startRt, targetFps), targetFps);
    } catch {
      // Leave custom non-SMPTE start timecode untouched
    }
  }

  out.fps = { ...targetFps };
  out.metadata = {
    ...(out.metadata ?? {}),
    conformedFromFps: round3(frameRateToNumber(sourceFps)),
    conformedToFps: round3(targetFpsNum),
  };

  const normalized = normalizeTimelineIR(out);
  const durationAfter = computeTimelineDuration(normalized);

  // Measure A/V drift across originally synchronized video & audio/subtitle/marker timestamps
  let maxAvDriftMs = 0;
  let alignedEventPairs = 0;
  videoEvents.sort((a, b) => a.origSec - b.origSec);
  syncEvents.sort((a, b) => a.origSec - b.origSec);
  let first = 0;
  for (const ve of videoEvents) {
    while (first < syncEvents.length && syncEvents[first]!.origSec < ve.origSec - 0.0005) first++;
    for (let j = first; j < syncEvents.length; j++) {
      const se = syncEvents[j]!;
      if (se.origSec > ve.origSec + 0.0005) break;
      alignedEventPairs++;
      maxAvDriftMs = Math.max(maxAvDriftMs, Math.abs(ve.newSec - se.newSec) * 1000);
    }
  }

  // Verify zero off-grid boundaries remain on the conformed timeline
  let offGridAfter = 0;
  for (const track of normalized.tracks) {
    for (const clip of track.clips) {
      for (const bound of [clip.timelineIn, clip.timelineOut]) {
        const exactF = toSeconds(bound) * targetFpsNum;
        if (Math.abs(exactF - Math.round(exactF)) > 1e-6) {
          offGridAfter++;
        }
      }
    }
  }

  const durBeforeSec = toSeconds(durationBefore);
  const durAfterSec = toSeconds(durationAfter);
  const halfFrameBoundMs = (0.5 / targetFpsNum) * 1000;

  const withinHalfFrame = maxBoundaryShiftMs <= halfFrameBoundMs + 1e-7;
  const warnings: string[] = [];
  if (!withinHalfFrame) {
    warnings.push(`Maximum shift ${round3(maxBoundaryShiftMs)} ms at ${worstBoundary?.id} (${worstBoundary?.edge}) exceeds the half-frame limit of ${round3(halfFrameBoundMs)} ms.`);
  }
  if (maxAvDriftMs > 1e-7) warnings.push(`Originally aligned edits diverge by up to ${round3(maxAvDriftMs)} ms.`);
  if (warnings.length) {
    warnings.push("Keeping every cut can extend the edit. Use a higher frame rate or merge short clips first. Use --strict to refuse this output.");
  }
  const diagnostics: ConformDriftDiagnostics = {
    durationBeforeSec: round3(durBeforeSec),
    durationAfterSec: round3(durAfterSec),
    totalDurationDriftMs: round3((durAfterSec - durBeforeSec) * 1000),
    maxBoundaryShiftMs: round3(maxBoundaryShiftMs),
    maxBoundaryShiftFrames: round3((maxBoundaryShiftMs * targetFpsNum) / 1000),
    halfFrameBoundMs: round3(halfFrameBoundMs),
    maxAvDriftMs: round3(maxAvDriftMs),
    strategy: "preserve-cuts", withinHalfFrame, worstBoundary, minimumFrameClips, alignedEventPairs, warnings,
    clipsConformed, keyframesConformed, transitionsConformed, markersConformed, subtitlesConformed, offGridAfter,
  };
  if (opts.strict && warnings.length) throw new ConformDriftError(diagnostics);
  return {
    ir: normalized, sourceFps, targetFps, diagnostics,
    sourceFrameDuration: formatFcpxmlFrameDuration(sourceFps),
    targetFrameDuration: formatFcpxmlFrameDuration(targetFps),
  };
}

/** Format a crisp terminal summary for `cutbridge conform`. */
export function formatConformTerminal(
  res: ConformResult,
  targetFormat: string,
  writtenFiles: string[]
): string {
  const srcDec = round3(frameRateToNumber(res.sourceFps));
  const dstDec = round3(frameRateToNumber(res.targetFps));
  const d = res.diagnostics;
  const lines = [
    `${d.warnings.length ? "⚠" : "✓"} Conformed ${srcDec} fps (${res.sourceFrameDuration}) → ${dstDec} fps (${res.targetFrameDuration}, ${res.targetFps.dropFrame ? "DF" : "NDF"}) → ${targetFormat}`,
    `  Duration:    ${d.durationBeforeSec.toFixed(3)}s → ${d.durationAfterSec.toFixed(3)}s (delta ${d.totalDurationDriftMs >= 0 ? "+" : ""}${d.totalDurationDriftMs.toFixed(2)}ms)`,
    `  Drift Audit: max boundary shift ${d.maxBoundaryShiftMs.toFixed(2)}ms (${d.maxBoundaryShiftFrames} frames, ${d.withinHalfFrame ? "within" : "EXCEEDS"} half-frame limit ${d.halfFrameBoundMs.toFixed(2)}ms) · A/V drift ${d.alignedEventPairs ? d.maxAvDriftMs.toFixed(2) + "ms" : "not measured (no aligned pairs)"} · off-grid ${d.offGridAfter}`,
    ...d.warnings.map((w) => `  Warning: ${w}`),
    `  Re-timed:    ${d.clipsConformed} clip(s), ${d.keyframesConformed} keyframe(s), ${d.transitionsConformed} transition(s), ${d.markersConformed} marker(s), ${d.subtitlesConformed} subtitle(s)`,
    ...writtenFiles.map((f) => `  Output:      ${f}`),
  ];
  return lines.join("\n");
}
