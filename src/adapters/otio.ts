/**
 * OpenTimelineIO (`.otio` JSON schema) bidirectional adapter.
 *
 * Implements standard OTIO schemas:
 * `Timeline.1`, `Stack.1`, `Track.1`, `Clip.1`, `Gap.1`, `ExternalReference.1`,
 * `LinearTimeWarp.1`, `Marker.1`, `Transition.1`, `TimeRange.1`, `RationalTime.1`.
 */
import { basename } from "node:path";
import {
  type AudioFade,
  type ClipCrop,
  type ClipKeyframes,
  type MarkerColor,
  type MediaAsset,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  clipSourceDuration,
  clipTimelineDuration,
  hasAudioFade,
  hasClipKeyframes,
  isNonIdentityCrop,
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
  toFrames,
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
  const val = typeof r.value === "number" && Number.isFinite(r.value) ? r.value : 0;
  const rate = typeof r.rate === "number" && Number.isFinite(r.rate) && r.rate > 0 ? r.rate : frameRateToNumber(fallbackFps);
  const fps = frameRateFromNumber(rate);
  return fromFrames(Math.round(val), fps);
}

function rationalToOtioTime(rt: RationalTime, fps: FrameRate): Record<string, unknown> {
  const rate = Math.round(frameRateToNumber(fps) * 1000) / 1000;
  return {
    OTIO_SCHEMA: "RationalTime.1",
    rate,
    value: toFrames(rt, fps),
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
  if (filePath.startsWith("file://") || /^https?:\/\//i.test(filePath)) return filePath;
  const normalized = filePath.replace(/\\/g, "/");
  const prefixed = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return `file://${prefixed
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/")
    .replace(/%3A/gi, ":")}`;
}

/** Parse OpenTimelineIO (`.otio` JSON) into canonical `TimelineIR`. */
export function parseOtio(rawInput: string | Record<string, unknown>, opts?: { name?: string }): TimelineIR {
  const root = typeof rawInput === "string" ? asRec(JSON.parse(rawInput)) : rawInput;
  if (!root || typeof root.OTIO_SCHEMA !== "string" || !root.OTIO_SCHEMA.startsWith("Timeline.")) {
    throw new Error("Invalid OTIO JSON: expected OTIO_SCHEMA starting with 'Timeline.'");
  }

  const globalStart = asRec(root.global_start_time);
  const fpsRate =
    globalStart && typeof globalStart.rate === "number" && globalStart.rate > 0
      ? globalStart.rate
      : 30;
  const fps = frameRateFromNumber(fpsRate);

  const rootMeta = asRec(root.metadata) ?? {};
  const cbMeta = asRec(rootMeta.cutbridge) ?? {};
  const width = typeof cbMeta.width === "number" ? cbMeta.width : 1920;
  const height = typeof cbMeta.height === "number" ? cbMeta.height : 1080;

  const stack = asRec(root.tracks);
  const rawTracks = asArr(stack?.children);

  const assets: MediaAsset[] = [];
  const assetByUrl = new Map<string, MediaAsset>();
  const tracks: TimelineTrack[] = [];
  const markers: TimelineMarker[] = [];

  // Stack-level markers
  for (const rawM of asArr(stack?.markers)) {
    const m = asRec(rawM);
    if (!m) continue;
    const range = asRec(m.marked_range);
    const mMeta = asRec(m.metadata) ?? {};
    const name = typeof m.name === "string" ? m.name : `Marker ${markers.length + 1}`;
    markers.push({
      id: `m-${markers.length + 1}`,
      name,
      note: typeof mMeta.note === "string" ? mMeta.note : typeof m.comment === "string" ? m.comment : "",
      time: otioTimeToRational(range?.start_time, fps),
      ...(range?.duration ? { duration: otioTimeToRational(range.duration, fps) } : {}),
      color: otioColorToMarkerColor(typeof m.color === "string" ? m.color : undefined),
      origin: name.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
    });
  }

  let vIdx = 0;
  let aIdx = 0;
  let subIdx = 0;

  for (const rawT of rawTracks) {
    const t = asRec(rawT);
    if (!t) continue;
    const tMeta = asRec(t.metadata) ?? {};
    const tCbMeta = asRec(tMeta.cutbridge) ?? {};
    const tName = typeof t.name === "string" ? t.name : "";
    const otioKind = typeof t.kind === "string" ? t.kind : "Video";

    let kind: TrackKind;
    if (typeof tCbMeta.kind === "string") {
      kind = tCbMeta.kind as TrackKind;
    } else if (otioKind === "Audio") {
      kind = /bgm|music/i.test(tName) ? "bgm" : /voice|vo/i.test(tName) ? "voiceover" : "audio";
    } else if (/sub|caption|text/i.test(tName)) {
      kind = "subtitle";
    } else {
      kind = vIdx === 0 ? "video" : "overlay";
    }

    const clips: TimelineClip[] = [];
    let cursor = zeroTime(fps.num);
    let pendingTransitionIn: TimelineClip["transitionIn"];

    for (const rawItem of asArr(t.children)) {
      const item = asRec(rawItem);
      if (!item) continue;
      const schema = typeof item.OTIO_SCHEMA === "string" ? item.OTIO_SCHEMA : "";

      if (schema.startsWith("Transition.")) {
        const inOff = otioTimeToRational(item.in_offset, fps);
        const outOff = otioTimeToRational(item.out_offset, fps);
        const dur = addRational(inOff, outOff);
        const trObj = {
          type: typeof item.transition_type === "string" ? item.transition_type : "SMPTE_Dissolve",
          duration: dur,
        };
        if (clips.length > 0) clips[clips.length - 1]!.transitionOut = trObj;
        pendingTransitionIn = trObj;
        continue;
      }

      const srcRange = asRec(item.source_range);
      const itemDur = otioTimeToRational(srcRange?.duration, fps);
      const itemStart = otioTimeToRational(srcRange?.start_time, fps);

      if (schema.startsWith("Gap.")) {
        cursor = addRational(cursor, itemDur);
        continue;
      }

      if (schema.startsWith("Clip.")) {
        const itemMeta = asRec(item.metadata) ?? {};
        const itemCb = asRec(itemMeta.cutbridge) ?? {};

        // Parse speed from LinearTimeWarp.1 effect
        let speed = 1;
        for (const rawEff of asArr(item.effects)) {
          const eff = asRec(rawEff);
          if (eff && typeof eff.OTIO_SCHEMA === "string" && eff.OTIO_SCHEMA.startsWith("LinearTimeWarp.")) {
            if (typeof eff.time_scalar === "number" && eff.time_scalar > 0) {
              speed = eff.time_scalar;
            }
          }
        }

        // Media reference
        const mediaRef = asRec(item.media_reference);
        let asset: MediaAsset | undefined;
        let sourcePath: string | undefined;
        if (mediaRef && typeof mediaRef.target_url === "string" && mediaRef.target_url) {
          sourcePath = targetUrlToPath(mediaRef.target_url);
          asset = assetByUrl.get(sourcePath);
          if (!asset) {
            const avail = asRec(mediaRef.available_range);
            const refMeta = asRec(mediaRef.metadata) ?? {};
            const resolveMeta = asRec(refMeta.Resolve);
            const reelName =
              (typeof refMeta.reel_name === "string" && refMeta.reel_name) ||
              (typeof resolveMeta?.ReelName === "string" && resolveMeta.ReelName) ||
              synthesizeReelName(sourcePath, assets.length + 1);
            const isAudio = kind === "audio" || kind === "voiceover" || kind === "bgm";
            asset = {
              id: `asset-${assets.length + 1}`,
              name:
                (typeof mediaRef.name === "string" && mediaRef.name) ||
                basename(sourcePath) ||
                `Asset ${assets.length + 1}`,
              path: sourcePath,
              reelName,
              mediaType: isAudio ? "audio" : "video",
              duration: avail?.duration ? otioTimeToRational(avail.duration, fps) : itemDur,
              width: isAudio ? undefined : width,
              height: isAudio ? undefined : height,
              hasVideo: !isAudio,
              hasAudio: true,
            };
            assets.push(asset);
            assetByUrl.set(sourcePath, asset);
          }
        }

        const timelineIn = cursor;
        // In OTIO, source_range.duration is source duration; timeline duration = source_duration / speed
        const timelineDur = speed !== 1 ? scaleRational(itemDur, 1 / speed) : itemDur;
        const timelineOut = addRational(timelineIn, timelineDur);

        // Clip-level markers mapped into timeline space
        for (const rawM of asArr(item.markers)) {
          const m = asRec(rawM);
          if (!m) continue;
          const range = asRec(m.marked_range);
          const mMeta = asRec(m.metadata) ?? {};
          const mStart = otioTimeToRational(range?.start_time, fps);
          const relOffset = subRational(mStart, itemStart);
          const mTime = addRational(
            timelineIn,
            compareRational(relOffset, zeroTime(fps.num)) >= 0 ? relOffset : zeroTime(fps.num)
          );
          const mName = typeof m.name === "string" ? m.name : `Marker ${markers.length + 1}`;
          markers.push({
            id: `m-${markers.length + 1}`,
            name: mName,
            note: typeof mMeta.note === "string" ? mMeta.note : "",
            time: mTime,
            color: otioColorToMarkerColor(typeof m.color === "string" ? m.color : undefined),
            origin: mName.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
          });
        }

        const text = typeof itemCb.text === "string" ? itemCb.text : undefined;
        const clipName =
          typeof item.name === "string" && item.name
            ? item.name
            : text?.slice(0, 40) || asset?.name || `Clip ${clips.length + 1}`;

        const restoredCrop = asRec(itemCb.crop) ? (itemCb.crop as unknown as ClipCrop) : undefined;
        const restoredKf = asRec(itemCb.keyframes) ? (itemCb.keyframes as unknown as ClipKeyframes) : undefined;
        const restoredFade = asRec(itemCb.audioFade) ? (itemCb.audioFade as unknown as AudioFade) : undefined;
        const reelName =
          (typeof itemCb.reelName === "string" && itemCb.reelName) ||
          asset?.reelName ||
          (sourcePath ? synthesizeReelName(sourcePath) : undefined);

        clips.push({
          id: typeof itemCb.id === "string" ? itemCb.id : `otio-c-${tracks.length + 1}-${clips.length + 1}`,
          name: clipName,
          assetId: asset?.id,
          sourcePath,
          ...(reelName ? { reelName } : {}),
          sourceIn: itemStart,
          sourceOut: addRational(itemStart, itemDur),
          timelineIn,
          timelineOut,
          speed,
          volumeDb: typeof itemCb.volumeDb === "number" ? itemCb.volumeDb : 0,
          opacity: typeof itemCb.opacity === "number" ? itemCb.opacity : 1,
          enabled: item.enabled !== false,
          ...(asRec(itemCb.transform) ? { transform: itemCb.transform as TimelineClip["transform"] } : {}),
          ...(restoredCrop && isNonIdentityCrop(restoredCrop) ? { crop: restoredCrop } : {}),
          ...(restoredKf && hasClipKeyframes(restoredKf) ? { keyframes: restoredKf } : {}),
          ...(restoredFade && hasAudioFade(restoredFade) ? { audioFade: restoredFade } : {}),
          ...(text ? { text } : {}),
          ...(pendingTransitionIn ? { transitionIn: pendingTransitionIn } : {}),
        });
        pendingTransitionIn = undefined;
        cursor = timelineOut;
      }
    }

    const idx =
      kind === "video" || kind === "overlay"
        ? vIdx++
        : kind === "subtitle"
          ? subIdx++
          : aIdx++;

    tracks.push({
      id: typeof tCbMeta.id === "string" ? tCbMeta.id : `${kind[0]}${idx + 1}`,
      name: tName || `${kind.toUpperCase()} ${idx + 1}`,
      kind,
      index: idx,
      clips,
    });
  }

  return {
    schemaVersion: "1.0",
    id: typeof cbMeta.id === "string" ? cbMeta.id : `otio-${Date.now()}`,
    name: opts?.name || (typeof root.name === "string" && root.name) || "OTIO Timeline",
    sourceFormat: "otio",
    fps,
    width,
    height,
    audioSampleRate: 48000,
    assets,
    tracks,
    markers,
  };
}

/** Serialize canonical `TimelineIR` into standard OpenTimelineIO `.otio` JSON. */
export function serializeOtio(ir: TimelineIR): string {
  const fps = ir.fps;

  const trackNodes = ir.tracks.map((track) => {
    const otioKind =
      track.kind === "audio" || track.kind === "voiceover" || track.kind === "bgm"
        ? "Audio"
        : "Video";

    const children: Record<string, unknown>[] = [];
    let cursor = zeroTime(fps.num);
    const sorted = [...track.clips].sort((a, b) => compareRational(a.timelineIn, b.timelineIn));

    for (const clip of sorted) {
      if (compareRational(clip.timelineIn, cursor) > 0) {
        const gapDur = subRational(clip.timelineIn, cursor);
        children.push({
          OTIO_SCHEMA: "Gap.1",
          name: "",
          source_range: {
            OTIO_SCHEMA: "TimeRange.1",
            start_time: rationalToOtioTime(zeroTime(fps.num), fps),
            duration: rationalToOtioTime(gapDur, fps),
          },
          effects: [],
          markers: [],
          metadata: {},
        });
      }

      const asset = ir.assets.find((a) => a.id === clip.assetId);
      const tlDur = clipTimelineDuration(clip);
      const srcDurRaw = clipSourceDuration(clip);
      const srcDur =
        compareRational(srcDurRaw, zeroTime(fps.num)) > 0
          ? srcDurRaw
          : scaleRational(tlDur, clip.speed || 1);

      const effects: Record<string, unknown>[] = [];
      if (clip.speed && Math.abs(clip.speed - 1) > 0.001) {
        effects.push({
          OTIO_SCHEMA: "LinearTimeWarp.1",
          name: "Speed",
          effect_name: "LinearTimeWarp",
          time_scalar: clip.speed,
          metadata: {},
        });
      }

      const filePath = clip.sourcePath || asset?.path || "";
      const reelName = clip.reelName || asset?.reelName || (filePath ? synthesizeReelName(filePath) : undefined);
      const mediaRef = filePath
        ? {
            OTIO_SCHEMA: "ExternalReference.1",
            name: asset?.name || clip.name,
            target_url: pathToTargetUrl(filePath),
            available_range: {
              OTIO_SCHEMA: "TimeRange.1",
              start_time: rationalToOtioTime(zeroTime(fps.num), fps),
              duration: rationalToOtioTime(
                asset && compareRational(asset.duration, clip.sourceOut) >= 0
                  ? asset.duration
                  : clip.sourceOut,
                fps
              ),
            },
            metadata: reelName ? { reel_name: reelName, Resolve: { ReelName: reelName } } : {},
          }
        : {
            OTIO_SCHEMA: "MissingReference.1",
            name: clip.name,
            metadata: {},
          };

      children.push({
        OTIO_SCHEMA: "Clip.1",
        name: clip.name,
        enabled: clip.enabled,
        source_range: {
          OTIO_SCHEMA: "TimeRange.1",
          start_time: rationalToOtioTime(clip.sourceIn, fps),
          duration: rationalToOtioTime(srcDur, fps),
        },
        media_reference: mediaRef,
        effects,
        markers: [],
        metadata: {
          cutbridge: {
            id: clip.id,
            volumeDb: clip.volumeDb,
            opacity: clip.opacity,
            ...(reelName ? { reelName } : {}),
            ...(clip.transform ? { transform: clip.transform } : {}),
            ...(isNonIdentityCrop(clip.crop) ? { crop: clip.crop } : {}),
            ...(hasClipKeyframes(clip.keyframes) ? { keyframes: clip.keyframes } : {}),
            ...(hasAudioFade(clip.audioFade) ? { audioFade: clip.audioFade } : {}),
            ...(clip.text !== undefined ? { text: clip.text } : {}),
          },
        },
      });

      if (clip.transitionOut) {
        const half = scaleRational(clip.transitionOut.duration, 0.5);
        children.push({
          OTIO_SCHEMA: "Transition.1",
          name: clip.transitionOut.type,
          transition_type: clip.transitionOut.type,
          in_offset: rationalToOtioTime(half, fps),
          out_offset: rationalToOtioTime(half, fps),
          metadata: {},
        });
      }

      cursor = clip.timelineOut;
    }

    return {
      OTIO_SCHEMA: "Track.1",
      name: track.name,
      kind: otioKind,
      enabled: !track.muted,
      children,
      effects: [],
      markers: [],
      metadata: {
        cutbridge: {
          id: track.id,
          kind: track.kind,
          index: track.index,
        },
      },
    };
  });

  const stackMarkers = ir.markers.map((m) => ({
    OTIO_SCHEMA: "Marker.1",
    name: m.name,
    color: markerColorToOtio(m.color),
    marked_range: {
      OTIO_SCHEMA: "TimeRange.1",
      start_time: rationalToOtioTime(m.time, fps),
      duration: rationalToOtioTime(m.duration ?? fromFrames(1, fps), fps),
    },
    metadata: {
      note: m.note,
      origin: m.origin ?? "user",
    },
  }));

  const doc = {
    OTIO_SCHEMA: "Timeline.1",
    name: ir.name,
    global_start_time: rationalToOtioTime(zeroTime(fps.num), fps),
    tracks: {
      OTIO_SCHEMA: "Stack.1",
      name: "tracks",
      children: trackNodes,
      effects: [],
      markers: stackMarkers,
      metadata: {},
    },
    metadata: {
      cutbridge: {
        id: ir.id,
        width: ir.width,
        height: ir.height,
        fps: { num: ir.fps.num, den: ir.fps.den, dropFrame: Boolean(ir.fps.dropFrame) },
      },
    },
  };

  return `${JSON.stringify(doc, null, 2)}\n`;
}
