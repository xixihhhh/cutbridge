/**
 * Cross-Format Visual Timeline `git diff` Engine (`cutbridge diff <old> <new>`).
 *
 * Compares ANY two timelines regardless of source NLE format (e.g. CapCut draft vs
 * edited DaVinci Resolve FCPXML, or Agent v1 vs Agent v2 `shot-manifest.json`):
 * - Matches clips by exact ID, media basename + order, or overlapping time signature
 * - Computes exact additions (`+`), removals (`-`), trim shifts (`in/out ±ms`),
 *   speed changes, track moves, volume/opacity/transform deltas, and subtitle text diffs
 * - Renders crisp ANSI terminal output, machine-readable JSON, or a self-contained
 *   interactive visual HTML Timeline Diff view (`--html`).
 */
import { basename } from "node:path";
import {
  type TimelineClip,
  type TimelineIR,
  type TrackKind,
  computeTimelineDuration,
  countClipKeyframes,
  flattenTrackClips,
  hasAudioFade,
  isNonIdentityCrop,
} from "./ir.js";
import { formatTimecode, frameRateToNumber, toMilliseconds, toSeconds } from "./rational.js";

// Compare the actual curves, independent of channel insertion order or a
// particular rational representation of the same time.
function keyframeSignature(clip: TimelineClip) {
  return JSON.stringify(Object.entries(clip.keyframes ?? {})
    .filter(([, points]) => points?.length)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([channel, points]) => [channel, points.map((pt) => [toSeconds(pt.offset), pt.value, pt.interpolation ?? "linear"])]));
}

function speedSignature(clip: TimelineClip) {
  return JSON.stringify((clip.speedPoints ?? []).map((pt) => [toSeconds(pt.timelineOffset), toSeconds(pt.sourceOffset)]));
}

export type DiffChangeKind = "added" | "removed" | "modified" | "unchanged";

export interface FieldDelta {
  field:
    | "timeline_in"
    | "timeline_out"
    | "source_in"
    | "source_out"
    | "duration"
    | "speed"
    | "speed_points"
    | "track"
    | "volume_db"
    | "opacity"
    | "enabled"
    | "crop"
    | "keyframes"
    | "audio_fade"
    | "text";
  before: string | number | boolean;
  after: string | number | boolean;
  deltaMs?: number;
  summary: string;
}

export interface ClipDiffEntry {
  kind: DiffChangeKind;
  domain: "video" | "audio" | "subtitle";
  clipName: string;
  trackBefore?: string;
  trackAfter?: string;
  trackKindBefore?: TrackKind;
  trackKindAfter?: TrackKind;
  timelineInBeforeSec?: number;
  timelineOutBeforeSec?: number;
  timelineInAfterSec?: number;
  timelineOutAfterSec?: number;
  timecodeBefore?: string;
  timecodeAfter?: string;
  textBefore?: string;
  textAfter?: string;
  deltas: FieldDelta[];
}

export interface MarkerDiffEntry {
  kind: "added" | "removed";
  name: string;
  note: string;
  timeSec: number;
  timecode: string;
  color: string;
}

export interface TimelineDiffResult {
  oldSummary: {
    name: string;
    format: string;
    fps: number;
    resolution: string;
    durationSec: number;
    clipCount: number;
    trackCount: number;
  };
  newSummary: {
    name: string;
    format: string;
    fps: number;
    resolution: string;
    durationSec: number;
    clipCount: number;
    trackCount: number;
  };
  durationDeltaSec: number;
  stats: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
    subtitleChanges: number;
    markerChanges: number;
  };
  changes: ClipDiffEntry[];
  markerChanges: MarkerDiffEntry[];
  /** Embedded normalized snapshots for visual HTML multi-track rendering. */
  tracksBefore: Array<{
    name: string;
    kind: TrackKind;
    clips: Array<{
      id: string;
      name: string;
      startSec: number;
      endSec: number;
      speed: number;
      text?: string;
      status: DiffChangeKind;
    }>;
  }>;
  tracksAfter: Array<{
    name: string;
    kind: TrackKind;
    clips: Array<{
      id: string;
      name: string;
      startSec: number;
      endSec: number;
      speed: number;
      text?: string;
      status: DiffChangeKind;
    }>;
  }>;
}

function domainOf(kind: TrackKind): "video" | "audio" | "subtitle" {
  if (kind === "subtitle") return "subtitle";
  if (kind === "audio" || kind === "voiceover" || kind === "bgm") return "audio";
  return "video";
}

function normalizeClipKey(clip: TimelineClip): string {
  const srcBase = clip.sourcePath ? basename(clip.sourcePath.replace(/\\/g, "/")).toLowerCase() : "";
  if (srcBase) return srcBase;
  return clip.name.trim().toLowerCase();
}

function formatMsDelta(ms: number): string {
  const sign = ms >= 0 ? "+" : "";
  if (Math.abs(ms) >= 1000) {
    return `${sign}${(ms / 1000).toFixed(2)}s`;
  }
  return `${sign}${Math.round(ms)}ms`;
}

function similarityScore(
  a: { trackName: string; kind: TrackKind; clip: TimelineClip },
  b: { trackName: string; kind: TrackKind; clip: TimelineClip }
): number {
  if (domainOf(a.kind) !== domainOf(b.kind)) return -1;

  let score = 0;
  if (a.clip.id && b.clip.id && a.clip.id === b.clip.id) {
    score += 100;
  }

  const keyA = normalizeClipKey(a.clip);
  const keyB = normalizeClipKey(b.clip);

  if (domainOf(a.kind) === "subtitle") {
    const tA = (a.clip.text ?? "").trim().toLowerCase();
    const tB = (b.clip.text ?? "").trim().toLowerCase();
    if (tA && tA === tB) {
      score += 80;
    } else if (tA && tB) {
      // Token overlap (handles revised caption wording at similar timestamp)
      const wordsA = new Set(tA.split(/\s+/));
      const wordsB = new Set(tB.split(/\s+/));
      let overlap = 0;
      for (const w of wordsA) if (wordsB.has(w)) overlap++;
      const jaccard = overlap / Math.max(1, wordsA.size + wordsB.size - overlap);
      score += jaccard * 45;
    }
    const startDiff = Math.abs(toSeconds(a.clip.timelineIn) - toSeconds(b.clip.timelineIn));
    if (startDiff < 1.5) score += 35 - startDiff * 15;
    else if (startDiff < 4) score += 10;
    return score >= 25 ? score : -1;
  }

  // Video / Audio matching
  if (keyA && keyB && keyA === keyB) {
    score += 55;
  } else if (
    a.clip.name.trim().toLowerCase() === b.clip.name.trim().toLowerCase()
  ) {
    score += 45;
  } else {
    return -1;
  }

  // Prefer closest sourceIn and timelineIn
  const srcDiff = Math.abs(toSeconds(a.clip.sourceIn) - toSeconds(b.clip.sourceIn));
  const tlDiff = Math.abs(toSeconds(a.clip.timelineIn) - toSeconds(b.clip.timelineIn));
  score += Math.max(0, 25 - srcDiff * 4);
  score += Math.max(0, 20 - tlDiff * 2);
  if (a.kind === b.kind) score += 8;

  return score;
}

/** Compute a semantic, cross-format diff between `oldIr` and `newIr`. */
export function diffTimelines(oldIr: TimelineIR, newIr: TimelineIR): TimelineDiffResult {
  const oldFlat = flattenTrackClips(oldIr).map((e) => ({
    trackName: e.track.name,
    kind: e.track.kind,
    clip: e.clip,
  }));
  const newFlat = flattenTrackClips(newIr).map((e) => ({
    trackName: e.track.name,
    kind: e.track.kind,
    clip: e.clip,
  }));

  // Greedy highest-score bipartite matching
  const candidates: Array<{ oi: number; ni: number; score: number }> = [];
  for (let oi = 0; oi < oldFlat.length; oi++) {
    for (let ni = 0; ni < newFlat.length; ni++) {
      const score = similarityScore(oldFlat[oi]!, newFlat[ni]!);
      if (score > 0) candidates.push({ oi, ni, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const matchedOld = new Map<number, number>();
  const matchedNew = new Map<number, number>();
  for (const c of candidates) {
    if (matchedOld.has(c.oi) || matchedNew.has(c.ni)) continue;
    matchedOld.set(c.oi, c.ni);
    matchedNew.set(c.ni, c.oi);
  }

  const oldStatusById = new Map<string, DiffChangeKind>();
  const newStatusById = new Map<string, DiffChangeKind>();
  const changes: ClipDiffEntry[] = [];
  let unchangedCount = 0;

  const TIME_TOLERANCE_MS = 45; // ~1 frame tolerance across 29.97/30fps conversions

  // Matched pairs -> check modified vs unchanged
  for (const [oi, ni] of matchedOld.entries()) {
    const o = oldFlat[oi]!;
    const n = newFlat[ni]!;
    const deltas: FieldDelta[] = [];

    const tlInDiffMs = toMilliseconds(n.clip.timelineIn) - toMilliseconds(o.clip.timelineIn);
    const tlOutDiffMs = toMilliseconds(n.clip.timelineOut) - toMilliseconds(o.clip.timelineOut);
    const srcInDiffMs = toMilliseconds(n.clip.sourceIn) - toMilliseconds(o.clip.sourceIn);
    const srcOutDiffMs = toMilliseconds(n.clip.sourceOut) - toMilliseconds(o.clip.sourceOut);
    const oldDurMs = toMilliseconds(o.clip.timelineOut) - toMilliseconds(o.clip.timelineIn);
    const newDurMs = toMilliseconds(n.clip.timelineOut) - toMilliseconds(n.clip.timelineIn);
    const durDiffMs = newDurMs - oldDurMs;

    if (Math.abs(tlInDiffMs) > TIME_TOLERANCE_MS) {
      deltas.push({
        field: "timeline_in",
        before: formatTimecode(o.clip.timelineIn, oldIr.fps),
        after: formatTimecode(n.clip.timelineIn, newIr.fps),
        deltaMs: Math.round(tlInDiffMs),
        summary: `timeline in ${formatMsDelta(tlInDiffMs)}`,
      });
    }
    if (Math.abs(tlOutDiffMs) > TIME_TOLERANCE_MS) {
      deltas.push({
        field: "timeline_out",
        before: formatTimecode(o.clip.timelineOut, oldIr.fps),
        after: formatTimecode(n.clip.timelineOut, newIr.fps),
        deltaMs: Math.round(tlOutDiffMs),
        summary: `timeline out ${formatMsDelta(tlOutDiffMs)}`,
      });
    }
    if (Math.abs(durDiffMs) > TIME_TOLERANCE_MS) {
      deltas.push({
        field: "duration",
        before: `${(oldDurMs / 1000).toFixed(2)}s`,
        after: `${(newDurMs / 1000).toFixed(2)}s`,
        deltaMs: Math.round(durDiffMs),
        summary: `duration ${formatMsDelta(durDiffMs)}`,
      });
    }
    if (domainOf(o.kind) !== "subtitle" && Math.abs(srcInDiffMs) > TIME_TOLERANCE_MS) {
      deltas.push({
        field: "source_in",
        before: formatTimecode(o.clip.sourceIn, oldIr.fps),
        after: formatTimecode(n.clip.sourceIn, newIr.fps),
        deltaMs: Math.round(srcInDiffMs),
        summary: `source trim in ${formatMsDelta(srcInDiffMs)}`,
      });
    }
    if (domainOf(o.kind) !== "subtitle" && Math.abs(srcOutDiffMs) > TIME_TOLERANCE_MS) {
      deltas.push({
        field: "source_out",
        before: formatTimecode(o.clip.sourceOut, oldIr.fps),
        after: formatTimecode(n.clip.sourceOut, newIr.fps),
        deltaMs: Math.round(srcOutDiffMs),
        summary: `source trim out ${formatMsDelta(srcOutDiffMs)}`,
      });
    }
    if (Math.abs(o.clip.speed - n.clip.speed) > 0.01) {
      deltas.push({
        field: "speed",
        before: `${o.clip.speed}x`,
        after: `${n.clip.speed}x`,
        summary: `speed ${o.clip.speed}x → ${n.clip.speed}x`,
      });
    }
    if (o.kind !== n.kind) {
      deltas.push({
        field: "track",
        before: `${o.trackName} (${o.kind})`,
        after: `${n.trackName} (${n.kind})`,
        summary: `track ${o.trackName} → ${n.trackName}`,
      });
    }
    if (Math.abs(o.clip.volumeDb - n.clip.volumeDb) > 0.5) {
      deltas.push({
        field: "volume_db",
        before: `${o.clip.volumeDb}dB`,
        after: `${n.clip.volumeDb}dB`,
        summary: `volume ${o.clip.volumeDb}dB → ${n.clip.volumeDb}dB`,
      });
    }
    if (Math.abs(o.clip.opacity - n.clip.opacity) > 0.02) {
      deltas.push({
        field: "opacity",
        before: `${Math.round(o.clip.opacity * 100)}%`,
        after: `${Math.round(n.clip.opacity * 100)}%`,
        summary: `opacity ${Math.round(o.clip.opacity * 100)}% → ${Math.round(n.clip.opacity * 100)}%`,
      });
    }
    if (o.clip.enabled !== n.clip.enabled) {
      deltas.push({
        field: "enabled",
        before: o.clip.enabled,
        after: n.clip.enabled,
        summary: n.clip.enabled ? "re-enabled clip" : "muted/disabled clip",
      });
    }
    if (isNonIdentityCrop(o.clip.crop) || isNonIdentityCrop(n.clip.crop)) {
      const oCrop = JSON.stringify(o.clip.crop ?? { left: 0, right: 0, top: 0, bottom: 0 });
      const nCrop = JSON.stringify(n.clip.crop ?? { left: 0, right: 0, top: 0, bottom: 0 });
      if (oCrop !== nCrop) {
        deltas.push({
          field: "crop",
          before: oCrop,
          after: nCrop,
          summary: "crop adjusted",
        });
      }
    }
    const oldKeys = keyframeSignature(o.clip);
    const newKeys = keyframeSignature(n.clip);
    if (oldKeys !== newKeys) {
      const before = countClipKeyframes(o.clip.keyframes);
      const after = countClipKeyframes(n.clip.keyframes);
      deltas.push({
        field: "keyframes", before: oldKeys, after: newKeys,
        summary: before === after ? "keyframe timing, value or interpolation changed" : `keyframes ${before} → ${after}`,
      });
    }
    const oldSpeed = speedSignature(o.clip);
    const newSpeed = speedSignature(n.clip);
    if (oldSpeed !== newSpeed) {
      deltas.push({ field: "speed_points", before: oldSpeed, after: newSpeed, summary: "speed curve changed" });
    }
    if (hasAudioFade(o.clip.audioFade) || hasAudioFade(n.clip.audioFade)) {
      const oIn = o.clip.audioFade?.fadeIn ? toSeconds(o.clip.audioFade.fadeIn) : 0;
      const nIn = n.clip.audioFade?.fadeIn ? toSeconds(n.clip.audioFade.fadeIn) : 0;
      const oOut = o.clip.audioFade?.fadeOut ? toSeconds(o.clip.audioFade.fadeOut) : 0;
      const nOut = n.clip.audioFade?.fadeOut ? toSeconds(n.clip.audioFade.fadeOut) : 0;
      if (Math.abs(oIn - nIn) > 0.05 || Math.abs(oOut - nOut) > 0.05) {
        deltas.push({
          field: "audio_fade",
          before: `${oIn.toFixed(2)}s/${oOut.toFixed(2)}s`,
          after: `${nIn.toFixed(2)}s/${nOut.toFixed(2)}s`,
          summary: `audio fade ${oIn.toFixed(1)}s/${oOut.toFixed(1)}s → ${nIn.toFixed(1)}s/${nOut.toFixed(1)}s`,
        });
      }
    }
    if (
      domainOf(o.kind) === "subtitle" &&
      (o.clip.text ?? "").trim() !== (n.clip.text ?? "").trim()
    ) {
      deltas.push({
        field: "text",
        before: (o.clip.text ?? "").trim(),
        after: (n.clip.text ?? "").trim(),
        summary: `caption edited`,
      });
    }

    if (deltas.length === 0) {
      unchangedCount++;
      oldStatusById.set(o.clip.id, "unchanged");
      newStatusById.set(n.clip.id, "unchanged");
    } else {
      oldStatusById.set(o.clip.id, "modified");
      newStatusById.set(n.clip.id, "modified");
      changes.push({
        kind: "modified",
        domain: domainOf(o.kind),
        clipName: n.clip.name || o.clip.name,
        trackBefore: o.trackName,
        trackAfter: n.trackName,
        trackKindBefore: o.kind,
        trackKindAfter: n.kind,
        timelineInBeforeSec: Math.round(toSeconds(o.clip.timelineIn) * 1000) / 1000,
        timelineOutBeforeSec: Math.round(toSeconds(o.clip.timelineOut) * 1000) / 1000,
        timelineInAfterSec: Math.round(toSeconds(n.clip.timelineIn) * 1000) / 1000,
        timelineOutAfterSec: Math.round(toSeconds(n.clip.timelineOut) * 1000) / 1000,
        timecodeBefore: formatTimecode(o.clip.timelineIn, oldIr.fps),
        timecodeAfter: formatTimecode(n.clip.timelineIn, newIr.fps),
        ...(o.clip.text !== undefined ? { textBefore: o.clip.text } : {}),
        ...(n.clip.text !== undefined ? { textAfter: n.clip.text } : {}),
        deltas,
      });
    }
  }

  // Removed clips
  for (let oi = 0; oi < oldFlat.length; oi++) {
    if (matchedOld.has(oi)) continue;
    const o = oldFlat[oi]!;
    oldStatusById.set(o.clip.id, "removed");
    changes.push({
      kind: "removed",
      domain: domainOf(o.kind),
      clipName: o.clip.name,
      trackBefore: o.trackName,
      trackKindBefore: o.kind,
      timelineInBeforeSec: Math.round(toSeconds(o.clip.timelineIn) * 1000) / 1000,
      timelineOutBeforeSec: Math.round(toSeconds(o.clip.timelineOut) * 1000) / 1000,
      timecodeBefore: formatTimecode(o.clip.timelineIn, oldIr.fps),
      ...(o.clip.text !== undefined ? { textBefore: o.clip.text } : {}),
      deltas: [],
    });
  }

  // Added clips
  for (let ni = 0; ni < newFlat.length; ni++) {
    if (matchedNew.has(ni)) continue;
    const n = newFlat[ni]!;
    newStatusById.set(n.clip.id, "added");
    changes.push({
      kind: "added",
      domain: domainOf(n.kind),
      clipName: n.clip.name,
      trackAfter: n.trackName,
      trackKindAfter: n.kind,
      timelineInAfterSec: Math.round(toSeconds(n.clip.timelineIn) * 1000) / 1000,
      timelineOutAfterSec: Math.round(toSeconds(n.clip.timelineOut) * 1000) / 1000,
      timecodeAfter: formatTimecode(n.clip.timelineIn, newIr.fps),
      ...(n.clip.text !== undefined ? { textAfter: n.clip.text } : {}),
      deltas: [],
    });
  }

  // Sort changes chronologically
  changes.sort((a, b) => {
    const tA = a.timelineInAfterSec ?? a.timelineInBeforeSec ?? 0;
    const tB = b.timelineInAfterSec ?? b.timelineInBeforeSec ?? 0;
    return tA - tB;
  });

  // Marker diff
  const oldMarkerKeys = new Map(
    oldIr.markers.map((m) => [`${m.name}@${Math.round(toSeconds(m.time) * 10)}`, m])
  );
  const newMarkerKeys = new Map(
    newIr.markers.map((m) => [`${m.name}@${Math.round(toSeconds(m.time) * 10)}`, m])
  );
  const markerChanges: MarkerDiffEntry[] = [];
  for (const [key, m] of oldMarkerKeys) {
    if (!newMarkerKeys.has(key)) {
      markerChanges.push({
        kind: "removed",
        name: m.name,
        note: m.note,
        timeSec: Math.round(toSeconds(m.time) * 1000) / 1000,
        timecode: formatTimecode(m.time, oldIr.fps),
        color: m.color,
      });
    }
  }
  for (const [key, m] of newMarkerKeys) {
    if (!oldMarkerKeys.has(key)) {
      markerChanges.push({
        kind: "added",
        name: m.name,
        note: m.note,
        timeSec: Math.round(toSeconds(m.time) * 1000) / 1000,
        timecode: formatTimecode(m.time, newIr.fps),
        color: m.color,
      });
    }
  }
  markerChanges.sort((a, b) => a.timeSec - b.timeSec);

  const oldDur = Math.round(toSeconds(computeTimelineDuration(oldIr)) * 1000) / 1000;
  const newDur = Math.round(toSeconds(computeTimelineDuration(newIr)) * 1000) / 1000;

  return {
    oldSummary: {
      name: oldIr.name,
      format: oldIr.sourceFormat,
      fps: Math.round(frameRateToNumber(oldIr.fps) * 1000) / 1000,
      resolution: `${oldIr.width}x${oldIr.height}`,
      durationSec: oldDur,
      clipCount: oldFlat.length,
      trackCount: oldIr.tracks.length,
    },
    newSummary: {
      name: newIr.name,
      format: newIr.sourceFormat,
      fps: Math.round(frameRateToNumber(newIr.fps) * 1000) / 1000,
      resolution: `${newIr.width}x${newIr.height}`,
      durationSec: newDur,
      clipCount: newFlat.length,
      trackCount: newIr.tracks.length,
    },
    durationDeltaSec: Math.round((newDur - oldDur) * 1000) / 1000,
    stats: {
      added: changes.filter((c) => c.kind === "added").length,
      removed: changes.filter((c) => c.kind === "removed").length,
      modified: changes.filter((c) => c.kind === "modified").length,
      unchanged: unchangedCount,
      subtitleChanges: changes.filter((c) => c.domain === "subtitle").length,
      markerChanges: markerChanges.length,
    },
    changes,
    markerChanges,
    tracksBefore: oldIr.tracks.map((t) => ({
      name: t.name,
      kind: t.kind,
      clips: t.clips.map((c) => ({
        id: c.id,
        name: c.name,
        startSec: Math.round(toSeconds(c.timelineIn) * 1000) / 1000,
        endSec: Math.round(toSeconds(c.timelineOut) * 1000) / 1000,
        speed: c.speed,
        ...(c.text ? { text: c.text } : {}),
        status: oldStatusById.get(c.id) ?? "unchanged",
      })),
    })),
    tracksAfter: newIr.tracks.map((t) => ({
      name: t.name,
      kind: t.kind,
      clips: t.clips.map((c) => ({
        id: c.id,
        name: c.name,
        startSec: Math.round(toSeconds(c.timelineIn) * 1000) / 1000,
        endSec: Math.round(toSeconds(c.timelineOut) * 1000) / 1000,
        speed: c.speed,
        ...(c.text ? { text: c.text } : {}),
        status: newStatusById.get(c.id) ?? "unchanged",
      })),
    })),
  };
}

/** Render a crisp ANSI-colored git-style terminal diff report. */
export function formatDiffTerminal(diff: TimelineDiffResult, useColor = true): string {
  const c = (code: string, text: string) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
  const bold = (s: string) => c("1", s);
  const dim = (s: string) => c("2", s);
  const green = (s: string) => c("32", s);
  const red = (s: string) => c("31", s);
  const yellow = (s: string) => c("33", s);
  const cyan = (s: string) => c("36", s);

  const durSign = diff.durationDeltaSec >= 0 ? "+" : "";
  const lines: string[] = [
    `${bold("cutbridge diff")}  ${dim("---")} ${diff.oldSummary.name} (${diff.oldSummary.format}, ${diff.oldSummary.fps}fps, ${diff.oldSummary.durationSec.toFixed(2)}s)`,
    `                ${dim("+++")} ${diff.newSummary.name} (${diff.newSummary.format}, ${diff.newSummary.fps}fps, ${diff.newSummary.durationSec.toFixed(2)}s)`,
    `${dim("Summary:")} ${green(`+${diff.stats.added} added`)}  ${red(`-${diff.stats.removed} removed`)}  ${yellow(`~${diff.stats.modified} modified`)}  ${dim(`=${diff.stats.unchanged} unchanged`)}  ${cyan(`Δ ${durSign}${diff.durationDeltaSec.toFixed(2)}s`)}`,
    "",
  ];

  if (diff.changes.length === 0 && diff.markerChanges.length === 0) {
    lines.push(green("✓ Timelines are semantically identical."));
    return lines.join("\n");
  }

  for (const ch of diff.changes) {
    if (ch.kind === "added") {
      const span = `${(ch.timelineInAfterSec ?? 0).toFixed(2)}s–${(ch.timelineOutAfterSec ?? 0).toFixed(2)}s`;
      const extra = ch.textAfter ? ` "${ch.textAfter}"` : "";
      lines.push(green(`+ [${ch.trackAfter ?? ch.domain}] ${ch.clipName}  @ ${ch.timecodeAfter} (${span})${extra}`));
    } else if (ch.kind === "removed") {
      const span = `${(ch.timelineInBeforeSec ?? 0).toFixed(2)}s–${(ch.timelineOutBeforeSec ?? 0).toFixed(2)}s`;
      const extra = ch.textBefore ? ` "${ch.textBefore}"` : "";
      lines.push(red(`- [${ch.trackBefore ?? ch.domain}] ${ch.clipName}  @ ${ch.timecodeBefore} (${span})${extra}`));
    } else if (ch.kind === "modified") {
      const summaryStr = ch.deltas.map((d) => d.summary).join(" · ");
      lines.push(
        yellow(`~ [${ch.trackAfter ?? ch.domain}] ${ch.clipName}  @ ${ch.timecodeAfter}`) +
          `  ${dim(summaryStr)}`
      );
      for (const d of ch.deltas) {
        if (d.field === "text") {
          lines.push(`    ${red(`- "${String(d.before)}"`)}`);
          lines.push(`    ${green(`+ "${String(d.after)}"`)}`);
        }
      }
    }
  }

  if (diff.markerChanges.length > 0) {
    lines.push("");
    lines.push(bold("Markers:"));
    for (const m of diff.markerChanges) {
      const prefix = m.kind === "added" ? green("+") : red("-");
      lines.push(`${prefix} [${m.color}] ${m.name} @ ${m.timecode}${m.note ? dim(` — ${m.note}`) : ""}`);
    }
  }

  return lines.join("\n");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const DIFF_BRAND_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <rect x="2.25" y="5.25" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75"/>
  <rect x="14.5" y="5.25" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75"/>
  <rect x="2.25" y="13.75" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75" stroke-opacity="0.5"/>
  <rect x="14.5" y="13.75" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75" stroke-opacity="0.5"/>
  <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="#F97316" stroke-width="1.75" stroke-linecap="round"/>
  <circle cx="12" cy="3.25" r="1.4" fill="#F97316"/>
</svg>`;

/**
 * Generate a self-contained, zero-CDN interactive visual HTML Timeline Diff view.
 * Styled in the 2026 Cinema Grading Suite aesthetic (Graphite #09090B + Light Alabaster #F7F6F2 toggle).
 */
export function renderDiffHtml(diff: TimelineDiffResult): string {
  const safeJson = JSON.stringify(diff).replace(/<\//g, "<\\/");
  const durSign = diff.durationDeltaSec >= 0 ? "+" : "";

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>CutBridge Visual Timeline Diff — ${escapeHtml(diff.oldSummary.name)} vs ${escapeHtml(diff.newSummary.name)}</title>
<style>
  :root, [data-theme="dark"] {
    --bg: #09090B;
    --well: #101013;
    --panel: #16161A;
    --panel-2: #1C1C22;
    --lane: #0B0B0E;
    --border: #232329;
    --border-soft: #1B1B21;
    --text: #FAFAFA;
    --text-2: #D4D4D8;
    --muted: #8B8B94;
    --accent: #F97316;
    --btn-bg: #FAFAFA;
    --btn-ink: #09090B;
    --green: #3A9E78;
    --green-soft: rgba(58, 158, 120, 0.14);
    --green-fill: #12211B;
    --green-border: #214537;
    --red: #D95353;
    --red-soft: rgba(217, 83, 83, 0.14);
    --red-fill: #241516;
    --red-border: #4A2426;
    --amber: #D9822B;
    --amber-soft: rgba(217, 130, 43, 0.15);
    --amber-fill: #231B13;
    --amber-border: #4A3520;
    --unchanged-fill: #18181D;
    --unchanged-border: #2B2B33;
    --unchanged-top: #52525B;
    --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
  }
  [data-theme="light"] {
    --bg: #F7F6F2;
    --well: #EFECE6;
    --panel: #FFFFFF;
    --panel-2: #F4F2EC;
    --lane: #F3F1EB;
    --border: #DDD9CE;
    --border-soft: #E9E5DB;
    --text: #141416;
    --text-2: #3F3F46;
    --muted: #6C6B66;
    --accent: #EA580C;
    --btn-bg: #141416;
    --btn-ink: #FAFAFA;
    --green: #1F7A57;
    --green-soft: rgba(31, 122, 87, 0.10);
    --green-fill: #EBF5F0;
    --green-border: #B9DEC9;
    --red: #B93838;
    --red-soft: rgba(185, 56, 56, 0.10);
    --red-fill: #FBEFEF;
    --red-border: #E8BCBC;
    --amber: #B45309;
    --amber-soft: rgba(180, 83, 9, 0.11);
    --amber-fill: #FDF4E9;
    --amber-border: #E8CCA9;
    --unchanged-fill: #F1EFEA;
    --unchanged-border: #D5D1C7;
    --unchanged-top: #8C887E;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: var(--sans);
    -webkit-font-smoothing: antialiased;
    line-height: 1.45;
  }
  .shell {
    max-width: 1400px;
    margin: 0 auto;
    padding: 20px 26px 44px;
  }
  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 18px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 11px;
    color: var(--text);
  }
  .brand h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 650;
    letter-spacing: -0.02em;
  }
  .brand .sub {
    font-size: 11px;
    color: var(--muted);
    font-family: var(--mono);
    letter-spacing: 0.02em;
  }
  .top-right {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .stats {
    display: flex;
    gap: 1px;
    background: var(--border);
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
  }
  .pill {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11.5px;
    font-weight: 600;
    padding: 5px 10px;
    background: var(--panel);
    color: var(--text-2);
  }
  .pill.added { color: var(--green); }
  .pill.removed { color: var(--red); }
  .pill.modified { color: var(--amber); }
  .pill.delta { color: var(--accent); }
  .theme-btn {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 5px 11px;
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 550;
    cursor: pointer;
    transition: background 0.12s ease;
  }
  .theme-btn:hover { background: var(--panel-2); }

  .compare-meta {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1px;
    background: var(--border);
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    margin-bottom: 18px;
  }
  .meta-card {
    background: var(--panel);
    padding: 13px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .meta-card.old { border-top: 2px solid var(--red); }
  .meta-card.new { border-top: 2px solid var(--green); }
  .meta-label {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.09em;
    color: var(--muted);
    font-family: var(--mono);
  }
  .meta-title {
    font-size: 14px;
    font-weight: 620;
    margin-top: 3px;
    letter-spacing: -0.015em;
  }
  .meta-specs {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11.5px;
    color: var(--muted);
    text-align: right;
  }
  .badge-fmt {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--well);
    border: 1px solid var(--border);
    color: var(--text-2);
    font-family: var(--mono);
    font-weight: 600;
    font-size: 10px;
    text-transform: uppercase;
    margin-left: 7px;
    vertical-align: 1px;
  }

  .section {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    margin-bottom: 18px;
    overflow: hidden;
  }
  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px 16px;
    background: var(--well);
    border-bottom: 1px solid var(--border);
    gap: 12px;
    flex-wrap: wrap;
  }
  .section-head h2 {
    margin: 0;
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .legend {
    display: flex;
    gap: 14px;
    font-size: 11px;
    color: var(--muted);
    font-family: var(--mono);
  }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .dot { width: 10px; height: 3px; border-radius: 1px; display: inline-block; }

  .timeline-stack { padding: 14px 16px 18px; background: var(--well); }
  .stack-title {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 10.5px;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin: 12px 0 6px;
    display: flex;
    justify-content: space-between;
  }
  .ruler {
    display: flex;
    margin-left: 148px;
    position: relative;
    height: 22px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 6px;
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 10px;
    color: var(--muted);
  }
  .ruler-tick {
    position: absolute;
    bottom: 4px;
    transform: translateX(-50%);
    white-space: nowrap;
  }
  .ruler-tick.first { transform: translateX(0); }
  .ruler-tick.last { transform: translateX(-100%); }
  .ruler-tick::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: -4px;
    width: 1px;
    height: 4px;
    background: var(--border);
  }
  .ruler-tick.first::after { left: 1px; }
  .ruler-tick.last::after { left: auto; right: 1px; }
  .track-row {
    display: flex;
    align-items: center;
    margin-bottom: 6px;
    min-height: 34px;
  }
  .track-label {
    width: 148px;
    flex-shrink: 0;
    padding-right: 12px;
    font-size: 11px;
    font-family: var(--mono);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .track-lane {
    flex: 1;
    height: 34px;
    background: var(--lane);
    border: 1px solid var(--border-soft);
    border-radius: 4px;
    position: relative;
    overflow: hidden;
  }
  .clip-block {
    position: absolute;
    top: 2px;
    bottom: 2px;
    border-radius: 3px;
    padding: 0 7px;
    font-size: 11px;
    font-weight: 550;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    border: 1px solid transparent;
    cursor: pointer;
    transition: filter 0.1s ease;
  }
  .clip-block:hover { filter: brightness(1.12); }
  .clip-block.unchanged {
    background: var(--unchanged-fill);
    border-color: var(--unchanged-border);
    border-top: 2px solid var(--unchanged-top);
    color: var(--text-2);
  }
  .clip-block.added {
    background: var(--green-fill);
    border-color: var(--green-border);
    border-top: 2px solid var(--green);
    color: var(--text);
  }
  .clip-block.removed {
    background: var(--red-fill);
    border-color: var(--red-border);
    border-top: 2px solid var(--red);
    color: var(--text);
    text-decoration: line-through;
    opacity: 0.88;
  }
  .clip-block.modified {
    background: var(--amber-fill);
    border-color: var(--amber-border);
    border-top: 2px solid var(--amber);
    color: var(--text);
  }
  .clip-speed {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 9.5px;
    padding: 1px 4px;
    border-radius: 2px;
    background: rgba(0, 0, 0, 0.28);
    color: var(--text-2);
    flex-shrink: 0;
  }

  .filters { display: flex; gap: 6px; flex-wrap: wrap; }
  .filter-btn {
    background: var(--panel);
    color: var(--muted);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 4px 10px;
    font-size: 11px;
    cursor: pointer;
    font-family: var(--mono);
    transition: background 0.1s ease, color 0.1s ease;
  }
  .filter-btn:hover { color: var(--text); }
  .filter-btn.active {
    background: var(--btn-bg);
    color: var(--btn-ink);
    border-color: var(--btn-bg);
    font-weight: 600;
  }

  .diff-list { display: flex; flex-direction: column; }
  .diff-row {
    display: grid;
    grid-template-columns: 78px 142px 1fr auto;
    gap: 12px;
    align-items: start;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border-soft);
    font-size: 12.5px;
  }
  .diff-row:last-child { border-bottom: none; }
  .tag {
    font-family: var(--mono);
    font-size: 10px;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 2px 6px;
    border-radius: 3px;
    text-align: center;
    border: 1px solid transparent;
  }
  .tag.added { color: var(--green); background: var(--green-soft); border-color: var(--green-border); }
  .tag.removed { color: var(--red); background: var(--red-soft); border-color: var(--red-border); }
  .tag.modified { color: var(--amber); background: var(--amber-soft); border-color: var(--amber-border); }
  .tc {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    color: var(--muted);
  }
  .deltas { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 5px; }
  .delta-chip {
    font-family: var(--mono);
    font-size: 10.5px;
    padding: 2px 6px;
    border-radius: 3px;
    background: var(--well);
    border: 1px solid var(--border);
    color: var(--text-2);
  }
  .sub-diff {
    margin-top: 6px;
    font-family: var(--mono);
    font-size: 11.5px;
    background: var(--well);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 7px 10px;
  }
  .sub-diff .del { color: var(--red); }
  .sub-diff .ins { color: var(--green); }
  @media (max-width: 820px) {
    .compare-meta { grid-template-columns: 1fr; }
    .diff-row { grid-template-columns: 1fr; gap: 6px; }
  }
</style>
</head>
<body>
<div class="shell">
  <div class="topbar">
    <div class="brand">
      ${DIFF_BRAND_SVG}
      <div>
        <h1>CutBridge Visual Timeline Diff</h1>
        <div class="sub">CROSS-FORMAT RATIONAL DIFF · 100% LOCAL</div>
      </div>
    </div>
    <div class="top-right">
      <div class="stats">
        <span class="pill added">+${diff.stats.added} added</span>
        <span class="pill removed">-${diff.stats.removed} removed</span>
        <span class="pill modified">~${diff.stats.modified} modified</span>
        <span class="pill delta">Δ ${durSign}${diff.durationDeltaSec.toFixed(2)}s</span>
      </div>
      <button class="theme-btn" id="theme-toggle" type="button">Light Alabaster</button>
    </div>
  </div>

  <div class="compare-meta">
    <div class="meta-card old">
      <div>
        <div class="meta-label">--- Base Timeline</div>
        <div class="meta-title">${escapeHtml(diff.oldSummary.name)}<span class="badge-fmt">${escapeHtml(diff.oldSummary.format)}</span></div>
      </div>
      <div class="meta-specs">
        <div>${diff.oldSummary.durationSec.toFixed(2)}s · ${diff.oldSummary.fps} fps</div>
        <div>${diff.oldSummary.resolution} · ${diff.oldSummary.clipCount} clips</div>
      </div>
    </div>
    <div class="meta-card new">
      <div>
        <div class="meta-label">+++ Revised Timeline</div>
        <div class="meta-title">${escapeHtml(diff.newSummary.name)}<span class="badge-fmt">${escapeHtml(diff.newSummary.format)}</span></div>
      </div>
      <div class="meta-specs">
        <div>${diff.newSummary.durationSec.toFixed(2)}s · ${diff.newSummary.fps} fps</div>
        <div>${diff.newSummary.resolution} · ${diff.newSummary.clipCount} clips</div>
      </div>
    </div>
  </div>

  <div class="section">
    <div class="section-head">
      <h2>Synchronized Multi-Track Comparison</h2>
      <div class="legend">
        <span><i class="dot" style="background:var(--green)"></i>Added</span>
        <span><i class="dot" style="background:var(--red)"></i>Removed</span>
        <span><i class="dot" style="background:var(--amber)"></i>Trimmed / Retimed / Edited</span>
        <span><i class="dot" style="background:var(--unchanged-top)"></i>Unchanged</span>
      </div>
    </div>
    <div class="timeline-stack" id="timeline-stack"></div>
  </div>

  <div class="section">
    <div class="section-head">
      <h2>Change Log (${diff.changes.length} clip changes · ${diff.markerChanges.length} marker changes)</h2>
      <div class="filters" id="filters">
        <button class="filter-btn active" data-filter="all">All</button>
        <button class="filter-btn" data-filter="added">Added (+${diff.stats.added})</button>
        <button class="filter-btn" data-filter="removed">Removed (-${diff.stats.removed})</button>
        <button class="filter-btn" data-filter="modified">Modified (~${diff.stats.modified})</button>
        <button class="filter-btn" data-filter="subtitle">Subtitles (${diff.stats.subtitleChanges})</button>
      </div>
    </div>
    <div class="diff-list" id="diff-list"></div>
  </div>
</div>

<script>
const DIFF = ${safeJson};
const maxDur = Math.max(DIFF.oldSummary.durationSec, DIFF.newSummary.durationSec, 1);

function esc(s) {
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function renderRuler() {
  const ticks = 6;
  let html = '<div class="ruler">';
  for (let i = 0; i <= ticks; i++) {
    const pct = (i / ticks) * 100;
    const sec = (maxDur * i) / ticks;
    const cls = i === 0 ? "ruler-tick first" : i === ticks ? "ruler-tick last" : "ruler-tick";
    html += '<span class="' + cls + '" style="left:' + pct.toFixed(2) + '%">' + sec.toFixed(1) + 's</span>';
  }
  html += '</div>';
  return html;
}

function renderTrackGroup(title, tracks) {
  let html = '<div class="stack-title"><span>' + esc(title) + '</span><span>0.0s → ' + maxDur.toFixed(2) + 's</span></div>';
  for (const t of tracks) {
    html += '<div class="track-row"><div class="track-label" title="' + esc(t.name) + '">' + esc(t.name) + '</div><div class="track-lane">';
    for (const c of t.clips) {
      const left = (c.startSec / maxDur) * 100;
      const width = Math.max(1.2, ((c.endSec - c.startSec) / maxDur) * 100);
      const label = c.text ? c.text : c.name;
      const speedBadge = Math.abs(c.speed - 1) > 0.01 ? '<span class="clip-speed">' + c.speed + 'x</span>' : '';
      html += '<div class="clip-block ' + c.status + '" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%" title="' + esc(label + ' (' + c.startSec + 's - ' + c.endSec + 's)') + '"><span style="overflow:hidden;text-overflow:ellipsis;">' + esc(label) + '</span>' + speedBadge + '</div>';
    }
    html += '</div></div>';
  }
  return html;
}

document.getElementById("timeline-stack").innerHTML =
  renderRuler() +
  renderTrackGroup("BEFORE · " + DIFF.oldSummary.name + " (" + DIFF.oldSummary.format.toUpperCase() + ")", DIFF.tracksBefore) +
  renderTrackGroup("AFTER · " + DIFF.newSummary.name + " (" + DIFF.newSummary.format.toUpperCase() + ")", DIFF.tracksAfter);

function renderChanges(filter) {
  const list = document.getElementById("diff-list");
  const rows = DIFF.changes.filter((ch) => {
    if (filter === "all") return true;
    if (filter === "subtitle") return ch.domain === "subtitle";
    return ch.kind === filter;
  });
  let html = "";
  for (const ch of rows) {
    const tc = ch.timecodeAfter || ch.timecodeBefore || "00:00:00:00";
    const track = ch.trackAfter || ch.trackBefore || ch.domain;
    const chips = (ch.deltas || []).filter((d) => d.field !== "text").map((d) => '<span class="delta-chip">' + esc(d.summary) + '</span>').join("");
    let subHtml = "";
    if (ch.domain === "subtitle") {
      if (ch.kind === "modified" && ch.textBefore !== ch.textAfter) {
        subHtml = '<div class="sub-diff"><div class="del">- ' + esc(ch.textBefore || "") + '</div><div class="ins">+ ' + esc(ch.textAfter || "") + '</div></div>';
      } else if (ch.kind === "added" && ch.textAfter) {
        subHtml = '<div class="sub-diff"><div class="ins">+ ' + esc(ch.textAfter) + '</div></div>';
      } else if (ch.kind === "removed" && ch.textBefore) {
        subHtml = '<div class="sub-diff"><div class="del">- ' + esc(ch.textBefore) + '</div></div>';
      }
    }
    html += '<div class="diff-row ' + ch.kind + '">'
      + '<span class="tag ' + ch.kind + '">' + ch.kind + '</span>'
      + '<span class="tc">' + esc(track) + '<br/>' + esc(tc) + '</span>'
      + '<div><strong>' + esc(ch.clipName) + '</strong>' + (chips ? '<div class="deltas">' + chips + '</div>' : '') + subHtml + '</div>'
      + '<span class="tc">' + esc(ch.domain) + '</span>'
      + '</div>';
  }
  if (filter === "all" && DIFF.markerChanges.length > 0) {
    for (const m of DIFF.markerChanges) {
      html += '<div class="diff-row ' + m.kind + '">'
        + '<span class="tag ' + m.kind + '">' + m.kind + '</span>'
        + '<span class="tc">Marker<br/>' + esc(m.timecode) + '</span>'
        + '<div><strong>' + esc(m.name) + '</strong><div class="tc">' + esc(m.note || "") + '</div></div>'
        + '<span class="tc">' + esc(m.color) + '</span>'
        + '</div>';
    }
  }
  list.innerHTML = html || '<div class="diff-row"><span></span><span></span><div class="tc">No changes in this filter.</div><span></span></div>';
}

renderChanges("all");
document.getElementById("filters").addEventListener("click", (e) => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;
  document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderChanges(btn.dataset.filter);
});

const toggleBtn = document.getElementById("theme-toggle");
toggleBtn.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  toggleBtn.textContent = next === "light" ? "Graphite Dark" : "Light Alabaster";
});
</script>
</body>
</html>
`;
}
