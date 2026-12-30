/**
 * OpenTimelineIO (`.otio` JSON schema) bidirectional adapter.
 *
 * Clip.2 active and alternate references, Marker.2 ranges, legacy Clip.1 input.
 * Keep the time a clip occupies separate from its sampled media span.
 */
import { dialogueIdentity } from "./dialogues.js";
import { basename } from "node:path";
import {
  type AudioFade,
  type ClipTransition,
  type ClipCrop,
  type ClipKeyframes,
  type MarkerColor,
  type MediaAsset,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  type ImportWarning,
  clipTimelineDuration,
  hasAudioFade,
  hasClipKeyframes,
  isNonIdentityCrop,
  preserveSequenceEnd,
  synthesizeReelName,
} from "../core/ir.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  frameRateFromNumber,
  frameRateToNumber,
  fromFrames,
  scaleRational,
  subRational,
  fromSeconds,
  formatTimecode,
  parseTimecode,
  maxRational,
  minRational,
  toSeconds,
  zeroTime,
} from "../core/rational.js";

function asRec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function otioTimeToRational(raw: unknown, fallbackFps: FrameRate): RationalTime {
  const r = asRec(raw);
  if (!r) return zeroTime(fallbackFps.num);
  if (typeof r.value === "number" && !Number.isSafeInteger(Math.round(r.value))) {
    throw new Error("Unsafe time value in OTIO. Use a finite frame count within exact integer precision.");
  }
  const val = typeof r.value === "number" && Number.isFinite(r.value) ? r.value : 0;
  const rate = typeof r.rate === "number" && Number.isFinite(r.rate) && r.rate > 0 ? r.rate : frameRateToNumber(fallbackFps);
  const fps = frameRateFromNumber(rate);
  return Number.isInteger(val) ? fromFrames(val, fps) : fromSeconds(val / rate);
}

function rationalToOtioTime(rt: RationalTime, fps: FrameRate): Record<string, unknown> {
  const rate = frameRateToNumber(fps);
  return {
    OTIO_SCHEMA: "RationalTime.1",
    rate,
    value: (rt.value * fps.num) / (rt.rate * fps.den),
  };
}

function otioColorToMarkerColor(color?: string): MarkerColor {
  const c = (color ?? "").toUpperCase();
  if (c === "YELLOW") return "yellow";
  if (c === "RED") return "red";
  if (c === "GREEN") return "green";
  if (c === "ORANGE") return "orange";
  if (c === "CYAN") return "cyan";
  if (c === "MAGENTA" || c === "PINK") return "pink";
  if (c === "PURPLE") return "purple";
  return "blue";
}

function markerColorToOtio(color: MarkerColor): string {
  switch (color) {
    case "yellow":
      return "YELLOW";
    case "red":
      return "RED";
    case "green":
      return "GREEN";
    case "orange":
      return "ORANGE";
    case "cyan":
      return "CYAN";
    case "pink":
      return "MAGENTA";
    case "purple":
      return "PURPLE";
    default:
      return "BLUE";
  }
}

function targetUrlToPath(url: string): string {
  if (!url) return "";
  if (!url.startsWith("file://")) return url;
  try {
    const u = new URL(url);
    let p = decodeURIComponent(u.pathname);
    if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
    return p;
  } catch {
    return url.replace(/^file:\/\//, "");
  }
}

function pathToTargetUrl(filePath: string): string {
  if (!filePath) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(filePath)) return filePath;
  const normalized = filePath.replace(/\\/g, "/");
  if (!normalized.startsWith("/") && !/^[A-Za-z]:\//.test(normalized)) return normalized;
  const prefixed = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return `file://${prefixed
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/")
    .replace(/%3A/gi, ":")}`;
}

type OtioNode = Record<string, unknown>;

function nodes(value: unknown): OtioNode[] {
  return asArr(value).map(asRec).filter((node) => node !== null);
}

function isSchema(node: OtioNode, type: string) {
  return typeof node.OTIO_SCHEMA === "string" && node.OTIO_SCHEMA.startsWith(type + ".");
}

function rangeRate(node: OtioNode): number | undefined {
  const rate = asRec(asRec(node.source_range)?.duration)?.rate;
  if (typeof rate === "number" && rate > 0) return rate;
  for (const child of nodes(node.children)) {
    const found = rangeRate(child);
    if (found) return found;
  }
}

function markerFromOtio(m: OtioNode, fps: FrameRate, id: string): TimelineMarker {
  const range = asRec(m.marked_range ?? m.range);
  const metadata = asRec(m.metadata) ?? {};
  const name = typeof m.name === "string" ? m.name : id;
  return {
    id: typeof metadata.id === "string" ? metadata.id : id,
    name,
    note: typeof m.comment === "string" && m.comment ? m.comment : String(metadata.note ?? ""),
    time: otioTimeToRational(range?.start_time, fps),
    ...(range?.duration ? { duration: otioTimeToRational(range.duration, fps) } : {}),
    color: otioColorToMarkerColor(typeof m.color === "string" ? m.color : undefined),
    origin: metadata.origin === "relink" ? "relink" :
      metadata.origin === "cutbridge-downgrade" || name.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
  };
}

function markerToOtio(m: TimelineMarker, fps: FrameRate) {
  return {
    OTIO_SCHEMA: "Marker.2",
    name: m.name,
    color: markerColorToOtio(m.color),
    comment: m.note,
    marked_range: {
      OTIO_SCHEMA: "TimeRange.1",
      start_time: rationalToOtioTime(m.time, fps),
      duration: rationalToOtioTime(m.duration ?? zeroTime(fps.num), fps),
    },
    metadata: { id: m.id, note: m.note, origin: m.origin ?? "user" },
  };
}

/** Read both legacy single-reference clips and the modern Clip.2 schema. */
export function parseOtio(rawInput: string | OtioNode, opts?: { name?: string }): TimelineIR {
  const root = typeof rawInput === "string" ? asRec(JSON.parse(rawInput)) : rawInput;
  if (!root || !isSchema(root, "Timeline")) {
    throw new Error("Invalid OTIO JSON: expected OTIO_SCHEMA starting with 'Timeline.'");
  }
  const stack = asRec(root.tracks);
  if (!stack) throw new Error("Invalid OTIO JSON: timeline has no track stack");
  const rootMeta = asRec(root.metadata) ?? {};
  const cbMeta = asRec(rootMeta.cutbridge) ?? {};
  const cbFps = asRec(cbMeta.fps);
  const globalStart = asRec(root.global_start_time);
  const fallbackRate = Number(cbFps?.num) / Number(cbFps?.den) || Number(rootMeta.fps) || rangeRate(stack) || 30;
  const fps = frameRateFromNumber(Number(globalStart?.rate) || fallbackRate,
    typeof cbFps?.dropFrame === "boolean" ? cbFps.dropFrame : undefined);
  const width = typeof cbMeta.width === "number" ? cbMeta.width : 1920;
  const height = typeof cbMeta.height === "number" ? cbMeta.height : 1080;
  const zero = zeroTime(fps.num);
  const readTime = (raw: unknown) => otioTimeToRational(raw, fps);
  const assets: MediaAsset[] = [];
  const assetByUrl = new Map<string, MediaAsset>();
  const tracks: TimelineTrack[] = [];
  const importWarnings: ImportWarning[] = [];
  let markerIndex = 0;
  const readMarkers = (raw: unknown) => nodes(raw).map((m) => markerFromOtio(m, fps, `m-${++markerIndex}`));
  const markers: TimelineMarker[] = [];
  let vIdx = 0, aIdx = 0, subIdx = 0, clipIndex = 0;

  function parseClip(item: OtioNode, kind: TrackKind, cursor: RationalTime): TimelineClip {
    const itemMeta = asRec(item.metadata) ?? {};
    const data = asRec(itemMeta.cutbridge) ?? {};
    clipIndex++;
    const id = typeof data.id === "string" ? data.id : `otio-c-${clipIndex}`;
    const refs = asRec(item.media_references);
    const requested = typeof item.active_media_reference_key === "string" ? item.active_media_reference_key : "DEFAULT_MEDIA";
    const active = refs && !asRec(refs[requested]) ? Object.keys(refs)[0] ?? requested : requested;
    const ref = asRec(refs?.[active]) ?? asRec(item.media_reference);
    if (active !== requested) importWarnings.push({
      category: "media", feature: "Missing active reference", clipId: id, severity: "red",
      message: `${id}: missing "${requested}", using "${active}" for inspection.`,
    });
    if (refs && Object.keys(refs).length > 1) importWarnings.push({
      category: "media", feature: "Alternate media references", preservedIn: "otio", clipId: id,
      message: `${id}: only active key "${active}" is mapped outside OTIO. Other keys: ${Object.keys(refs).filter((k) => k !== active).join(", ")}.`,
    });
    const available = asRec(ref?.available_range);
    const range = asRec(item.source_range) ?? available;
    const sourceIn = readTime(range?.start_time);
    const duration = readTime(range?.duration);
    if (!range?.duration) importWarnings.push({
      category: "cuts", severity: "red", feature: "Unknown clip duration", clipId: id,
      message: `${id} has neither a source range nor an available range.`,
    });

    let speed = 1;
    const nativeEffects: NonNullable<TimelineClip["effects"]> = [];
    for (const [i, eff] of nodes(item.effects).entries()) {
      if (eff.enabled !== false && (isSchema(eff, "FreezeFrame") || isSchema(eff, "LinearTimeWarp"))) {
        speed *= isSchema(eff, "FreezeFrame") ? 0 : Number(eff.time_scalar ?? 1);
        continue;
      }
      nativeEffects.push({
        id: `${id}-effect-${i}`, name: String(eff.name || eff.effect_name || eff.OTIO_SCHEMA),
        category: "effect", sourceFormat: "otio", params: eff,
      });
    }
    if (speed < 0) importWarnings.push({
      category: "speed", feature: "Reverse playback", clipId: id,
      message: `${id}: the negative scalar is retained in OTIO, but reverse sampling is approximated in the flat source range.`,
    });
    // The reference library uses source_range.duration for track occupancy.
    // A 120-frame clip at 2× still occupies 120 frames and samples 240.
    const sourceSpan = speed === 0 ? fromFrames(1, fps) : scaleRational(duration, Math.abs(speed));
    const sourceOut = addRational(sourceIn, sourceSpan);
    const sourcePath = typeof ref?.target_url === "string" && ref.target_url ? targetUrlToPath(ref.target_url) : undefined;
    const refMeta = asRec(ref?.metadata);
    const generator = asRec(ref?.parameters);
    const text = typeof data.text === "string" ? data.text : typeof generator?.text === "string" ? generator.text : undefined;
    let asset: MediaAsset | undefined;
    if (sourcePath) {
      const audio = kind === "audio" || kind === "voiceover" || kind === "bgm";
      const mediaType = audio ? "audio" : data.mediaType === "image" ? "image" : "video";
      const key = `${mediaType}:${sourcePath}`;
      asset = assetByUrl.get(key);
      if (!asset) {
        asset = {
          id: `asset-${assets.length + 1}`,
          name: String(ref?.name || basename(sourcePath) || id),
          path: sourcePath,
          mediaType,
          reelName: String(refMeta?.reel_name || asRec(refMeta?.Resolve)?.ReelName || synthesizeReelName(sourcePath)),
          duration: available?.duration ? readTime(available.duration) : sourceOut,
          width: audio ? undefined : width,
          height: audio ? undefined : height,
          hasVideo: !audio,
          hasAudio: mediaType !== "image",
        };
        assets.push(asset);
        assetByUrl.set(key, asset);
      } else if (!available?.duration) asset.duration = maxRational(asset.duration, sourceOut);
    } else if (!text) {
      importWarnings.push({
        category: "media", feature: "No directly relinkable media", clipId: id,
        message: `${id}: ${ref?.OTIO_SCHEMA ?? "missing reference"} has no target URL.`,
        severity: !ref || isSchema(ref, "MissingReference") ? "red" : "yellow",
      });
    }
    const effects = [...nativeEffects, ...(Array.isArray(data.effects) ? data.effects : [])];
    const clipMarkers = readMarkers(item.markers);
    return {
      id, name: String(item.name || text || asset?.name || id), assetId: asset?.id, sourcePath,
      reelName: typeof data.reelName === "string" ? data.reelName : asset?.reelName,
      sourceIn, sourceOut, timelineIn: cursor, timelineOut: addRational(cursor, duration), speed,
      volumeDb: typeof data.volumeDb === "number" ? data.volumeDb : 0,
      opacity: typeof data.opacity === "number" ? data.opacity : 1,
      enabled: item.enabled !== false,
      ...(asRec(data.transform) ? { transform: data.transform as TimelineClip["transform"] } : {}),
      ...(asRec(data.crop) ? { crop: data.crop as unknown as ClipCrop } : {}),
      ...(asRec(data.keyframes) ? { keyframes: data.keyframes as unknown as ClipKeyframes } : {}),
      ...(asRec(data.audioFade) ? { audioFade: data.audioFade as unknown as AudioFade } : {}),
      ...(text ? { text } : {}),
      ...(effects.length ? { effects } : {}),
      ...(clipMarkers.length ? { markers: clipMarkers } : {}),
      metadata: {
        otioMediaReferences: refs ?? (ref ? { [active]: ref } : undefined),
        activeMediaReferenceKey: active,
        otioMetadata: itemMeta,
        ...(text && asRec(data.dialogue) ? { dialogue: data.dialogue } : {}),
      },
    };
  }

  /** Projects a container's source window into parent time. Only descendants
   * created in this call are clipped, never earlier tracks at the same level. */
  function projectContainer(node: OtioNode, base: RationalTime, read: (origin: RationalTime) => RationalTime) {
    for (const effect of nodes(node.effects)) importWarnings.push({
      category: "effects", feature: "Container effect omitted",
      message: `${node.name || node.OTIO_SCHEMA}: ${effect.name || effect.effect_name || effect.OTIO_SCHEMA} is not a clip effect.`,
    });
    const range = asRec(node.source_range);
    if (!range?.duration) return read(base);
    const start = readTime(range.start_time);
    const duration = readTime(range.duration);
    if (compareRational(addRational(start, duration), zero) < 0) {
      importWarnings.push({ category: "cuts", feature: "Container trim",
        message: `${node.name || node.OTIO_SCHEMA}: the entire source window precedes this container. Review its time origin.` });
      return read(base);
    }
    const end = addRational(base, duration);
    const firstTrack = tracks.length;
    const firstMarker = markers.length;
    const untrimmedEnd = read(subRational(base, start));
    if (!start.value && compareRational(end, untrimmedEnd) === 0) return end;
    const visible = (t: RationalTime) => compareRational(t, base) >= 0 && compareRational(t, end) < 0;
    const children = tracks.slice(firstTrack);
    for (const track of children) {
      track.clips = track.clips.filter(clip => {
        if (compareRational(clip.timelineOut, base) <= 0 || compareRational(clip.timelineIn, end) >= 0) return false;
        const begin = maxRational(base, clip.timelineIn);
        const finish = minRational(end, clip.timelineOut);
        const left = subRational(begin, clip.timelineIn);
        const right = subRational(clip.timelineOut, finish);
        if (left.value) delete clip.transitionIn;
        if (right.value) delete clip.transitionOut;
        if (clip.speed !== 0 && (left.value || right.value)) {
          clip.sourceIn = addRational(clip.sourceIn, scaleRational(clip.speed > 0 ? left : right, Math.abs(clip.speed)));
          clip.sourceOut = subRational(clip.sourceOut, scaleRational(clip.speed > 0 ? right : left, Math.abs(clip.speed)));
        }
        clip.timelineIn = begin;
        clip.timelineOut = finish;
        // A cut exactly on a window edge can lose its neighbour. Retain
        // only the visible side instead of inventing a new outside handle.
        for (const side of ["transitionIn", "transitionOut"] as const) {
          const tr = clip[side];
          if (!tr?.inOffset || !tr.outOffset) continue;
          const cut = side === "transitionIn" ? begin : finish;
          const inOffset = minRational(tr.inOffset, subRational(cut, base));
          const outOffset = minRational(tr.outOffset, subRational(end, cut));
          const length = addRational(inOffset, outOffset);
          if (compareRational(length, tr.duration) === 0) continue;
          clip[side] = length.value ? { ...tr, inOffset, outOffset, duration: length } : undefined;
          importWarnings.push({ category: "transitions", feature: "Transition trimmed at container edge", clipId: clip.id,
            message: `${clip.name}: review the portion of ${tr.type} inside the parent trim.` });
        }
        return true;
      });
      track.markers = track.markers?.filter(m => visible(m.time));
      delete track.trailingGap;
    }
    const nestedMarkers = markers.splice(firstMarker);
    markers.push(...nestedMarkers.filter(m => visible(m.time)));
    if (children.length) preserveSequenceEnd(children, end);
    return end;
  }

  function parseTrack(node: OtioNode, base: RationalTime, disabled = false): RationalTime {
    return projectContainer(node, base, origin => readTrack(node, origin, disabled));
  }

  function readTrack(node: OtioNode, base: RationalTime, disabled: boolean): RationalTime {
    const metadata = asRec(node.metadata) ?? {};
    const cb = asRec(metadata.cutbridge) ?? {};
    const name = String(node.name ?? "");
    let kind: TrackKind;
    if (typeof cb.kind === "string") kind = cb.kind as TrackKind;
    else if (node.kind === "Audio") kind = /bgm|music/i.test(name) ? "bgm" : /voice|vo/i.test(name) ? "voiceover" : "audio";
    else if (/sub|caption|text/i.test(name)) kind = "subtitle";
    else kind = vIdx === 0 ? "video" : "overlay";

    const index = kind === "video" || kind === "overlay" ? vIdx++ : kind === "subtitle" ? subIdx++ : aIdx++;
    const track: TimelineTrack = {
      id: typeof cb.id === "string" ? cb.id : `otio-t-${tracks.length + 1}`,
      name: name || `${kind.toUpperCase()} ${index + 1}`,
      kind, index: typeof cb.index === "number" ? cb.index : index,
      muted: disabled || node.enabled === false, clips: [],
      markers: readMarkers(node.markers).map(m => ({ ...m, time: addRational(base, m.time) })),
      metadata: { otioMetadata: metadata },
    };
    tracks.push(track);
    let cursor = base;
    let transition: TimelineClip["transitionIn"];
    let previous: TimelineClip | undefined;
    for (const item of nodes(node.children)) {
      if (isSchema(item, "Transition")) {
        const inOffset = readTime(item.in_offset);
        const outOffset = readTime(item.out_offset);
        transition = {
          type: String(item.transition_type ?? "SMPTE_Dissolve"),
          duration: addRational(inOffset, outOffset), inOffset, outOffset,
        };
        if (previous) previous.transitionOut = transition;
        else importWarnings.push({ category: "transitions", feature: "Unanchored transition",
          message: `${track.name} ${transition.type} has no preceding clip. Its placement may change.` });
        continue;
      }
      if (isSchema(item, "Clip")) {
        const clip = parseClip(item, kind, cursor);
        if (transition) clip.transitionIn = transition;
        track.clips.push(clip);
        previous = clip;
        cursor = clip.timelineOut;
      } else {
        previous = undefined;
        if (isSchema(item, "Gap")) {
          cursor = addRational(cursor, readTime(asRec(item.source_range)?.duration));
          if (nodes(item.markers).length) importWarnings.push({ category: "markers", feature: "Gap markers omitted",
            message: `${track.name}: ${nodes(item.markers).map((m) => m.name).join(", ")}.` });
        } else if (isSchema(item, "Stack") || isSchema(item, "Track")) {
          cursor = parseNested(item, cursor, track.muted);
        } else {
          importWarnings.push({ category: "cuts", feature: "Unsupported OTIO item", severity: "red",
            message: `${track.name}: omitted ${item.OTIO_SCHEMA}.` });
          cursor = addRational(cursor, readTime(asRec(item.source_range)?.duration));
        }
      }
      transition = undefined;
    }
    if (transition) importWarnings.push({
      category: "transitions", feature: "End transition", message: `${track.name} ends with ${transition.type}. Verify the final handle.`,
    });
    const last = track.clips.at(-1)?.timelineOut ?? zero;
    if (compareRational(cursor, last) > 0) track.trailingGap = subRational(cursor, last);
    // OTIO keeps the first clip at zero. Its opening handle contributes to
    // track duration, while only the outgoing handle extends the final cut.
    const head = track.clips[0]?.transitionIn?.inOffset;
    if (head && compareRational(track.clips[0]!.timelineIn, base) === 0) cursor = addRational(cursor, head);
    if (transition?.outOffset) cursor = addRational(cursor, transition.outOffset);
    return cursor;
  }

  function parseNested(node: OtioNode, base: RationalTime, disabled = false): RationalTime {
    importWarnings.push({
      category: "tracks", feature: "Nested OTIO Stack / Track flattened",
      message: `${node.name || node.OTIO_SCHEMA} at ${toSeconds(base)}s expands to absolute tracks; parent grouping is lost.`,
    });
    if (isSchema(node, "Track")) return parseTrack(node, base, disabled);
    return parseStack(node, base, disabled);
  }

  function parseStack(node: OtioNode, base: RationalTime, disabled = false): RationalTime {
    return projectContainer(node, base, origin => readStack(node, origin, disabled));
  }

  function readStack(node: OtioNode, base: RationalTime, disabled: boolean): RationalTime {
    for (const m of readMarkers(node.markers)) markers.push({ ...m, time: addRational(base, m.time) });
    let end = base;
    for (const child of nodes(node.children)) {
      const muted = disabled || node.enabled === false;
      const childEnd = isSchema(child, "Track") ? parseTrack(child, base, muted) :
        isSchema(child, "Stack") ? parseNested(child, base, muted) :
          parseTrack({ kind: "Video", children: [child] }, base, muted);
      end = maxRational(end, childEnd);
    }
    return end;
  }
  const end = parseStack(stack, zero);
  preserveSequenceEnd(tracks, end);
  markers.push(...readMarkers(root.markers));
  return {
    schemaVersion: "1.0",
    id: typeof cbMeta.id === "string" ? cbMeta.id : `otio-${Date.now()}`,
    name: opts?.name || String(root.name || "OTIO Timeline"),
    sourceFormat: "otio", fps, width, height, audioSampleRate: 48000,
    ...(globalStart ? { startTimecode: formatTimecode(readTime(globalStart), fps) } : {}),
    assets, tracks, markers, importWarnings,
    metadata: { otioGlobalStart: globalStart, otioMetadata: rootMeta, otioStackMetadata: stack.metadata },
  };
}

/** OTIO Track children are sequential. Move concurrent cues onto parallel
 * tracks so the preceding cue cannot push the next one past its edit point. */
function parallelTracks(track: TimelineTrack): TimelineTrack[] {
  const lanes: TimelineTrack[] = [{ ...track, clips: [] }];
  for (const clip of [...track.clips].sort((a, b) => compareRational(a.timelineIn, b.timelineIn))) {
    const lane = lanes.find(t => !t.clips.length || compareRational(t.clips.at(-1)!.timelineOut, clip.timelineIn) <= 0);
    if (lane) lane.clips.push(clip);
    else lanes.push({
      ...track, id: track.id + "-lane-" + (lanes.length + 1), name: track.name + " " + (lanes.length + 1),
      index: track.index + lanes.length, clips: [clip], markers: [], trailingGap: undefined,
    });
  }
  if (lanes.length > 1 && track.trailingGap) {
    const longest = lanes.reduce((a, b) => compareRational(a.clips.at(-1)!.timelineOut, b.clips.at(-1)!.timelineOut) >= 0 ? a : b);
    delete lanes[0]!.trailingGap;
    longest.trailingGap = track.trailingGap;
  }
  return lanes;
}

/** Serialize canonical TimelineIR as OpenTimelineIO JSON. */
export function serializeOtio(ir: TimelineIR): string {
  const fps = ir.fps;
  const zero = zeroTime(fps.num);
  const time = (rt: RationalTime) => rationalToOtioTime(rt, fps);
  const range = (start: RationalTime, duration: RationalTime) => ({
    OTIO_SCHEMA: "TimeRange.1", start_time: time(start), duration: time(duration),
  });
  const gap = (duration: RationalTime) => ({
    OTIO_SCHEMA: "Gap.1", name: "", source_range: range(zero, duration), effects: [], markers: [], metadata: {},
  });
  const assets = new Map(ir.assets.map((a) => [a.id, a]));
  const transition = (tr: ClipTransition, edge?: "head" | "tail") => {
    const inOffset = tr.inOffset ?? (tr.outOffset ? subRational(tr.duration, tr.outOffset) :
      edge === "tail" ? tr.duration : edge === "head" ? zero : scaleRational(tr.duration, 0.5));
    return {
      OTIO_SCHEMA: "Transition.1", name: tr.type, transition_type: tr.type,
      in_offset: time(inOffset), out_offset: time(tr.outOffset ?? subRational(tr.duration, inOffset)), metadata: {},
    };
  };
  const trackNodes = ir.tracks.flatMap(parallelTracks).map((track) => {
    const audio = track.kind === "audio" || track.kind === "voiceover" || track.kind === "bgm";
    const children: OtioNode[] = [];
    let cursor = zero;
    const sorted = track.clips;
    for (let index = 0; index < sorted.length; index++) {
      const clip = sorted[index]!;
      const hasGap = compareRational(clip.timelineIn, cursor) > 0;
      if (hasGap) children.push(gap(subRational(clip.timelineIn, cursor)));
      if (clip.transitionIn && (hasGap || !sorted[index - 1]?.transitionOut)) {
        children.push(transition(clip.transitionIn, children.length ? undefined : "head"));
      }
      const asset = assets.get(clip.assetId ?? "");
      const effects: OtioNode[] = [];
      if (clip.speed !== 1) {
        const name = clip.speed === 0 ? "FreezeFrame" : "LinearTimeWarp";
        effects.push({
          OTIO_SCHEMA: name + ".1", name, effect_name: name, time_scalar: clip.speed, enabled: true, metadata: {},
        });
      }
      const privateEffects = [];
      for (const fx of clip.effects ?? []) {
        if (fx.sourceFormat === "otio" && fx.params?.OTIO_SCHEMA) effects.push(fx.params);
        else privateEffects.push(fx);
      }
      const filePath = clip.sourcePath || asset?.path || "";
      const reelName = clip.reelName || asset?.reelName || (filePath ? synthesizeReelName(filePath) : undefined);
      const active = String(clip.metadata?.activeMediaReferenceKey || "DEFAULT_MEDIA");
      const refs = asRec(clip.metadata?.otioMediaReferences) ?? {};
      const existing = asRec(refs[active]);
      let reference: OtioNode;
      if (filePath) {
        if (existing && typeof existing.target_url === "string") {
          // Relink the active URL only. Preserve arbitrary alternate references
          // and native available ranges, including non-zero start timecodes.
          reference = targetUrlToPath(existing.target_url) === filePath ? existing :
            { ...existing, target_url: pathToTargetUrl(filePath) };
        } else {
          reference = {
            OTIO_SCHEMA: "ExternalReference.1", name: asset?.name || clip.name,
            target_url: pathToTargetUrl(filePath),
            available_range: range(zero, maxRational(asset?.duration ?? zero, clip.sourceOut)),
            metadata: reelName ? { reel_name: reelName, Resolve: { ReelName: reelName } } : {},
          };
        }
      } else if (clip.text !== undefined) {
        reference = {
          OTIO_SCHEMA: "GeneratorReference.1", name: "Text", generator_kind: "Text", metadata: {},
          ...existing, parameters: { ...asRec(existing?.parameters), text: clip.text },
        };
      } else reference = existing ?? { OTIO_SCHEMA: "MissingReference.1", name: clip.name, metadata: {} };

      const metadata = asRec(clip.metadata?.otioMetadata);
      children.push({
        OTIO_SCHEMA: "Clip.2",
        name: clip.name, enabled: clip.enabled,
        source_range: range(clip.sourceIn, clipTimelineDuration(clip)),
        media_references: { ...refs, [active]: reference },
        active_media_reference_key: active,
        effects, markers: (clip.markers ?? []).map((m) => markerToOtio(m, fps)),
        metadata: {
          ...metadata,
          cutbridge: {
            ...asRec(metadata?.cutbridge),
            id: clip.id, volumeDb: clip.volumeDb, opacity: clip.opacity, reelName,
            mediaType: asset?.mediaType,
            transform: clip.transform,
            crop: isNonIdentityCrop(clip.crop) ? clip.crop : undefined,
            keyframes: hasClipKeyframes(clip.keyframes) ? clip.keyframes : undefined,
            audioFade: hasAudioFade(clip.audioFade) ? clip.audioFade : undefined,
            text: clip.text,
            dialogue: clip.text ? dialogueIdentity(clip) : undefined,
            effects: privateEffects.length ? privateEffects : undefined,
          },
        },
      });
      if (clip.transitionOut) {
        const atEnd = index === sorted.length - 1 && !track.trailingGap?.value;
        children.push(transition(clip.transitionOut, atEnd ? "tail" : undefined));
      }
      cursor = clip.timelineOut;
    }
    if (track.trailingGap?.value) children.push(gap(track.trailingGap));
    const metadata = asRec(track.metadata?.otioMetadata);
    return {
      OTIO_SCHEMA: "Track.1", name: track.name, kind: audio ? "Audio" : "Video",
      enabled: !track.muted, children, effects: [], markers: (track.markers ?? []).map((m) => markerToOtio(m, fps)),
      metadata: { ...metadata, cutbridge: { ...asRec(metadata?.cutbridge), id: track.id, kind: track.kind, index: track.index } },
    };
  });
  const rootMeta = asRec(ir.metadata?.otioMetadata);
  const originalStart = asRec(ir.metadata?.otioGlobalStart);
  const start = originalStart ? otioTimeToRational(originalStart, fps) :
    ir.startTimecode ? parseTimecode(ir.startTimecode, fps) : zero;
  const doc = {
    OTIO_SCHEMA: "Timeline.1", name: ir.name,
    global_start_time: time(start),
    tracks: {
      OTIO_SCHEMA: "Stack.1", name: "tracks", children: trackNodes, effects: [],
      markers: ir.markers.map((m) => markerToOtio(m, fps)), metadata: asRec(ir.metadata?.otioStackMetadata) ?? {},
    },
    metadata: { ...rootMeta, cutbridge: {
      ...asRec(rootMeta?.cutbridge), id: ir.id, width: ir.width, height: ir.height, fps: ir.fps,
    } },
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}
