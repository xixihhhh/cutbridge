/**
 * shot-manifest.json v1.0. The public shots carry edited timeline seconds.
 * Preserve producer namespaces separately from CutBridge's editable projection.
 */
import { projectDialogues, restoreDialogues, type Dialogues } from "./dialogues.js";
import { basename } from "node:path";
import {
  type AudioFade,
  type ClipCrop,
  type ClipKeyframes,
  type MediaAsset,
  type TimelineClip,
  type ClipTransition,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  computeAspectRatio,
  computeTimelineDuration,
  dimensionsFromAspectRatio,
  preserveSequenceEnd,
} from "../core/ir.js";
import {
  compareRational,
  dbToGain,
  frameRateFromNumber,
  frameRateToNumber,
  fromMicroseconds,
  fromSeconds,
  gainToDb,
  subRational,
  toSeconds,
  zeroTime,
} from "../core/rational.js";

export type ShotManifestTrackKind = "video" | "audio" | "subtitle" | "overlay";

export interface ShotManifestTrack {
  id: string;
  kind: ShotManifestTrackKind;
  name?: string;
  label?: string;
  role?: string;
  uri?: string;
  volume?: number;
  muted?: boolean;
  language?: string;
  metadata?: Record<string, unknown>;
}

export interface ShotManifestSubtitle {
  dialogue_id?: string;
  fragment_index?: number;
  start_s: number;
  end_s: number;
  text: string;
  speaker?: string;
  language?: string;
}

export interface ShotManifestShot {
  id: string;
  title: string;
  source_uri: string;
  media_kind?: string;
  source_in_s: number;
  source_out_s: number;
  timeline_in_s: number;
  timeline_out_s: number;
  speed: number;
  transition_in: string | null;
  transition_out: string | null;
  prompt: string | null;
  hook: string | null;
  score: number | null;
  subtitles: ShotManifestSubtitle[];
}

export interface UnifiedShotManifest {
  schema_version: "1.0";
  source_tool: string;
  source?: unknown;
  extensions?: Record<string, unknown>;
  generated_at?: string;
  created_at?: string;
  project_id?: string;
  title?: string;
  fps: number;
  aspect_ratio: string;
  tracks: ShotManifestTrack[];
  shots: ShotManifestShot[];
  dialogues?: Dialogues;
  metadata?: Record<string, unknown>;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(asRec).filter((r) => r !== null) : [];
}

function trackId(t: Record<string, unknown>): string {
  return String(t.id ?? t.track_id ?? "");
}

function trackKind(t: Record<string, unknown>) {
  return normalizeManifestKind(t.kind ?? t.track_kind ?? t.type ?? t.track_type ?? t.media_kind);
}

function transition(type: unknown, extra: unknown, duration: unknown): ClipTransition | undefined {
  if (typeof type !== "string" || !type || type === "cut") return undefined;
  const original = asRec(extra);
  if (original?.type === type && asRec(original.duration)) return original as unknown as ClipTransition;
  return { type, duration: fromSeconds(typeof duration === "number" ? duration : 0.5) };
}

function asRec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function normalizeManifestKind(raw: unknown): { kind: ShotManifestTrackKind; role?: string } {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "video";
  if (["video", "visual", "image", "photo", "still"].includes(s)) return { kind: "video" };
  if (s === "audio") return { kind: "audio" };
  if (["voiceover", "bgm", "music", "sfx", "dialogue", "narration"].includes(s)) {
    return { kind: "audio", role: s };
  }
  if (["subtitle", "subtitles", "caption", "captions", "text"].includes(s)) {
    return { kind: "subtitle" };
  }
  if (["overlay", "overlays", "graphics", "sticker"].includes(s)) {
    return { kind: "overlay" };
  }
  throw new Error("Unknown manifest track kind: " + s);
}

/** Parse a `shot-manifest.json` v1.0 string or object into canonical `TimelineIR`. */
export function parseShotManifest(
  rawInput: string | Record<string, unknown>,
  opts?: { name?: string }
): TimelineIR {
  const obj = typeof rawInput === "string" ? asRec(JSON.parse(rawInput)) : rawInput;
  if (!obj) {
    throw new Error("shot-manifest.json must be a JSON object");
  }
  const version = String(obj.schema_version ?? "");
  if (version !== "1.0") {
    throw new Error(`Unsupported shot-manifest schema_version "${version}"; expected "1.0"`);
  }

  const fpsNum = typeof obj.fps === "number" && Number.isFinite(obj.fps) && obj.fps > 0 ? obj.fps : 30;
  const companion = asRec(obj.dialogues);
  const companionFps = asRec(companion?.fps);
  const fps = frameRateFromNumber(fpsNum, typeof companionFps?.dropFrame === "boolean" ? companionFps.dropFrame : undefined);
  const aspectRatio =
    typeof obj.aspect_ratio === "string" && obj.aspect_ratio.trim() ? obj.aspect_ratio.trim() : "16:9";
  const dims = dimensionsFromAspectRatio(aspectRatio);

  const meta = asRec(obj.metadata) ?? {};
  const cbMeta = asRec(meta.cutbridge);
  const width = typeof cbMeta?.width === "number" ? cbMeta.width : dims.width;
  const height = typeof cbMeta?.height === "number" ? cbMeta.height : dims.height;

  const assets: MediaAsset[] = [];
  const assetByUri = new Map<string, MediaAsset>();
  const tracks: TimelineTrack[] = [];

  function ensureAsset(uri: string, mediaType: MediaAsset["mediaType"], durSec: number, nameHint?: string): MediaAsset | undefined {
    if (!uri) return undefined;
    const key = `${mediaType}:${uri}`;
    const existing = assetByUri.get(key);
    if (existing) {
      const candidate = fromSeconds(durSec);
      if (compareRational(candidate, existing.duration) > 0) {
        existing.duration = candidate;
      }
      return existing;
    }
    const asset: MediaAsset = {
      id: `asset-${assets.length + 1}`,
      name: nameHint || basename(uri) || `Asset ${assets.length + 1}`,
      path: uri,
      mediaType,
      duration: fromSeconds(Math.max(1, durSec)),
      ...(mediaType !== "audio" ? { width, height } : {}),
      hasVideo: mediaType !== "audio",
      hasAudio: mediaType !== "image",
    };
    assets.push(asset);
    assetByUri.set(key, asset);
    return asset;
  }

  // Parse primary visual shots
  const rawTracks = records(obj.tracks);
  const trackById = new Map(rawTracks.map((t) => [trackId(t), t]));
  if (trackById.size !== rawTracks.length) throw new Error("Duplicate manifest track ID.");
  const shotIds = new Set<string>();
  const importWarnings: NonNullable<TimelineIR["importWarnings"]> = [];
  const main = rawTracks.find((t) => trackKind(t).kind === "video");
  const subTrack = rawTracks.find((t) => trackKind(t).kind === "subtitle");
  const rawShots = records(obj.shots);
  const primaryClips: TimelineClip[] = [];
  const collectedSubtitles: TimelineClip[] = [];
  const cbShotExtras = asRec(cbMeta?.shotExtras) ?? {};

  for (let i = 0; i < rawShots.length; i++) {
    const s = asRec(rawShots[i]);
    if (!s) continue;
    const ref = s.track_id ?? s.trackId ?? s.track;
    const assigned = trackById.get(String(ref ?? ""));
    if (ref && rawTracks.length && !assigned) throw new Error("Unknown shot track reference: " + ref);
    const kinds = [s.kind, s.track_kind, s.type, s.track_type, s.media_kind];
    if ((assigned && trackKind(assigned).kind !== "video") ||
        kinds.some((k) => normalizeManifestKind(k).kind !== "video")) {
      importWarnings.push({ category: "tracks", feature: "Non visual shot",
        message: "Skipped a non-visual row in shots.", clipId: String(s.id ?? i) });
      continue;
    }
    const isStill = kinds.some((k) => k === "image" || k === "photo" || k === "still");

    const id = typeof s.id === "string" && s.id.trim() ? s.id.trim() : `shot-${String(i + 1).padStart(3, "0")}`;
    if (shotIds.has(id)) throw new Error("Duplicate shot ID: " + id);
    shotIds.add(id);
    const title = typeof s.title === "string" && s.title.trim() ? s.title.trim() : id;
    const sourceUri = typeof s.source_uri === "string" ? s.source_uri.trim() : "";
    const sourceInSec = Number(s.source_in_s ?? 0);
    const sourceOutSec = Number(s.source_out_s ?? 0);
    const timelineInSec = Number(s.timeline_in_s ?? 0);
    const timelineOutSec = Number(s.timeline_out_s ?? 0);
    if (timelineInSec < 0 || sourceInSec < 0) throw new Error("Negative shot time: " + id);
    if (!Number.isFinite(timelineInSec) || !Number.isFinite(timelineOutSec) || timelineOutSec <= timelineInSec) {
      continue;
    }
    const speed = typeof s.speed === "number" && s.speed > 0 ? s.speed : 1;
    const asset = ensureAsset(sourceUri, isStill ? "image" : "video", Math.max(sourceOutSec, timelineOutSec), title);
    const extra = asRec(cbShotExtras[id]);

    const transIn = transition(s.transition_in, extra?.transitionIn, s.transition_in_duration_s);
    const transOut = transition(s.transition_out, extra?.transitionOut, s.transition_out_duration_s);
    const { subtitles: _subtitles, ...shotFields } = s;

    primaryClips.push({
      id,
      name: title,
      assetId: asset?.id,
      sourcePath: sourceUri || undefined,
      sourceIn: fromSeconds(Math.max(0, sourceInSec)),
      sourceOut: fromSeconds(Math.max(sourceInSec, sourceOutSec)),
      timelineIn: fromSeconds(timelineInSec),
      timelineOut: fromSeconds(timelineOutSec),
      speed,
      volumeDb: typeof extra?.volumeDb === "number" ? extra.volumeDb : 0,
      opacity: typeof extra?.opacity === "number" ? extra.opacity : 1,
      enabled: extra?.enabled !== false,
      ...(typeof extra?.reelName === "string" ? { reelName: extra.reelName } : {}),
      ...(asRec(extra?.transform) ? { transform: extra!.transform as TimelineClip["transform"] } : {}),
      ...(asRec(extra?.crop) ? { crop: extra!.crop as unknown as ClipCrop } : {}),
      ...(asRec(extra?.keyframes) ? { keyframes: extra!.keyframes as unknown as ClipKeyframes } : {}),
      ...(asRec(extra?.audioFade) ? { audioFade: extra!.audioFade as unknown as AudioFade } : {}),
      ...(Array.isArray(extra?.effects) ? { effects: extra!.effects as TimelineClip["effects"] } : {}),
      ...(Array.isArray(extra?.speedPoints) ? { speedPoints: extra.speedPoints as TimelineClip["speedPoints"] } : {}),
      ...(Array.isArray(extra?.markers) ? { markers: extra.markers as TimelineMarker[] } : {}),
      ...(transIn ? { transitionIn: transIn } : {}),
      ...(transOut ? { transitionOut: transOut } : {}),
      metadata: {
        manifestShot: shotFields,
        ...(isStill ? { media_kind: "image" } : {}),
        ...(typeof s.prompt === "string" ? { prompt: s.prompt } : {}),
        ...(typeof s.hook === "string" ? { hook: s.hook } : {}),
        ...(typeof s.score === "number" ? { score: s.score } : {}),
      },
    });

    // Collect nested subtitles from each shot
    if (Array.isArray(s.subtitles)) {
      for (const rawSub of s.subtitles) {
        const sub = asRec(rawSub);
        if (!sub) continue;
        const text = typeof sub.text === "string" ? sub.text.trim() : "";
        const st = Number(sub.start_s ?? sub.start ?? timelineInSec);
        const en = Number(sub.end_s ?? sub.end ?? timelineOutSec);
        if (!text || !Number.isFinite(st) || !Number.isFinite(en) || en <= st) continue;
        const tlIn = fromSeconds(st);
        const tlOut = fromSeconds(en);
        collectedSubtitles.push({
          id: `sub-${collectedSubtitles.length + 1}`,
          name: text.split("\n")[0]!.slice(0, 40),
          sourceIn: zeroTime(fps.num),
          sourceOut: subRational(tlOut, tlIn),
          timelineIn: tlIn,
          timelineOut: tlOut,
          speed: 1,
          volumeDb: 0,
          opacity: 1,
          enabled: true,
          text,
          metadata: { shotId: id, manifestSubtitle: {
            ...sub,
            ...(sub.dialogue_id === undefined && s.subtitles.length === 1 && typeof s.dialogue_id === "string"
              ? { dialogue_id: s.dialogue_id } : {}),
          } },
          textStyle: {
            ...(typeof sub.speaker === "string" ? { speaker: sub.speaker } : {}),
            ...(typeof sub.language === "string" ? { language: sub.language } : {}),
          },
        });
      }
    }
  }

  tracks.push({
    id: main && trackId(main) || "v1",
    name: typeof main?.name === "string" ? main.name : "V1 Main",
    muted: Boolean(main?.muted),
    kind: "video",
    index: 0,
    clips: primaryClips,
  });

  // Restore lossless extra tracks (overlays, multi-clip audio, etc.) from metadata.cutbridge if present
  const restoredExtraTrackIds = new Set<string>();
  if (Array.isArray(cbMeta?.extraTracks)) {
    for (const rawT of cbMeta.extraTracks) {
      const t = asRec(rawT);
      if (!t || !Array.isArray(t.clips)) continue;
      const trackId = typeof t.id === "string" ? t.id : `extra-${tracks.length + 1}`;
      restoredExtraTrackIds.add(trackId);
      const kind = (typeof t.kind === "string" ? t.kind : "audio") as TrackKind;
      const tClips: TimelineClip[] = [];
      for (const rawC of t.clips) {
        const c = asRec(rawC);
        if (!c) continue;
        const srcPath = typeof c.sourcePath === "string" ? c.sourcePath : undefined;
        const srcIn = fromSeconds(Number(c.sourceInSec ?? 0));
        const srcOut = fromSeconds(Number(c.sourceOutSec ?? 0));
        const tlIn = fromSeconds(Number(c.timelineInSec ?? 0));
        const tlOut = fromSeconds(Number(c.timelineOutSec ?? 0));
        const mediaType: MediaAsset["mediaType"] =
          kind === "audio" || kind === "voiceover" || kind === "bgm" ? "audio" : c.mediaType === "image" ? "image" : "video";
        const asset = srcPath ? ensureAsset(srcPath, mediaType, Math.max(Number(c.sourceOutSec ?? 1), 1), String(c.name ?? "")) : undefined;
        tClips.push({
          id: typeof c.id === "string" ? c.id : `c-${tClips.length + 1}`,
          name: typeof c.name === "string" ? c.name : `Clip ${tClips.length + 1}`,
          assetId: asset?.id,
          sourcePath: srcPath,
          sourceIn: srcIn,
          sourceOut: srcOut,
          timelineIn: tlIn,
          timelineOut: tlOut,
          speed: typeof c.speed === "number" && c.speed > 0 ? c.speed : 1,
          volumeDb: typeof c.volumeDb === "number" ? c.volumeDb : 0,
          opacity: typeof c.opacity === "number" ? c.opacity : 1,
          enabled: c.enabled !== false,
          ...(typeof c.reelName === "string" ? { reelName: c.reelName } : {}),
          ...(asRec(c.transform) ? { transform: c.transform as TimelineClip["transform"] } : {}),
          ...(asRec(c.crop) ? { crop: c.crop as unknown as ClipCrop } : {}),
          ...(asRec(c.keyframes) ? { keyframes: c.keyframes as unknown as ClipKeyframes } : {}),
          ...(asRec(c.audioFade) ? { audioFade: c.audioFade as unknown as AudioFade } : {}),
          ...(Array.isArray(c.effects) ? { effects: c.effects as TimelineClip["effects"] } : {}),
          ...(Array.isArray(c.markers) ? { markers: c.markers as TimelineMarker[] } : {}),
          ...(Array.isArray(c.speedPoints) ? { speedPoints: c.speedPoints as TimelineClip["speedPoints"] } : {}),
          ...(asRec(c.transitionIn) ? { transitionIn: c.transitionIn as ClipTransition } : {}),
          ...(asRec(c.transitionOut) ? { transitionOut: c.transitionOut as ClipTransition } : {}),
          ...(asRec(c.textStyle) ? { textStyle: c.textStyle as TimelineClip["textStyle"] } : {}),
          ...(typeof c.text === "string" ? { text: c.text } : {}),
        });
      }
      tracks.push({
        id: trackId,
        name: typeof t.name === "string" ? t.name : trackId,
        kind,
        index: typeof t.index === "number" ? t.index : tracks.length,
        muted: Boolean(t.muted),
        locked: Boolean(t.locked),
        ...(typeof t.volumeDb === "number" ? { volumeDb: t.volumeDb } : {}),
        clips: tClips,
      });
    }
  }

  // Also materialize plain v1.0 track URIs (e.g. ClipForge voiceover/BGM tracks without cutbridge metadata)
  const totalSec = primaryClips.reduce((acc, c) => Math.max(acc, toSeconds(c.timelineOut)), 0);
  let extraAudioIdx = tracks.filter((t) => t.kind === "audio" || t.kind === "voiceover" || t.kind === "bgm").length;
  for (const rawT of rawTracks) {
    const t = asRec(rawT);
    if (!t) continue;
    const tId = typeof t.id === "string" ? t.id : typeof t.track_id === "string" ? t.track_id : "";
    if (tId && restoredExtraTrackIds.has(tId)) continue;
    const { kind, role } = trackKind(t);
    const uri = typeof t.uri === "string" ? t.uri.trim() : "";
    if ((kind === "audio" || kind === "overlay") && uri && totalSec > 0) {
      const resolvedRole = (typeof t.role === "string" ? t.role : role ?? "").toLowerCase();
      const irKind: TrackKind =
        kind === "overlay" ? "overlay" : resolvedRole === "bgm" || resolvedRole === "music"
          ? "bgm"
          : resolvedRole === "voiceover" || resolvedRole === "narration"
            ? "voiceover"
            : "audio";
      const asset = ensureAsset(uri, kind === "overlay" ? "video" : "audio", totalSec, typeof t.name === "string" ? t.name : undefined);
      const vol = typeof t.volume === "number" ? gainToDb(t.volume) : 0;
      tracks.push({
        id: tId || `a${extraAudioIdx + 1}`,
        name: typeof t.name === "string" ? t.name : irKind === "overlay" ? "Overlay" : irKind === "bgm" ? "BGM" : "Voiceover",
        kind: irKind,
        index: extraAudioIdx++,
        muted: Boolean(t.muted),
        clips: [
          {
            id: `${tId || "audio"}-clip-1`,
            name: asset?.name ?? "Audio Track",
            assetId: asset?.id,
            sourcePath: uri,
            sourceIn: zeroTime(fps.num),
            sourceOut: fromSeconds(totalSec),
            timelineIn: zeroTime(fps.num),
            timelineOut: fromSeconds(totalSec),
            speed: 1,
            volumeDb: vol,
            opacity: 1,
            enabled: !t.muted,
          },
        ],
      });
    }
  }

  // Public cues are in edited timeline time. Merge with a private track by
  // interval and text: an empty/partial extraTracks array must not hide them.
  const cueKey = (c: TimelineClip) => JSON.stringify([toSeconds(c.timelineIn), toSeconds(c.timelineOut), c.text]);
  const restored = tracks.filter((t) => t.kind === "subtitle");
  const cues = new Map<string, TimelineClip[]>();
  for (const c of restored.flatMap((t) => t.clips)) {
    const key = cueKey(c);
    cues.set(key, [...(cues.get(key) ?? []), c]);
  }
  const subtitles = restored[0] ?? {
    id: subTrack && trackId(subTrack) || "t1",
    name: typeof subTrack?.name === "string" ? subTrack.name : "Subtitles",
    kind: "subtitle" as const,
    index: 0,
    clips: [] as TimelineClip[],
  };
  for (const sub of restoreDialogues(obj.dialogues, collectedSubtitles)) {
    const existing = cues.get(cueKey(sub))?.shift();
    if (existing) {
      existing.metadata = sub.metadata;
      continue;
    }
    subtitles.clips.push(sub);
  }
  if (!restored.length && subtitles.clips.length) tracks.push(subtitles);

  // Restore timeline markers from metadata.cutbridge if present
  const markers: TimelineMarker[] = [];
  if (Array.isArray(cbMeta?.markers)) {
    for (const rawM of cbMeta.markers) {
      const m = asRec(rawM);
      if (!m) continue;
      markers.push({
        id: typeof m.id === "string" ? m.id : `m-${markers.length + 1}`,
        name: typeof m.name === "string" ? m.name : `Marker ${markers.length + 1}`,
        note: typeof m.note === "string" ? m.note : "",
        time: fromSeconds(Number(m.timeSec ?? 0)),
        ...(typeof m.durationSec === "number" ? { duration: fromSeconds(m.durationSec) } : {}),
        color: (typeof m.color === "string" ? m.color : "blue") as TimelineMarker["color"],
        origin: m.origin === "cutbridge-downgrade" || m.origin === "relink" ? m.origin : "user",
      });
    }
  }

  const { shots: _shots, ...manifest } = obj;
  const ir: TimelineIR = {
    ...(importWarnings.length ? { importWarnings } : {}),
    schemaVersion: "1.0",
    id: typeof obj.project_id === "string" ? obj.project_id : `manifest-${Date.now()}`,
    name: opts?.name || (typeof obj.title === "string" && obj.title) || "Shot Manifest Timeline",
    sourceFormat: "manifest",
    fps,
    width,
    height,
    audioSampleRate: 48000,
    assets,
    tracks,
    markers,
    metadata: {
      manifest,
      source_tool: typeof obj.source_tool === "string" ? obj.source_tool :
        typeof obj.source === "string" ? obj.source : "cutbridge",
      ...(typeof obj.project_id === "string" ? { project_id: obj.project_id } : {}),
    },
  };
  const durationUs = companion?.durationUs;
  if (typeof durationUs === "number" && Number.isSafeInteger(durationUs) &&
      durationUs !== Math.round(toSeconds(computeTimelineDuration(ir)) * 1e6)) {
    preserveSequenceEnd(tracks, fromMicroseconds(durationUs));
  }
  return ir;
}

/** Serialize the primary visual view plus namespaced, editable extras. */
export function serializeShotManifest(
  ir: TimelineIR,
  opts?: { sourceTool?: string }
): string {
  const original = asRec(ir.metadata?.manifest) ?? {};
  const origMeta = asRec(original.metadata);
  const cb = asRec(origMeta?.cutbridge);
  const oldExtras = asRec(cb?.shotExtras);
  const oldTracks = new Map(records(original.tracks).map((t) => [trackId(t), t]));
  const oldExtraTracks = new Map(records(cb?.extraTracks).map((t) => [trackId(t), t]));
  const oldMarkers = new Map(records(cb?.markers).map((m) => [m.id, m]));
  const assetTypes = new Map(ir.assets.map((a) => [a.id, a.mediaType]));
  const fpsVal = typeof original.fps === "number" &&
    frameRateToNumber(frameRateFromNumber(original.fps)) === frameRateToNumber(ir.fps)
    ? original.fps : frameRateToNumber(ir.fps);
  const aspectRatio = computeAspectRatio(ir.width, ir.height);
  const incomingSourceTool =
    typeof ir.metadata?.source_tool === "string" ? ir.metadata.source_tool : undefined;
  const sourceTool = opts?.sourceTool ?? incomingSourceTool ?? "cutbridge";

  const primaryVideo =
    ir.tracks.find((t) => t.kind === "video" && t.index === 0) ??
    ir.tracks.find((t) => t.kind === "video");

  const { dialogues, subtitles } = projectDialogues(ir, primaryVideo?.clips ?? []);

  const shotExtras: Record<string, unknown> = Object.create(null);
  const shots: ShotManifestShot[] = (primaryVideo?.clips ?? []).map((clip, idx) => {
    const tlIn = toSeconds(clip.timelineIn);
    const tlOut = toSeconds(clip.timelineOut);
    const srcIn = toSeconds(clip.sourceIn);
    const srcOut = toSeconds(clip.sourceOut);
    const id = clip.id || `shot-${String(idx + 1).padStart(3, "0")}`;

    const overlappingSubs = subtitles.get(clip) ?? [];

    shotExtras[id] = {
      ...asRec(oldExtras?.[id]),
      transitionIn: clip.transitionIn,
      transitionOut: clip.transitionOut,
      speedPoints: clip.speedPoints,
      markers: clip.markers,
      volumeDb: clip.volumeDb,
      opacity: clip.opacity,
      enabled: clip.enabled,
      reelName: clip.reelName,
      transform: clip.transform,
      crop: clip.crop,
      keyframes: clip.keyframes,
      audioFade: clip.audioFade,
      effects: clip.effects,
    };

    const isStill = assetTypes.get(clip.assetId ?? "") === "image" || clip.metadata?.media_kind === "image";
    return {
      ...asRec(clip.metadata?.manifestShot),
      ...(isStill ? { media_kind: "image" } : {}),
      id,
      title: clip.name,
      source_uri: clip.sourcePath ?? "",
      source_in_s: srcIn,
      source_out_s: Math.max(srcIn, srcOut),
      timeline_in_s: tlIn,
      timeline_out_s: tlOut,
      speed: clip.speed || 1,
      transition_in: clip.transitionIn?.type ?? "cut",
      transition_out: clip.transitionOut?.type ?? "cut",
      prompt: typeof clip.metadata?.prompt === "string" ? clip.metadata.prompt : null,
      hook: typeof clip.metadata?.hook === "string" ? clip.metadata.hook : null,
      score: typeof clip.metadata?.score === "number" ? clip.metadata.score : null,
      subtitles: overlappingSubs,
    };
  });

  // Canonical v1.0 tracks array (`kind` strictly in video | audio | subtitle | overlay)
  const manifestTracks: ShotManifestTrack[] = [];
  const extraTracksMeta: Array<Record<string, unknown>> = [];

  for (const track of ir.tracks) {
    const canonicalKind: ShotManifestTrackKind =
      track.kind === "voiceover" || track.kind === "bgm" || track.kind === "audio"
        ? "audio"
        : track.kind === "subtitle"
          ? "subtitle"
          : track.kind === "overlay"
            ? "overlay"
            : "video";

    const firstClipWithUri = track.clips.find((c) => Boolean(c.sourcePath));
    const role =
      track.kind === "voiceover" || track.kind === "bgm" ? track.kind : undefined;
    const avgVolGain =
      track.clips.length > 0 && canonicalKind === "audio"
        ? dbToGain(track.clips[0]!.volumeDb)
        : undefined;

    const originalTrack = oldTracks.get(track.id);
    oldTracks.delete(track.id);
    manifestTracks.push({
      ...originalTrack,
      id: track.id,
      kind: canonicalKind,
      name: track.name,
      ...(role ? { role } : {}),
      ...(canonicalKind === "audio" && firstClipWithUri?.sourcePath
        ? { uri: firstClipWithUri.sourcePath }
        : {}),
      ...(avgVolGain !== undefined ? { volume: avgVolGain } : {}),
      muted: track.muted ?? undefined,
    });

    if (track !== primaryVideo) {
      const oldTrack = oldExtraTracks.get(track.id);
      const oldClips = new Map(records(oldTrack?.clips).map((c) => [c.id, c]));
      extraTracksMeta.push({
        ...oldTrack,
        muted: track.muted,
        locked: track.locked,
        volumeDb: track.volumeDb,
        id: track.id,
        name: track.name,
        kind: track.kind,
        index: track.index,
        clips: track.clips.map((c) => ({
          ...oldClips.get(c.id),
          mediaType: assetTypes.get(c.assetId ?? ""),
          effects: c.effects,
          speedPoints: c.speedPoints,
          markers: c.markers,
          transitionIn: c.transitionIn,
          transitionOut: c.transitionOut,
          textStyle: c.textStyle,
          id: c.id,
          name: c.name,
          sourcePath: c.sourcePath,
          sourceInSec: toSeconds(c.sourceIn),
          sourceOutSec: toSeconds(c.sourceOut),
          timelineInSec: toSeconds(c.timelineIn),
          timelineOutSec: toSeconds(c.timelineOut),
          speed: c.speed,
          volumeDb: c.volumeDb,
          opacity: c.opacity,
          enabled: c.enabled,
          reelName: c.reelName,
          transform: c.transform,
          crop: c.crop,
          keyframes: c.keyframes,
          audioFade: c.audioFade,
          text: c.text,
        })),
      });
    }
  }

  // Producers also declare empty lanes (e.g. an unfilled voiceover track).
  for (const [id, t] of oldTracks) {
    if (id && !t.uri && !oldExtraTracks.has(id)) manifestTracks.push({ ...t, id, kind: trackKind(t).kind });
  }
  const manifest: UnifiedShotManifest = {
    ...original,
    schema_version: "1.0",
    source_tool: sourceTool,
    generated_at: typeof original.generated_at === "string" ? original.generated_at : new Date().toISOString(),
    ...(typeof ir.metadata?.project_id === "string" ? { project_id: ir.metadata.project_id } : {}),
    title: ir.name,
    fps: fpsVal,
    aspect_ratio: aspectRatio,
    tracks: manifestTracks,
    shots,
    dialogues,
    metadata: {
      ...origMeta,
      cutbridge: {
        ...cb,
        width: ir.width,
        height: ir.height,
        shotExtras,
        extraTracks: extraTracksMeta,
        markers: ir.markers.map((m) => ({
          ...oldMarkers.get(m.id),
          durationSec: m.duration ? toSeconds(m.duration) : undefined,
          id: m.id,
          name: m.name,
          note: m.note,
          timeSec: toSeconds(m.time),
          color: m.color,
          origin: m.origin ?? "user",
        })),
      },
    },
  };

  return `${JSON.stringify(manifest, null, 2)}\n`;
}
