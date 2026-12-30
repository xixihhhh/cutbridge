/** Structural read-back audit. This is not a render or an editor compatibility test. */
import { missingLocalFile } from "./media-path.js";
import { isDeepStrictEqual } from "node:util";
import { decodeTimeline, encodeTimeline } from "./codecs.js";
import {
  type ClipTransition,
  type KeyframeChannel,
  type TimelineClip,
  type TimelineFormat,
  type TimelineIR,
  type TimelineMarker,
  type TrackKind,
  cloneTimelineIR,
  flattenTrackClips,
  hasAudioFade,
  hasClipKeyframes,
  isNonIdentityCrop,
  isNonIdentityTransform,
} from "./ir.js";
import { type RationalTime, formatTimecode, toSeconds } from "./rational.js";

export type FidelityLevel = "green" | "yellow" | "red";

export interface FidelityItem {
  level: FidelityLevel;
  category: "cuts" | "tracks" | "speed" | "audio" | "subtitles" | "transforms" |
    "effects" | "media" | "markers" | "transitions" | "keyframes" | "stills";
  feature: string;
  count: number;
  message: string;
  action?: string;
  clipIds?: string[];
  timecode?: string;
}

export interface FidelityReport {
  sourceFormat: TimelineFormat;
  targetFormat: TimelineFormat;
  score: number;
  grade: FidelityLevel;
  summary: { green: number; yellow: number; red: number; downgradedMarkersCount: number };
  items: FidelityItem[];
  generatedMarkers: TimelineMarker[];
}

export interface AuditOptions {
  checkMediaExists?: boolean;
  mediaRoot?: string;
  /** Actual target bytes. If omitted (inspect), perform a dry-run export. */
  serialized?: string;
  injectDowngradeMarkers?: boolean;
}

function domain(kind: TrackKind) {
  return kind === "voiceover" || kind === "bgm" ? "audio" : kind;
}

function near(a: number, b: number, epsilon = 0.000001): boolean {
  return Math.abs(a - b) <= epsilon;
}

function sameTime(a?: RationalTime, b?: RationalTime): boolean {
  return a && b ? near(toSeconds(a), toSeconds(b)) : a === b;
}

function sameTransition(a: ClipTransition, b?: ClipTransition): boolean {
  return !!b && a.type === b.type && sameTime(a.duration, b.duration) &&
    (!a.inOffset || sameTime(a.inOffset, b.inOffset)) &&
    (!a.outOffset || sameTime(a.outOffset, b.outOffset));
}

function markerKey(m: TimelineMarker) {
  return JSON.stringify([m.name, Math.round(toSeconds(m.time) * 1e6)]);
}

function scoreReport(
  sourceFormat: TimelineFormat,
  targetFormat: TimelineFormat,
  items: FidelityItem[],
  generatedMarkers: TimelineMarker[]
): FidelityReport {
  const green = items.filter((i) => i.level === "green").length;
  const yellow = items.filter((i) => i.level === "yellow").length;
  const red = items.filter((i) => i.level === "red").length;
  // Keep every concrete occurrence but avoid penalizing long edits for their length.
  const penalties = new Map<string, number>();
  for (const item of items) {
    const penalty = item.level === "red" ? 22 : item.level === "yellow" ? 8 : 0;
    penalties.set(item.category, Math.max(penalties.get(item.category) ?? 0, penalty));
  }
  const score = Math.max(0, 100 - [...penalties.values()].reduce((sum, n) => sum + n, 0));
  return {
    sourceFormat, targetFormat, score, grade: red ? "red" : yellow ? "yellow" : "green",
    summary: { green, yellow, red, downgradedMarkersCount: generatedMarkers.length },
    items, generatedMarkers,
  };
}

/** Compare actual serialized features, including when source and target formats match. */
export function auditConversionFidelity(
  ir: TimelineIR,
  targetFormat: TimelineFormat,
  opts: AuditOptions = {}
): FidelityReport {
  const items: FidelityItem[] = [];
  const generatedMarkers: TimelineMarker[] = [];
  const subOnly = ["srt", "vtt", "ass"].includes(targetFormat);
  const isPrivate = targetFormat === "manifest" || targetFormat === "otio";
  const markerKeys = new Set(ir.markers.map(markerKey));
  const passes = new Map<FidelityItem["category"], { feature: string; count: number }>();

  function pass(category: FidelityItem["category"], feature: string) {
    passes.set(category, { feature, count: (passes.get(category)?.count ?? 0) + 1 });
  }
  function loss(
    category: FidelityItem["category"], feature: string, message: string,
    clip?: TimelineClip, level: "yellow" | "red" = "yellow", action?: string
  ) {
    items.push({
      category, feature, message, level, count: 1, action,
      ...(clip ? { clipIds: [clip.id], timecode: formatTimecode(clip.timelineIn, ir.fps) } : {}),
    });
  }

  function review(id: string, name: string, note: string, time: RationalTime, color: TimelineMarker["color"] = "yellow") {
    if (subOnly || opts.injectDowngradeMarkers === false) return;
    const m: TimelineMarker = { id, name, note, time, color, origin: "cutbridge-downgrade" };
    const key = markerKey(m);
    if (markerKeys.has(key)) return;
    generatedMarkers.push(m);
    markerKeys.add(key);
  }

  for (const w of ir.importWarnings ?? []) {
    if (w.preservedIn === targetFormat) continue;
    items.push({
      level: w.severity ?? "yellow", category: w.category, feature: w.feature, message: w.message,
      count: 1, ...(w.clipId ? { clipIds: [w.clipId] } : {}),
    });
  }
  for (const asset of ir.assets) {
    if (!asset.path?.trim() || asset.missing || (opts.checkMediaExists && missingLocalFile(asset.path, opts.mediaRoot))) {
      loss("media", "Unlinked / missing media", asset.path || asset.name, undefined, "red",
        "Relink the source media before delivery.");
    }
  }

  let back: TimelineIR;
  try {
    back = decodeTimeline(opts.serialized ?? encodeTimeline(ir, targetFormat).content, targetFormat, { fps: ir.fps });
  } catch (err) {
    loss("cuts", "Target read-back failed", err instanceof Error ? err.message : String(err), undefined, "red");
    return scoreReport(ir.sourceFormat, targetFormat, items, generatedMarkers);
  }

  if (targetFormat === "otio" && back.tracks.length > ir.tracks.length) {
    loss("tracks", "Overlapping edits split across tracks",
      "OTIO needs parallel tracks for simultaneous clips. Check layer order and caption placement.");
  }

  function auditMarkers(input: TimelineMarker[], actual: TimelineMarker[], owner?: TimelineClip) {
    const remaining = [...actual];
    for (const m of input) {
      const i = remaining.findIndex((other) => markerKey(m) === markerKey(other));
      const found = i < 0 ? undefined : remaining.splice(i, 1)[0];
      const changes = !found ? ["missing or moved"] : [
        ...(m.note !== found.note ? ["note"] : []),
        ...(m.color !== found.color ? ["color"] : []),
        ...(m.duration && !sameTime(m.duration, found.duration) ? ["duration"] : []),
      ];
      if (changes.length) {
        loss("markers", owner ? "Clip marker changed" : "Timeline marker changed",
          `"${m.name}" (${m.id}) at ${formatTimecode(m.time, ir.fps)}: ${changes.join(", ")}.`, owner);
      } else pass("markers", "Markers");
    }
    for (const m of remaining) {
      loss("markers", "Unexpected marker", `Extra marker "${m.name}" at ${formatTimecode(m.time, ir.fps)}.`, owner);
    }
  }
  auditMarkers(ir.markers, back.markers);
  for (const track of ir.tracks) {
    if (!track.markers?.length) continue;
    const target = back.tracks.find((t) => t.id === track.id) ??
      back.tracks.find((t) => t.kind === track.kind && t.index === track.index);
    auditMarkers(track.markers, target?.markers ?? []);
  }
  if (ir.startTimecode && !/^00:00:00[:;]00$/.test(ir.startTimecode) && ir.startTimecode !== back.startTimecode) {
    loss("cuts", "Sequence start timecode changed", `${ir.startTimecode} → ${back.startTimecode ?? "unset"}.`);
  }

  const sourceAssets = new Map(ir.assets.map((a) => [a.id, a]));
  const targetAssets = new Map(back.assets.map((a) => [a.id, a]));
  const candidates = flattenTrackClips(back);
  const taken = new Set<TimelineClip>();
  // An adapter may regenerate IDs. Limit fallbacks to the same media domain
  // and consume each output instance at most once, even for repeated shots.
  const byId = new Map(candidates.map((e) => [e.clip.id, e]));
  const byTime = new Map<string, typeof candidates>();
  const byMedia = new Map<string, typeof candidates>();
  const timeKey = (c: TimelineClip) => toSeconds(c.timelineIn).toFixed(6);
  for (const e of candidates) {
    const time = timeKey(e.clip);
    const media = e.clip.sourcePath || e.clip.text || e.clip.name;
    if (!byTime.has(time)) byTime.set(time, []);
    if (!byMedia.has(media)) byMedia.set(media, []);
    byTime.get(time)!.push(e);
    byMedia.get(media)!.push(e);
  }
  for (const { track, clip } of flattenTrackClips(ir)) {
    const kind = domain(track.kind);
    // A manifest shot can have an empty source_uri and no asset entry at all.
    if (opts.checkMediaExists && ir.sourceFormat === "manifest" && kind === "video" && !clip.assetId && !clip.sourcePath) {
      loss("media", "Unlinked / missing media", clip.name, clip, "red", "Set source_uri before delivery.");
    }
    const sameKind = (e: typeof candidates[number]) => !taken.has(e.clip) && domain(e.track.kind) === kind;
    const idMatch = byId.get(clip.id);
    const timed = byTime.get(timeKey(clip)) ?? [];
    const media = byMedia.get(clip.sourcePath || clip.text || clip.name) ?? [];
    const match = idMatch && sameKind(idMatch) ? idMatch :
      timed.find((e) => sameKind(e) && e.clip.sourcePath === clip.sourcePath && e.clip.text === clip.text) ??
      media.find(sameKind) ?? timed.find(sameKind);
    const out = match?.clip;
    if (out) taken.add(out);
    const still = sourceAssets.get(clip.assetId ?? "")?.mediaType === "image" || clip.metadata?.media_kind === "image";
    const category = kind === "subtitle" ? "subtitles" : kind === "audio" ? "audio" : kind === "overlay" ? "tracks" : "cuts";
    const label = `"${clip.name}" (${clip.id})`;
    const timeChanged = !out || !sameTime(clip.timelineIn, out.timelineIn) || !sameTime(clip.timelineOut, out.timelineOut);
    if (still) {
      if (timeChanged || (targetAssets.get(out?.assetId ?? "")?.mediaType !== "image" && out?.metadata?.media_kind !== "image") ||
          clip.sourcePath !== out?.sourcePath) {
        loss("stills", "Still image missing or degraded", `${label} no longer has its original image, media type or duration.`,
          clip, !out && !subOnly && kind === "video" ? "red" : "yellow");
      } else pass("stills", "Still images");
    }
    if (out && kind === "overlay" && targetFormat === "edl") {
      loss("tracks", "Overlay tracks flattened in strict CMX 3600 EDL readers",
        label + " needs the CutBridge lane comment to recover its layer.", clip);
      review("cb-overlay-" + clip.id, "[CutBridge] Check overlay in EDL: " + clip.name,
        "Confirm the overlay on " + track.name + " after import.", clip.timelineIn, "orange");
    }
    if (!out) {
      const feature = targetFormat === "edl" && kind === "overlay" ? "Overlay tracks flattened in CMX 3600 EDL" :
        targetFormat === "edl" && kind === "subtitle" ? "Subtitles require sidecar SRT in EDL" : "Clip omitted";
      loss(category, feature, `${label} on ${track.name} is absent from ${targetFormat}.`, clip,
        !subOnly && targetFormat !== "edl" && (kind === "video" || kind === "audio") ? "red" : "yellow");
      if (kind === "overlay" && targetFormat === "edl") {
        review(`cb-overlay-${clip.id}`, `[CutBridge] Overlay clip omitted in EDL: ${clip.name}`,
          `Rebuild the overlay on ${track.name}.`, clip.timelineIn, "orange");
      }
    } else {
      if (timeChanged) {
        loss(category, "Clip timing changed", `${label} ${toSeconds(clip.timelineIn)}–${toSeconds(clip.timelineOut)}s became ${toSeconds(out.timelineIn)}–${toSeconds(out.timelineOut)}s.`, clip);
      } else pass(category, "Clip intervals");
      if (clip.text && clip.text !== out.text) loss("subtitles", "Caption changed", `${label} lost or changed its text.`, clip);
      if (Boolean(track.muted) !== Boolean(match?.track.muted) || clip.enabled !== out.enabled) {
        loss("tracks", "Mute or visibility changed", label, clip);
      }
      if (clip.sourcePath && clip.sourcePath !== out.sourcePath) {
        loss("media", "Source reference changed", `${label} ${clip.sourcePath} → ${out.sourcePath || "unlinked"}.`, clip, out.sourcePath ? "yellow" : "red");
      }
      if (targetFormat === "otio" && clip.metadata?.otioMediaReferences &&
          (!isDeepStrictEqual(clip.metadata.otioMediaReferences, out.metadata?.otioMediaReferences) ||
           clip.metadata.activeMediaReferenceKey !== out.metadata?.activeMediaReferenceKey)) {
        loss("media", "OTIO media references changed", `${label} active key or reference payload changed.`, clip);
      }
      if (kind !== "subtitle" && !still && (!sameTime(clip.sourceIn, out.sourceIn) || !sameTime(clip.sourceOut, out.sourceOut))) {
        loss("cuts", "Source range changed", `${label} source ${toSeconds(clip.sourceIn)}–${toSeconds(clip.sourceOut)}s became ${toSeconds(out.sourceIn)}–${toSeconds(out.sourceOut)}s.`, clip);
      }
    }

    if ((!out && clip.speed !== 1) || (out && !near(clip.speed, out.speed))) {
      loss("speed", "Playback speed changed", `${label} ${clip.speed}× → ${out ? out.speed + "×" : "omitted"}.`, clip);
    }
    if (clip.speedPoints?.length && !isDeepStrictEqual(clip.speedPoints, out?.speedPoints)) {
      loss("speed", "Speed curve changed", `${label} lost or changed its ${clip.speedPoints.length} speed points.`, clip);
    }
    for (const side of ["transitionIn", "transitionOut"] as const) {
      const tr = clip[side];
      if (!tr) continue;
      if (!sameTransition(tr, out?.[side])) {
        const offsets = tr.inOffset && tr.outOffset ? `, offsets ${toSeconds(tr.inOffset)}/${toSeconds(tr.outOffset)}s` : "";
        loss("transitions", "Transition missing or changed", `${label} ${side} "${tr.type}" (${toSeconds(tr.duration)}s${offsets}).`, clip);
      } else pass("transitions", "Transition type and duration");
    }
    const remainingEffects = [...(out?.effects ?? [])];
    for (const effect of clip.effects ?? []) {
      const i = remainingEffects.findIndex((other) => other.id === effect.id && other.name === effect.name &&
        other.category === effect.category && other.sourceFormat === effect.sourceFormat &&
        other.capcutBucket === effect.capcutBucket && isDeepStrictEqual(other.capcutPlacement, effect.capcutPlacement) &&
        isDeepStrictEqual(other.params, effect.params));
      if (i >= 0) remainingEffects.splice(i, 1);
      const opaque = isPrivate && ir.sourceFormat !== targetFormat;
      if (i < 0 || opaque) {
        const description = `${label} used ${effect.category} "${effect.name}" (${effect.id}).`;
        loss("effects", i < 0 ? "Effect missing or changed" : "Effect stored as metadata",
          `${description} ${i < 0 ? "Original effect was not recovered." : "The target editor may ignore it."}`, clip,
          "yellow", "Reapply the effect or render it into the source.");
        if (targetFormat !== "manifest" || i < 0) {
          review(`cb-fx-${effect.id}-${clip.id}`, `[CutBridge] Downgraded ${effect.sourceFormat} ${effect.category}: ${effect.name}`,
            `${description} Re-apply a native equivalent in ${targetFormat}.`, clip.timelineIn);
        }
      } else pass("effects", "Effect references and parameters");
    }
    for (const effect of remainingEffects) {
      loss("effects", "Unexpected effect", `${label} now has ${effect.name} (${effect.id}).`, clip);
    }

    const privateOnly = isPrivate && ir.sourceFormat !== targetFormat;
    if (hasClipKeyframes(clip.keyframes)) {
      for (const channel of Object.keys(clip.keyframes!) as KeyframeChannel[]) {
        const original = clip.keyframes![channel] ?? [];
        const actual = out?.keyframes?.[channel] ?? [];
        const changed: string[] = [];
        for (let i = 0; i < Math.max(original.length, actual.length); i++) {
          const a = original[i];
          const b = actual[i];
          if (!a || !b || !sameTime(a.offset, b.offset) || !near(a.value, b.value, 0.00001) ||
              (a.interpolation ?? "linear") !== (b.interpolation ?? "linear")) {
            const point = (p: typeof a) => p ? `${toSeconds(p.offset)}s=${p.value} ${p.interpolation ?? "linear"}` : "absent";
            changed.push(`#${i + 1} ${point(a)} → ${point(b)}`);
          }
        }
        if (changed.length || privateOnly) {
          loss("keyframes", "Keyframes & audio fade audit",
            `${label} ${channel}: ${changed.length ? changed.join(", ") : "keyframes held only in metadata.cutbridge"}.`, clip);
        } else pass("keyframes", "Keyframes & audio fades");
      }
    }
    if (hasAudioFade(clip.audioFade) && (privateOnly ||
        !sameTime(clip.audioFade?.fadeIn, out?.audioFade?.fadeIn) ||
        !sameTime(clip.audioFade?.fadeOut, out?.audioFade?.fadeOut))) {
      loss("audio", "Keyframes & audio fade audit", `${label} fades changed or are metadata only.`, clip);
    }
    if (clip.volumeDb && (privateOnly || !out || !near(clip.volumeDb, out.volumeDb, 0.01))) {
      loss("audio", "Audio level changed or stored as metadata", `${label} gain ${clip.volumeDb} dB.`, clip);
    }
    if (isNonIdentityTransform(clip.transform) || isNonIdentityCrop(clip.crop) || clip.opacity !== 1) {
      const different = !out || !near(clip.opacity, out.opacity) ||
        (["x", "y", "scaleX", "scaleY", "rotation", "flipH", "flipV"] as const).some((key) => {
          const fallback = key === "scaleX" || key === "scaleY" ? 1 : 0;
          return !near(Number(clip.transform?.[key] ?? fallback), Number(out.transform?.[key] ?? fallback));
        }) ||
        (["left", "right", "top", "bottom"] as const).some((key) => !near(clip.crop?.[key] ?? 0, out.crop?.[key] ?? 0));
      if (different || privateOnly) {
        loss("transforms", "Transform, opacity or crop changed or stored as metadata", label, clip);
        if (different && targetFormat === "edl") {
          review(`cb-transform-${clip.id}`, `[CutBridge] Downgraded transform on ${clip.name}`,
            `Rebuild the transform on ${label}.`, clip.timelineIn);
        }
      } else pass("transforms", "Transforms, opacity and crop");
    }
    auditMarkers(clip.markers ?? [], out?.markers ?? [], clip);
  }

  for (const [category, { feature, count }] of passes) {
    if (items.some((i) => i.category === category)) continue;
    items.push({ level: "green", category, feature, count, message: `${count} matched on CutBridge read-back.` });
  }
  return scoreReport(ir.sourceFormat, targetFormat, items, generatedMarkers);
}

/** Return a clone with the requested, idempotent review markers added. */
export function applyDowngradeMarkers(ir: TimelineIR, report: FidelityReport): TimelineIR {
  if (!report.generatedMarkers.length) return ir;
  const out = cloneTimelineIR(ir);
  const keys = new Set(out.markers.map(markerKey));
  for (const m of report.generatedMarkers) {
    if (keys.has(markerKey(m))) continue;
    out.markers.push(m);
    keys.add(markerKey(m));
  }
  return out;
}

/** Portable structural loss report. Never implies that a commercial editor rendered the file. */
export function conversionLoss(report: FidelityReport) {
  const items = report.items.flatMap((item, index) => item.level === "green" ? [] : [{
    path: "/items/" + index,
    code: item.feature.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "UNSUPPORTED",
    severity: item.level === "red" ? "block" : "review",
    count: item.count,
    message: item.message,
    ...(item.action ? { fallback: item.action } : {}),
    ...(item.clipIds ? { clipIds: item.clipIds } : {}),
  }]);
  return {
    schema: "cutbridge.loss.v1" as const,
    target: report.targetFormat,
    items,
    readback: { grade: report.grade, score: report.score,
      status: report.grade === "red" ? "block" : report.grade === "yellow" ? "review" : "pass" },
  };
}
