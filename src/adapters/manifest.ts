/**
 * Cross-Repo Unified `shot-manifest.json` v1.0 lossless bidirectional adapter.
 *
 * 100% compatible with:
 * - `xixihhhh/hotclip` (`schema_version: "1.0"`, `tracks[{ id, kind }]`, `shots[]`)
 * - `xixihhhh/clipforge` (`schema_version: "1.0"`, `source_tool`, `fps`, `aspect_ratio`, `tracks[]`, `shots[]`, `metadata`)
 * - `xixihhhh/ai-short-drama-skill` (Dramake)
 *
 * Preserves secondary overlays, multi-track audio clips, markers, transforms, and
 * proprietary effects losslessly under `metadata.cutbridge` while keeping top-level
 * `tracks[]` and `shots[]` strictly conformant to v1.0 primary-visual-shots invariants.
 */
import { basename } from "node:path";
import {
  type AudioFade,
  type ClipCrop,
  type ClipKeyframes,
  type MediaAsset,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  computeAspectRatio,
  dimensionsFromAspectRatio,
  getSubtitleClips,
  hasAudioFade,
  hasClipKeyframes,
  isNonIdentityCrop,
} from "../core/ir.js";
import {
  compareRational,
  dbToGain,
  frameRateFromNumber,
  frameRateToNumber,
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
  generated_at?: string;
  created_at?: string;
  project_id?: string;
  title?: string;
  fps: number;
  aspect_ratio: string;
  tracks: ShotManifestTrack[];
  shots: ShotManifestShot[];
  metadata?: Record<string, unknown>;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function asRec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function normalizeManifestKind(raw: unknown): { kind: ShotManifestTrackKind; role?: string } {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "video";
  if (s === "video" || s === "visual") return { kind: "video" };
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
  return { kind: "video" };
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
  const fps = frameRateFromNumber(fpsNum);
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
      const candidate = fromSeconds(durSec, fps);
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
      duration: fromSeconds(Math.max(1, durSec), fps),
      ...(mediaType === "video" ? { width, height } : {}),
      hasVideo: mediaType !== "audio",
      hasAudio: true,
    };
    assets.push(asset);
    assetByUri.set(key, asset);
    return asset;
  }

  // Parse primary visual shots
  const rawShots = Array.isArray(obj.shots) ? obj.shots : [];
  const primaryClips: TimelineClip[] = [];
  const collectedSubtitles: TimelineClip[] = [];
  const cbShotExtras = asRec(cbMeta?.shotExtras) ?? {};

  for (let i = 0; i < rawShots.length; i++) {
    const s = asRec(rawShots[i]);
    if (!s) continue;
    const declaredKind = s.kind ?? s.track_kind ?? s.media_kind;
    if (typeof declaredKind === "string" && declaredKind !== "video") continue;

    const id = typeof s.id === "string" && s.id.trim() ? s.id.trim() : `shot-${String(i + 1).padStart(3, "0")}`;
    const title = typeof s.title === "string" && s.title.trim() ? s.title.trim() : id;
    const sourceUri = typeof s.source_uri === "string" ? s.source_uri.trim() : "";
    const sourceInSec = Number(s.source_in_s ?? 0);
    const sourceOutSec = Number(s.source_out_s ?? 0);
    const timelineInSec = Number(s.timeline_in_s ?? 0);
    const timelineOutSec = Number(s.timeline_out_s ?? 0);
    if (!Number.isFinite(timelineInSec) || !Number.isFinite(timelineOutSec) || timelineOutSec <= timelineInSec) {
      continue;
    }
    const speed = typeof s.speed === "number" && s.speed > 0 ? s.speed : 1;
    const asset = ensureAsset(sourceUri, "video", Math.max(sourceOutSec, timelineOutSec), title);
    const extra = asRec(cbShotExtras[id]);

    const transIn = typeof s.transition_in === "string" && s.transition_in !== "cut"
      ? { type: s.transition_in, duration: fromSeconds(0.5, fps) }
      : undefined;
    const transOut = typeof s.transition_out === "string" && s.transition_out !== "cut"
      ? { type: s.transition_out, duration: fromSeconds(0.5, fps) }
      : undefined;

    primaryClips.push({
      id,
      name: title,
      assetId: asset?.id,
      sourcePath: sourceUri || undefined,
      sourceIn: fromSeconds(Math.max(0, sourceInSec), fps),
      sourceOut: fromSeconds(Math.max(sourceInSec, sourceOutSec), fps),
      timelineIn: fromSeconds(timelineInSec, fps),
      timelineOut: fromSeconds(timelineOutSec, fps),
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
      ...(transIn ? { transitionIn: transIn } : {}),
      ...(transOut ? { transitionOut: transOut } : {}),
      metadata: {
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
        const tlIn = fromSeconds(st, fps);
        const tlOut = fromSeconds(en, fps);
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
          textStyle: {
            ...(typeof sub.speaker === "string" ? { speaker: sub.speaker } : {}),
            ...(typeof sub.language === "string" ? { language: sub.language } : {}),
          },
        });
      }
    }
  }

  tracks.push({
    id: "v1",
    name: "V1 Main",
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
        const srcIn = fromSeconds(Number(c.sourceInSec ?? 0), fps);
        const srcOut = fromSeconds(Number(c.sourceOutSec ?? 0), fps);
        const tlIn = fromSeconds(Number(c.timelineInSec ?? 0), fps);
        const tlOut = fromSeconds(Number(c.timelineOutSec ?? 0), fps);
        const mediaType: MediaAsset["mediaType"] =
          kind === "audio" || kind === "voiceover" || kind === "bgm" ? "audio" : "video";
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
          ...(typeof c.text === "string" ? { text: c.text } : {}),
        });
      }
      tracks.push({
        id: trackId,
        name: typeof t.name === "string" ? t.name : trackId,
        kind,
        index: typeof t.index === "number" ? t.index : tracks.length,
        clips: tClips,
      });
    }
  }

  // Also materialize plain v1.0 track URIs (e.g. ClipForge voiceover/BGM tracks without cutbridge metadata)
  const totalSec = primaryClips.reduce((acc, c) => Math.max(acc, toSeconds(c.timelineOut)), 0);
  const rawTracks = Array.isArray(obj.tracks) ? obj.tracks : [];
  let extraAudioIdx = tracks.filter((t) => t.kind === "audio" || t.kind === "voiceover" || t.kind === "bgm").length;
  for (const rawT of rawTracks) {
    const t = asRec(rawT);
    if (!t) continue;
    const tId = typeof t.id === "string" ? t.id : typeof t.track_id === "string" ? t.track_id : "";
    if (tId && restoredExtraTrackIds.has(tId)) continue;
    const { kind, role } = normalizeManifestKind(t.kind ?? t.type ?? t.track_type);
    const uri = typeof t.uri === "string" ? t.uri.trim() : "";
    if (kind === "audio" && uri && totalSec > 0) {
      const resolvedRole = (typeof t.role === "string" ? t.role : role ?? "").toLowerCase();
      const irKind: TrackKind =
        resolvedRole === "bgm" || resolvedRole === "music"
          ? "bgm"
          : resolvedRole === "voiceover" || resolvedRole === "narration"
            ? "voiceover"
            : "audio";
      const asset = ensureAsset(uri, "audio", totalSec, typeof t.name === "string" ? t.name : undefined);
      const vol = typeof t.volume === "number" ? gainToDb(t.volume) : 0;
      tracks.push({
        id: tId || `a${extraAudioIdx + 1}`,
        name: typeof t.name === "string" ? t.name : irKind === "bgm" ? "BGM" : "Voiceover",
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
            sourceOut: fromSeconds(totalSec, fps),
            timelineIn: zeroTime(fps.num),
            timelineOut: fromSeconds(totalSec, fps),
            speed: 1,
            volumeDb: vol,
            opacity: 1,
            enabled: !t.muted,
          },
        ],
      });
    }
  }

  // Deduplicate & add subtitle track
  const hasRestoredSubTrack = tracks.some((t) => t.kind === "subtitle");
  if (!hasRestoredSubTrack && collectedSubtitles.length > 0) {
    const seen = new Set<string>();
    const uniqueSubs = collectedSubtitles.filter((sub) => {
      const key = `${round3(toSeconds(sub.timelineIn))}:${round3(toSeconds(sub.timelineOut))}:${sub.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    tracks.push({
      id: "t1",
      name: "Subtitles",
      kind: "subtitle",
      index: 0,
      clips: uniqueSubs,
    });
  }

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
        time: fromSeconds(Number(m.timeSec ?? 0), fps),
        color: (typeof m.color === "string" ? m.color : "blue") as TimelineMarker["color"],
        origin: m.origin === "cutbridge-downgrade" ? "cutbridge-downgrade" : "user",
      });
    }
  }

  return {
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
      source_tool: typeof obj.source_tool === "string" ? obj.source_tool : "hotclip",
      ...(typeof obj.project_id === "string" ? { project_id: obj.project_id } : {}),
    },
  };
}

/**
 * Serialize canonical `TimelineIR` into `shot-manifest.json` v1.0.
 *
 * Uses `source_tool: "hotclip"` (or incoming `clipforge`/`hotclip`/`dramake`) when
 * `compat` is `"clipforge"` or omitted for maximum cross-repo compatibility across
 * `xixihhhh/hotclip`, `xixihhhh/clipforge`, and `xixihhhh/ai-short-drama-skill`.
 */
export function serializeShotManifest(
  ir: TimelineIR,
  opts?: { sourceTool?: string }
): string {
  const fpsVal = round3(frameRateToNumber(ir.fps));
  const aspectRatio = computeAspectRatio(ir.width, ir.height);
  const incomingSourceTool =
    typeof ir.metadata?.source_tool === "string" ? ir.metadata.source_tool : undefined;
  const sourceTool = opts?.sourceTool ?? incomingSourceTool ?? "hotclip";

  const primaryVideo =
    ir.tracks.find((t) => t.kind === "video" && t.index === 0) ??
    ir.tracks.find((t) => t.kind === "video") ??
    ir.tracks.find((t) => t.kind === "overlay");

  const allSubs = getSubtitleClips(ir);

  const shotExtras: Record<string, unknown> = {};
  const shots: ShotManifestShot[] = (primaryVideo?.clips ?? []).map((clip, idx) => {
    const tlIn = round3(toSeconds(clip.timelineIn));
    const tlOut = round3(toSeconds(clip.timelineOut));
    const srcIn = round3(toSeconds(clip.sourceIn));
    const srcOut = round3(toSeconds(clip.sourceOut));
    const id = clip.id || `shot-${String(idx + 1).padStart(3, "0")}`;

    // Attach subtitles overlapping this shot's timeline window
    const overlappingSubs: ShotManifestSubtitle[] = allSubs
      .filter((sub) => {
        const sIn = toSeconds(sub.timelineIn);
        const sOut = toSeconds(sub.timelineOut);
        return sOut > tlIn && sIn < tlOut;
      })
      .map((sub) => ({
        start_s: round3(toSeconds(sub.timelineIn)),
        end_s: round3(toSeconds(sub.timelineOut)),
        text: (sub.text ?? "").trim(),
        ...(sub.textStyle?.speaker ? { speaker: sub.textStyle.speaker } : {}),
        ...(sub.textStyle?.language ? { language: sub.textStyle.language } : {}),
      }));

    shotExtras[id] = {
      volumeDb: clip.volumeDb,
      opacity: clip.opacity,
      enabled: clip.enabled,
      ...(clip.reelName ? { reelName: clip.reelName } : {}),
      ...(clip.transform ? { transform: clip.transform } : {}),
      ...(isNonIdentityCrop(clip.crop) ? { crop: clip.crop } : {}),
      ...(hasClipKeyframes(clip.keyframes) ? { keyframes: clip.keyframes } : {}),
      ...(hasAudioFade(clip.audioFade) ? { audioFade: clip.audioFade } : {}),
      ...(clip.effects && clip.effects.length > 0 ? { effects: clip.effects } : {}),
    };

    return {
      id,
      title: clip.name,
      source_uri: clip.sourcePath ?? "",
      source_in_s: srcIn,
      source_out_s: Math.max(srcIn, srcOut),
      timeline_in_s: tlIn,
      timeline_out_s: Math.max(tlIn + 0.001, tlOut),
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

    manifestTracks.push({
      id: track.id,
      kind: canonicalKind,
      name: track.name,
      ...(role ? { role } : {}),
      ...(canonicalKind === "audio" && firstClipWithUri?.sourcePath
        ? { uri: firstClipWithUri.sourcePath }
        : {}),
      ...(avgVolGain !== undefined ? { volume: avgVolGain } : {}),
      ...(track.muted ? { muted: true } : {}),
    });

    if (track !== primaryVideo) {
      extraTracksMeta.push({
        id: track.id,
        name: track.name,
        kind: track.kind,
        index: track.index,
        clips: track.clips.map((c) => ({
          id: c.id,
          name: c.name,
          sourcePath: c.sourcePath,
          sourceInSec: round3(toSeconds(c.sourceIn)),
          sourceOutSec: round3(toSeconds(c.sourceOut)),
          timelineInSec: round3(toSeconds(c.timelineIn)),
          timelineOutSec: round3(toSeconds(c.timelineOut)),
          speed: c.speed,
          volumeDb: c.volumeDb,
          opacity: c.opacity,
          enabled: c.enabled,
          ...(c.reelName ? { reelName: c.reelName } : {}),
          ...(c.transform ? { transform: c.transform } : {}),
          ...(isNonIdentityCrop(c.crop) ? { crop: c.crop } : {}),
          ...(hasClipKeyframes(c.keyframes) ? { keyframes: c.keyframes } : {}),
          ...(hasAudioFade(c.audioFade) ? { audioFade: c.audioFade } : {}),
          ...(c.text !== undefined ? { text: c.text } : {}),
        })),
      });
    }
  }

  const manifest: UnifiedShotManifest = {
    schema_version: "1.0",
    source_tool: sourceTool,
    generated_at: new Date().toISOString(),
    title: ir.name,
    fps: fpsVal,
    aspect_ratio: aspectRatio,
    tracks: manifestTracks,
    shots,
    metadata: {
      cutbridge: {
        width: ir.width,
        height: ir.height,
        shotExtras,
        extraTracks: extraTracksMeta,
        markers: ir.markers.map((m) => ({
          id: m.id,
          name: m.name,
          note: m.note,
          timeSec: round3(toSeconds(m.time)),
          color: m.color,
          origin: m.origin ?? "user",
        })),
      },
    },
  };

  return `${JSON.stringify(manifest, null, 2)}\n`;
}
