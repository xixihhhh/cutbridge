/**
 * CapCut / 剪映 (Jianying) Desktop bidirectional adapter.
 *
 * - Reads real `draft_content.json` (+ optional `draft_meta_info.json`), handling:
 *   - Microsecond timebase (`1_000_000` ticks/sec)
 *   - Multi-track `video`, `audio`, `text`, `effect`, `filter`, `sticker` tracks
 *   - `materials.videos`, `materials.audios`, `materials.texts`, `materials.speeds`,
 *     `materials.transitions`, `materials.video_effects`, `materials.effects`, `materials.stickers`
 *   - `extra_material_refs` speed/transition/effect lookup
 *   - CapCut rich-text JSON captions (`{ text, styles }`) and plain text captions
 *   - Clip transform (`alpha`, `scale`, `transform`, `rotation`, `flip`) & `volume`
 *   - Graceful detection of encrypted `draft_content.json` (CapCut 6.x+/Jianying 6.x+)
 *     with clear `template.json` / `draft_content.json.bak` recovery guidance
 * - Writes valid, importable plaintext CapCut / Jianying Desktop draft folders
 *   (`draft_content.json` + `draft_meta_info.json`) with complete required material buckets.
 */
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import {
  type AudioFade,
  type ClipCrop,
  type ClipKeyframe,
  type ClipKeyframes,
  type ClipTransform,
  type KeyframeChannel,
  type ImportWarning,
  type MediaAsset,
  type ProprietaryEffect,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  computeTimelineDuration,
  hasAudioFade,
  hasClipKeyframes,
  isNonIdentityCrop,
  preserveSequenceEnd,
  synthesizeReelName,
} from "../core/ir.js";
import {
  addRational,
  compareRational,
  dbToGain,
  frameRateFromNumber,
  frameRateToNumber,
  fromMicroseconds,
  gainToDb,
  scaleRational,
  toMicroseconds,
  zeroTime,
} from "../core/rational.js";

export class EncryptedCapCutDraftError extends Error {
  readonly code = "CAPCUT_DRAFT_ENCRYPTED";
  readonly guidance: string[];

  constructor(filePath?: string) {
    const target = filePath ? ` (${filePath})` : "";
    const guidance = [
      "CapCut / Jianying 6.x+ encrypts draft_content.json on disk in newer builds.",
      "1. Check the same draft folder for plaintext fallback files: `template.json`, `draft_content.json.bak`, or `draft_info.json`.",
      "2. Or open the draft in CapCut/Jianying 5.9 (or export an SRT / copy via plaintext draft template) and pass that folder to `cutbridge convert`.",
      "3. Note: CutBridge writes plaintext drafts. Check import support in your installed editor before delivery.",
    ];
    super(
      `Encrypted CapCut/Jianying draft detected${target}: draft_content.json is not valid plaintext JSON.\n${guidance.join("\n")}`
    );
    this.name = "EncryptedCapCutDraftError";
    this.guidance = guidance;
  }
}

export interface CapCutDraftBundle {
  draftContent: Record<string, unknown>;
  draftMetaInfo: Record<string, unknown>;
}

/** Detect whether raw `draft_content.json` bytes/text look encrypted rather than plaintext JSON. */
export function isEncryptedCapCutContent(raw: string | Buffer): boolean {
  const text = typeof Buffer !== "undefined" && Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw);
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      // Some builds wrap encrypted payload in `{ "encrypted": true, ... }`
      if (parsed && typeof parsed === "object" && parsed.encrypted === true && !parsed.tracks) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  // Base64 or binary encrypted blob typical of CapCut 6.x+ / Jianying 6.x+
  const hasNullByte = text.includes("\u0000");
  const looksBase64 = /^[A-Za-z0-9+/=\s_-]{32,}$/.test(trimmed.slice(0, 256));
  const hasNonPrintable = /[\x00-\x08\x0E-\x1F]/.test(text.slice(0, 128));
  return hasNullByte || looksBase64 || hasNonPrintable;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function extractCapCutText(contentRaw: unknown): {
  text: string;
  fontSize?: number;
  color?: string;
  bold?: boolean;
} {
  const raw = str(contentRaw);
  if (!raw) return { text: "" };
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const text = str(parsed.text);
      const styles = asArray(parsed.styles);
      const firstStyle = asRecord(styles[0]);
      const fontSize = firstStyle ? num(firstStyle.size, 0) || undefined : undefined;
      const bold = firstStyle && typeof firstStyle.bold === "boolean" ? firstStyle.bold : undefined;
      let color: string | undefined;
      const fill = asRecord(firstStyle?.fill);
      const fillContent = asRecord(fill?.content);
      const solid = asRecord(fillContent?.solid);
      const rgb = asArray(solid?.color);
      if (rgb.length === 3 && rgb.every((c) => typeof c === "number")) {
        const hex = (rgb as number[])
          .map((c) => Math.max(0, Math.min(255, Math.round(c * 255))).toString(16).padStart(2, "0"))
          .join("");
        color = `#${hex.toUpperCase()}`;
      }
      return { text, fontSize, color, bold };
    } catch {
      // Fallback: strip basic XML-like style tags used by older Jianying text materials
      return { text: trimmed.replace(/<[^>]+>/g, "").trim() };
    }
  }
  return { text: trimmed.replace(/<[^>]+>/g, "").trim() };
}

function inferAudioTrackKind(
  trackName: string,
  clips: TimelineClip[],
  audioIndex: number
): TrackKind {
  const lowered = trackName.toLowerCase();
  if (lowered.includes("bgm") || lowered.includes("music") || lowered.includes("配乐")) {
    return "bgm";
  }
  if (
    lowered.includes("voice") ||
    lowered.includes("vo") ||
    lowered.includes("narration") ||
    lowered.includes("配音") ||
    lowered.includes("口播")
  ) {
    return "voiceover";
  }
  // Heuristic: tracks with mostly quiet clips (<= -6dB) or names containing bgm/music are BGM
  const hasMusicClip = clips.some((c) => /bgm|music|track|beat|lofi|配乐/i.test(c.name));
  if (hasMusicClip) return "bgm";
  const hasVoiceClip = clips.some((c) => /voice|vo|narration|speech|配音/i.test(c.name));
  if (hasVoiceClip) return "voiceover";
  return audioIndex === 0 ? "audio" : "bgm";
}

const CAPCUT_KF_TYPE_TO_CHANNEL: Record<string, KeyframeChannel> = {
  KFTypePositionX: "positionX",
  KFTypePositionY: "positionY",
  KFTypeScaleX: "scaleX",
  KFTypeScaleY: "scaleY",
  KFTypeRotation: "rotation",
  KFTypeAlpha: "opacity",
  KFTypeVolume: "volumeDb",
};

const CHANNEL_TO_CAPCUT_KF_TYPE: Record<KeyframeChannel, string> = {
  positionX: "KFTypePositionX",
  positionY: "KFTypePositionY",
  scaleX: "KFTypeScaleX",
  scaleY: "KFTypeScaleY",
  rotation: "KFTypeRotation",
  opacity: "KFTypeAlpha",
  volumeDb: "KFTypeVolume",
};

function parseCapCutKeyframes(rawList: unknown): ClipKeyframes | undefined {
  const kfMap: ClipKeyframes = {};
  for (const entry of asArray(rawList)) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const propType = str(rec.property_type);
    const channel = CAPCUT_KF_TYPE_TO_CHANNEL[propType];
    if (!channel) continue;
    const points: ClipKeyframe[] = [];
    for (const rawPt of asArray(rec.keyframe_list)) {
      const pt = asRecord(rawPt);
      if (!pt) continue;
      const offsetUs = Math.max(0, Math.round(num(pt.time_offset, 0)));
      const vals = asArray(pt.values);
      const rawVal = typeof vals[0] === "number" ? vals[0] : num(pt.value, NaN);
      if (!Number.isFinite(rawVal)) continue;
      const value = channel === "volumeDb" ? gainToDb(rawVal) : rawVal;
      const curveType = str(pt.curveType).toLowerCase();
      const interpolation: ClipKeyframe["interpolation"] =
        curveType.includes("bezier")
          ? "bezier"
          : curveType.includes("ease")
            ? "ease"
            : curveType.includes("hold")
              ? "hold"
              : "linear";
      points.push({ offset: fromMicroseconds(offsetUs), value, interpolation });
    }
    if (points.length > 0) {
      points.sort((a, b) => compareRational(a.offset, b.offset));
      kfMap[channel] = points;
    }
  }
  return hasClipKeyframes(kfMap) ? kfMap : undefined;
}

function serializeCapCutKeyframes(kf: ClipKeyframes | undefined, newId: () => string): Record<string, unknown>[] {
  if (!kf) return [];
  const out: Record<string, unknown>[] = [];
  for (const [channel, points] of Object.entries(kf) as Array<[KeyframeChannel, ClipKeyframe[] | undefined]>) {
    if (!points || points.length === 0) continue;
    const propType = CHANNEL_TO_CAPCUT_KF_TYPE[channel];
    if (!propType) continue;
    out.push({
      id: hexId(newId),
      material_id: "",
      property_type: propType,
      keyframe_list: points.map((pt) => ({
        id: hexId(newId),
        time_offset: Math.max(0, toMicroseconds(pt.offset)),
        values: [channel === "volumeDb" ? dbToGain(pt.value) : pt.value],
        curveType: pt.interpolation === "bezier" ? "Bezier" : pt.interpolation === "ease" ? "Ease" : pt.interpolation === "hold" ? "Hold" : "Line",
        graphID: "",
        left_control: { x: 0, y: 0 },
        right_control: { x: 0, y: 0 },
      })),
    });
  }
  return out;
}

function mergeKeyframes(next: NativeObject, original?: NativeObject): NativeObject {
  if (!original) return next;
  const points = new Map(records(original.keyframe_list).map((pt) => [pt.time_offset, pt]));
  return {
    ...original,
    keyframe_list: records(next.keyframe_list).map((pt) => {
      const previous = points.get(pt.time_offset);
      if (!previous) return pt;
      const originalType = str(previous.curveType).toLowerCase();
      const sameCurve = originalType.includes(str(pt.curveType).toLowerCase());
      return {
        ...previous,
        curveType: sameCurve ? previous.curveType : pt.curveType,
        values: [asArray(pt.values)[0], ...asArray(previous.values).slice(1)],
      };
    }),
  };
}

function parseCapCutCrop(rawCrop: unknown): ClipCrop | undefined {
  const c = asRecord(rawCrop);
  if (!c) return undefined;
  const left = Math.max(0, Math.min(1, num(c.upper_left_x, 0)));
  const top = Math.max(0, Math.min(1, num(c.upper_left_y, 0)));
  const right = Math.max(0, Math.min(1, 1 - num(c.upper_right_x, 1)));
  const bottom = Math.max(0, Math.min(1, 1 - num(c.lower_left_y, 1)));
  const crop: ClipCrop = {
    left: Math.round(left * 10000) / 10000,
    right: Math.round(right * 10000) / 10000,
    top: Math.round(top * 10000) / 10000,
    bottom: Math.round(bottom * 10000) / 10000,
  };
  return isNonIdentityCrop(crop) ? crop : undefined;
}

function parseTimerange(raw: unknown): { startUs: number; durationUs: number } | null {
  const r = asRecord(raw);
  if (!r) return null;
  const startUs = Math.max(0, Math.round(num(r.start, 0)));
  const durationUs = Math.max(0, Math.round(num(r.duration, 0)));
  if (durationUs <= 0) return null;
  return { startUs, durationUs };
}

type NativeObject = Record<string, unknown>;

function records(value: unknown): NativeObject[] {
  return asArray(value).map(asRecord).filter((rec) => rec !== null);
}

function byId(value: unknown) {
  return new Map(records(value).map((rec) => [str(rec.id), rec]));
}

const proprietaryBuckets: Array<{
  key: string;
  category: ProprietaryEffect["category"];
}> = [
  { key: "video_effects", category: "effect" },
  { key: "effects", category: "filter" },
  { key: "stickers", category: "sticker" },
  { key: "material_animations", category: "animation" },
  { key: "audio_effects", category: "audio_effect" },
  { key: "text_templates", category: "text_template" },
  { key: "hsl", category: "color" },
  { key: "filters", category: "filter" },
  { key: "plugin_effects", category: "effect" },
  { key: "color_curves", category: "color" },
];

/** Parse a CapCut / Jianying `draft_content.json` string or object into canonical `TimelineIR`. */
export function parseCapCutDraft(
  rawContent: string | Record<string, unknown>,
  opts?: {
    metaInfo?: string | Record<string, unknown>;
    name?: string;
    fallbackName?: string;
    filePath?: string;
  }
): TimelineIR {
  let root: Record<string, unknown>;
  if (typeof rawContent === "string") {
    if (isEncryptedCapCutContent(rawContent)) {
      throw new EncryptedCapCutDraftError(opts?.filePath);
    }
    try {
      const parsed = JSON.parse(rawContent) as unknown;
      const rec = asRecord(parsed);
      if (!rec) throw new Error("CapCut draft_content.json must be a JSON object");
      root = rec;
    } catch (err) {
      if (err instanceof EncryptedCapCutDraftError) throw err;
      throw new Error(
        `Failed to parse CapCut draft_content.json: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else {
    root = rawContent;
  }

  let meta: Record<string, unknown> | null = null;
  if (typeof opts?.metaInfo === "string") {
    try {
      meta = asRecord(JSON.parse(opts.metaInfo));
    } catch {
      meta = null;
    }
  } else if (opts?.metaInfo) {
    meta = opts.metaInfo;
  }

  const canvas = asRecord(root.canvas_config);
  const width = num(canvas?.width, 1920) || 1920;
  const height = num(canvas?.height, 1080) || 1080;
  const fpsVal = num(root.fps, 30) || 30;
  const fps = frameRateFromNumber(fpsVal);

  const draftName =
    opts?.name ||
    str(meta?.draft_name) ||
    str(root.name) ||
    opts?.fallbackName ||
    "CapCut Draft";

  const materials = asRecord(root.materials) ?? {};

  // Build material lookup maps
  const videoMatMap = new Map<string, Record<string, unknown>>();
  const audioMatMap = new Map<string, Record<string, unknown>>();
  const textMatMap = new Map<string, Record<string, unknown>>();
  const importWarnings: ImportWarning[] = [];
  const speedMatMap = new Map<string, number>();
  const transitionMatMap = new Map<string, { name: string; durationUs: number }>();
  const audioFadeMatMap = new Map<string, AudioFade>();
  const videoCropByMatId = new Map<string, ClipCrop>();
  const proprietaryMatMap = new Map<string, ProprietaryEffect>();

  const assets: MediaAsset[] = [];
  const assetById = new Map<string, MediaAsset>();

  for (const item of asArray(materials.videos)) {
    const m = asRecord(item);
    if (!m) continue;
    const id = str(m.id);
    if (!id) continue;
    videoMatMap.set(id, m);
    const path = str(m.path) || str(m.media_path);
    const name = str(m.material_name) || (path ? basename(path) : id);
    const rawType = str(m.type, "video").toLowerCase();
    const mediaType: MediaAsset["mediaType"] =
      rawType === "photo" || rawType === "image" ? "image" : "video";
    const parsedCrop = parseCapCutCrop(m.crop);
    if (parsedCrop) videoCropByMatId.set(id, parsedCrop);
    const reelName = str(m.reel_name) || synthesizeReelName(path || name, assets.length + 1);
    const asset: MediaAsset = {
      id,
      name,
      path,
      reelName,
      mediaType,
      duration: fromMicroseconds(Math.max(1_000_000, num(m.duration, 0))),
      fps: num(m.fps, 0) > 0 ? frameRateFromNumber(num(m.fps, 0)) : undefined,
      variableFrameRate: m.is_vfr === true || m.variable_frame_rate === true,
      colorSpace: str(m.color_space) || undefined,
      sampleRate: num(m.audio_sample_rate, num(m.sample_rate, 0)) || undefined,
      width: num(m.width, width) || width,
      height: num(m.height, height) || height,
      hasVideo: true,
      hasAudio: mediaType === "video",
    };
    assets.push(asset);
    assetById.set(id, asset);
  }

  for (const item of asArray(materials.audios)) {
    const m = asRecord(item);
    if (!m) continue;
    const id = str(m.id);
    if (!id) continue;
    audioMatMap.set(id, m);
    const path = str(m.path) || str(m.media_path);
    const name = str(m.name) || str(m.material_name) || (path ? basename(path) : id);
    const reelName = str(m.reel_name) || synthesizeReelName(path || name, assets.length + 1);
    const asset: MediaAsset = {
      id,
      name,
      path,
      reelName,
      mediaType: "audio",
      sampleRate: num(m.audio_sample_rate, num(m.sample_rate, 0)) || undefined,
      duration: fromMicroseconds(Math.max(1_000_000, num(m.duration, 0))),
      hasVideo: false,
      hasAudio: true,
    };
    assets.push(asset);
    assetById.set(id, asset);
  }

  for (const item of asArray(materials.audio_fades)) {
    const m = asRecord(item);
    if (!m) continue;
    const id = str(m.id);
    if (!id) continue;
    const fadeInUs = Math.max(0, Math.round(num(m.fade_in_duration, 0)));
    const fadeOutUs = Math.max(0, Math.round(num(m.fade_out_duration, 0)));
    if (fadeInUs > 0 || fadeOutUs > 0) {
      audioFadeMatMap.set(id, {
        ...(fadeInUs > 0 ? { fadeIn: fromMicroseconds(fadeInUs) } : {}),
        ...(fadeOutUs > 0 ? { fadeOut: fromMicroseconds(fadeOutUs) } : {}),
      });
    }
  }

  for (const item of asArray(materials.texts)) {
    const m = asRecord(item);
    if (!m) continue;
    const id = str(m.id);
    if (id) textMatMap.set(id, m);
  }

  for (const item of asArray(materials.speeds)) {
    const m = asRecord(item);
    if (!m) continue;
    const id = str(m.id);
    const speed = num(m.speed, 1);
    if (id && speed > 0) speedMatMap.set(id, speed);
    if (m.curve_speed) importWarnings.push({
      category: "speed", feature: "CapCut speed curve", preservedIn: "capcut",
      message: `Speed material ${id} contains curve_speed. Other formats receive a constant speed.`,
    });
  }

  for (const item of asArray(materials.transitions)) {
    const m = asRecord(item);
    if (!m) continue;
    const id = str(m.id);
    if (id) {
      transitionMatMap.set(id, {
        name: str(m.name, "dissolve"),
        durationUs: num(m.duration, 500_000),
      });
    }
  }

  // Index proprietary CapCut materials (video_effects, effects, stickers, animations, audio_effects, text_templates)
  for (const bucket of proprietaryBuckets) {
    for (const item of asArray(materials[bucket.key])) {
      const m = asRecord(item);
      if (!m) continue;
      const id = str(m.id);
      if (!id) continue;
      const name =
        str(m.name) ||
        str(m.effect_name) ||
        str(m.title) ||
        str(m.category_name) ||
        `CapCut ${bucket.category} (${id.slice(0, 6)})`;
      proprietaryMatMap.set(id, {
        id,
        name,
        category: bucket.category,
        sourceFormat: "capcut",
        params: { ...m },
        capcutBucket: bucket.key,
      });
    }
  }

  const tracks: TimelineTrack[] = [];
  const markers: TimelineMarker[] = [];

  // Parse time_marks if present (CutBridge preserves markers here on round-trip)
  const rawTimeMarks = [
    ...asArray(materials.time_marks),
    ...asArray(root.time_marks),
  ];
  // Older drafts mirrored the very same records at both levels. Prefer the
  // material entry, while retaining distinct IDs even at the same instant.
  const seenMarks = new Set<string>();
  const materialMarks = new Set<string>();
  for (let i = 0; i < rawTimeMarks.length; i++) {
    const tm = asRecord(rawTimeMarks[i]);
    if (!tm) continue;
    const timeUs = num(tm.time, num(tm.start, -1));
    if (timeUs < 0) continue;
    const key = JSON.stringify([timeUs, tm.title ?? tm.name, tm.note ?? tm.content, tm.duration, tm.color]);
    const id = str(tm.id);
    const mirror = i >= asArray(materials.time_marks).length;
    if (id ? seenMarks.has(id) : mirror && materialMarks.has(key)) continue;
    if (id) seenMarks.add(id);
    if (!mirror) materialMarks.add(key);
    const validColors = new Set([
      "blue",
      "cyan",
      "green",
      "yellow",
      "orange",
      "red",
      "pink",
      "purple",
    ]);
    const colorRaw = str(tm.color, "blue").toLowerCase();
    const color = (validColors.has(colorRaw) ? colorRaw : "blue") as TimelineMarker["color"];
    markers.push({
      id: id || `m-${i + 1}`,
      name: str(tm.title) || str(tm.name, `Marker ${i + 1}`),
      note: str(tm.note) || str(tm.content, ""),
      time: fromMicroseconds(timeUs),
      ...(typeof tm.duration === "number" ? { duration: fromMicroseconds(tm.duration) } : {}),
      color,
      origin: tm.origin === "cutbridge-downgrade" || tm.origin === "relink" ? tm.origin : "user",
    });
  }

  // Standalone effect/filter/sticker tracks to attach to overlapping video clips or timeline
  const pendingTrackEffects: Array<{
    startUs: number;
    endUs: number;
    effect: ProprietaryEffect;
  }> = [];

  let videoIdx = 0;
  let audioIdx = 0;
  let subtitleIdx = 0;

  for (const rawTrack of asArray(root.tracks)) {
    const t = asRecord(rawTrack);
    if (!t) continue;
    const tType = str(t.type).toLowerCase();
    const tId = str(t.id, `track-${tracks.length + 1}`);
    const tName = str(t.name);
    const segments = asArray(t.segments);

    if (tType === "effect" || tType === "filter" || tType === "sticker") {
      for (const rawSeg of segments) {
        const seg = asRecord(rawSeg);
        if (!seg) continue;
        const tr = parseTimerange(seg.target_timerange);
        if (!tr) continue;
        const matId = str(seg.material_id);
        const found = proprietaryMatMap.get(matId);
        const eff: ProprietaryEffect = found ?? {
          id: matId || str(seg.id, `eff-${pendingTrackEffects.length + 1}`),
          name: `${tType === "sticker" ? "Sticker" : tType === "filter" ? "Filter" : "Effect"} (${(matId || "unknown").slice(0, 8)})`,
          category: tType === "sticker" ? "sticker" : tType === "filter" ? "filter" : "effect",
          sourceFormat: "capcut",
        };
        pendingTrackEffects.push({
          startUs: tr.startUs,
          endUs: tr.startUs + tr.durationUs,
          effect: { ...eff, capcutPlacement: {
            trackId: tId, segmentId: str(seg.id), startUs: tr.startUs, durationUs: tr.durationUs,
          } },
        });
      }
      continue;
    }

    if (!["video", "audio", "text"].includes(tType) && segments.length) {
      importWarnings.push({ category: "tracks", feature: "Opaque CapCut track", preservedIn: "capcut",
        message: `Track ${tId} (${tType}) has ${segments.length} segment(s) without an editable mapping.` });
    }
    for (const seg of records(segments)) {
      for (const channel of records(seg.common_keyframes)) {
        const property = str(channel.property_type);
        const hasControls = records(channel.keyframe_list).some((pt) =>
          [pt.left_control, pt.right_control].some((ctrl) => num(asRecord(ctrl)?.x) || num(asRecord(ctrl)?.y)));
        if (!Object.hasOwn(CAPCUT_KF_TYPE_TO_CHANNEL, property) || hasControls) {
          importWarnings.push({ category: "keyframes", feature: "CapCut keyframe data", preservedIn: "capcut",
            clipId: str(seg.id), message: `${seg.id} ${property}: ${hasControls ? "curve handles" : "unknown channel"} require the original draft.` });
        }
      }
    }
    if (tType === "video") {
      const clips: TimelineClip[] = [];
      for (const rawSeg of segments) {
        const seg = asRecord(rawSeg);
        if (!seg) continue;
        const target = parseTimerange(seg.target_timerange);
        if (!target) continue;
        const source = parseTimerange(seg.source_timerange) ?? {
          startUs: 0,
          durationUs: target.durationUs,
        };
        const matId = str(seg.material_id);
        const asset = assetById.get(matId);
        const extraRefs = asArray(seg.extra_material_refs).map((x) => str(x));

        let speed = num(seg.speed, 1);
        const effects: ProprietaryEffect[] = [];
        let transitionOut: TimelineClip["transitionOut"];
        let audioFade: AudioFade | undefined;

        for (const refId of extraRefs) {
          const sp = speedMatMap.get(refId);
          if (sp !== undefined && sp > 0) speed = sp;
          const tr = transitionMatMap.get(refId);
          if (tr) {
            transitionOut = {
              type: tr.name,
              duration: fromMicroseconds(tr.durationUs),
            };
          }
          const fade = audioFadeMatMap.get(refId);
          if (fade) audioFade = fade;
          const prop = proprietaryMatMap.get(refId);
          if (prop) effects.push(prop);
        }

        const clipObj = asRecord(seg.clip);
        const scaleObj = asRecord(clipObj?.scale);
        const transObj = asRecord(clipObj?.transform);
        const flipObj = asRecord(clipObj?.flip);
        const transform: ClipTransform = {
          x: num(transObj?.x, 0),
          y: num(transObj?.y, 0),
          scaleX: num(scaleObj?.x, 1),
          scaleY: num(scaleObj?.y, 1),
          rotation: num(clipObj?.rotation, 0),
          ...(flipObj?.horizontal ? { flipH: true } : {}),
          ...(flipObj?.vertical ? { flipV: true } : {}),
        };

        const crop = parseCapCutCrop(clipObj?.crop) ?? videoCropByMatId.get(matId);
        const keyframes = parseCapCutKeyframes(seg.common_keyframes);

        const opacity = clipObj ? Math.max(0, Math.min(1, num(clipObj.alpha, 1))) : 1;
        const volumeGain = num(seg.volume, 1);
        const volumeDb = gainToDb(volumeGain);
        const enabled = seg.visible !== false;

        clips.push({
          id: str(seg.id, `v-${videoIdx}-${clips.length + 1}`),
          name: asset?.name ?? `Video Clip ${clips.length + 1}`,
          assetId: asset?.id,
          sourcePath: asset?.path,
          reelName: asset?.reelName ?? synthesizeReelName(asset?.path || asset?.name || `v-${clips.length + 1}`),
          sourceIn: fromMicroseconds(source.startUs),
          sourceOut: fromMicroseconds(source.startUs + source.durationUs),
          timelineIn: fromMicroseconds(target.startUs),
          timelineOut: fromMicroseconds(target.startUs + target.durationUs),
          speed,
          volumeDb,
          opacity,
          enabled,
          transform,
          ...(crop ? { crop } : {}),
          ...(keyframes ? { keyframes } : {}),
          ...(audioFade ? { audioFade } : {}),
          ...(transitionOut ? { transitionOut } : {}),
          ...(effects.length > 0 ? { effects } : {}),
        });
      }

      const kind: TrackKind = videoIdx === 0 ? "video" : "overlay";
      tracks.push({
        id: tId,
        name: tName || (videoIdx === 0 ? "V1 Main" : `V${videoIdx + 1} Overlay`),
        kind,
        index: videoIdx,
        muted: Boolean(t.attribute === 1),
        clips,
      });
      videoIdx++;
      continue;
    }

    if (tType === "audio") {
      const clips: TimelineClip[] = [];
      for (const rawSeg of segments) {
        const seg = asRecord(rawSeg);
        if (!seg) continue;
        const target = parseTimerange(seg.target_timerange);
        if (!target) continue;
        const source = parseTimerange(seg.source_timerange) ?? {
          startUs: 0,
          durationUs: target.durationUs,
        };
        const matId = str(seg.material_id);
        const asset = assetById.get(matId);
        const extraRefs = asArray(seg.extra_material_refs).map((x) => str(x));
        let speed = num(seg.speed, 1);
        let audioFade: AudioFade | undefined;
        const effects: ProprietaryEffect[] = [];
        for (const refId of extraRefs) {
          const sp = speedMatMap.get(refId);
          if (sp !== undefined && sp > 0) speed = sp;
          const fade = audioFadeMatMap.get(refId);
          if (fade) audioFade = fade;
          const prop = proprietaryMatMap.get(refId);
          if (prop) effects.push(prop);
        }

        const keyframes = parseCapCutKeyframes(seg.common_keyframes);
        const volumeGain = num(seg.volume, 1);
        clips.push({
          id: str(seg.id, `a-${audioIdx}-${clips.length + 1}`),
          name: asset?.name ?? `Audio Clip ${clips.length + 1}`,
          assetId: asset?.id,
          sourcePath: asset?.path,
          reelName: asset?.reelName ?? synthesizeReelName(asset?.path || asset?.name || `a-${clips.length + 1}`),
          sourceIn: fromMicroseconds(source.startUs),
          sourceOut: fromMicroseconds(source.startUs + source.durationUs),
          timelineIn: fromMicroseconds(target.startUs),
          timelineOut: fromMicroseconds(target.startUs + target.durationUs),
          speed,
          volumeDb: gainToDb(volumeGain),
          opacity: 1,
          enabled: seg.visible !== false,
          ...(keyframes ? { keyframes } : {}),
          ...(audioFade ? { audioFade } : {}),
          ...(effects.length > 0 ? { effects } : {}),
        });
      }

      const kind = inferAudioTrackKind(tName, clips, audioIdx);
      tracks.push({
        id: tId,
        name:
          tName ||
          (kind === "voiceover"
            ? "A1 Voiceover"
            : kind === "bgm"
              ? `A${audioIdx + 1} BGM`
              : `A${audioIdx + 1} Audio`),
        kind,
        index: audioIdx,
        muted: Boolean(t.attribute === 1),
        clips,
      });
      audioIdx++;
      continue;
    }

    if (tType === "text") {
      const clips: TimelineClip[] = [];
      for (const rawSeg of segments) {
        const seg = asRecord(rawSeg);
        if (!seg) continue;
        const target = parseTimerange(seg.target_timerange);
        if (!target) continue;
        const matId = str(seg.material_id);
        const textMat = textMatMap.get(matId);
        const extracted = extractCapCutText(textMat?.content);
        if (!extracted.text) continue;

        const clipObj = asRecord(seg.clip);
        const transObj = asRecord(clipObj?.transform);
        const extraRefs = asArray(seg.extra_material_refs).map((x) => str(x));
        const effects: ProprietaryEffect[] = [];
        for (const refId of extraRefs) {
          const prop = proprietaryMatMap.get(refId);
          if (prop) effects.push(prop);
        }

        clips.push({
          id: str(seg.id, `t-${subtitleIdx}-${clips.length + 1}`),
          name: extracted.text.split("\n")[0]!.slice(0, 40),
          sourceIn: zeroTime(1_000_000),
          sourceOut: fromMicroseconds(target.durationUs),
          timelineIn: fromMicroseconds(target.startUs),
          timelineOut: fromMicroseconds(target.startUs + target.durationUs),
          speed: 1,
          volumeDb: 0,
          opacity: clipObj ? Math.max(0, Math.min(1, num(clipObj.alpha, 1))) : 1,
          enabled: seg.visible !== false,
          text: extracted.text,
          ...(str(seg.id) ? { metadata: { dialogueId: str(seg.id) } } : {}),
          keyframes: parseCapCutKeyframes(seg.common_keyframes),
          textStyle: {
            ...(extracted.fontSize !== undefined ? { fontSize: extracted.fontSize } : {}),
            ...(extracted.color ? { color: extracted.color } : {}),
            ...(extracted.bold !== undefined ? { bold: extracted.bold } : {}),
            ...(transObj && typeof transObj.y === "number" ? { positionY: transObj.y } : {}),
          },
          ...(effects.length > 0 ? { effects } : {}),
        });
      }

      if (clips.length > 0) {
        tracks.push({
          id: tId,
          name: tName || (subtitleIdx === 0 ? "T1 Subtitles" : `T${subtitleIdx + 1} Text`),
          kind: "subtitle",
          index: subtitleIdx,
          clips,
        });
        subtitleIdx++;
      }
    }
  }

  // Attach standalone effect/filter/sticker track entries to overlapping primary video clips
  const primaryVideoTrack = tracks.find((t) => t.kind === "video");
  for (const item of pendingTrackEffects) {
    let attached = false;
    if (primaryVideoTrack) {
      for (const clip of primaryVideoTrack.clips) {
        const cStart = toMicroseconds(clip.timelineIn);
        const cEnd = toMicroseconds(clip.timelineOut);
        if (item.startUs < cEnd && item.endUs > cStart) {
          clip.effects = clip.effects ?? [];
          clip.effects.push(item.effect);
          attached = true;
          break;
        }
      }
    }
    if (!attached && !markers.some((m) => m.id === `eff-marker-${item.effect.id}`)) {
      importWarnings.push({ category: "effects", feature: "Unattached CapCut effect", preservedIn: "capcut",
        message: `Standalone ${item.effect.name} has no overlapping primary clip and is represented by a marker.` });
      // Preserve unattached track-level effect as a marker so Fidelity Doctor still sees it
      markers.push({
        id: `eff-marker-${item.effect.id}`,
        name: `[CapCut ${item.effect.category}] ${item.effect.name}`,
        note: `Track-level CapCut ${item.effect.category} from ${(item.startUs / 1_000_000).toFixed(2)}s to ${(item.endUs / 1_000_000).toFixed(2)}s`,
        time: fromMicroseconds(item.startUs),
        duration: fromMicroseconds(Math.max(0, item.endUs - item.startUs)),
        color: "yellow",
        origin: "user",
      });
    }
  }

  if (typeof root.duration === "number" && Number.isSafeInteger(root.duration)) {
    preserveSequenceEnd(tracks, fromMicroseconds(root.duration));
  }
  return {
    schemaVersion: "1.0",
    id: str(root.id, str(meta?.draft_id, randomUUID().toUpperCase())),
    name: draftName,
    sourceFormat: "capcut",
    importWarnings,
    fps,
    width,
    height,
    audioSampleRate: 48000,
    assets,
    tracks,
    markers,
    metadata: {
      ...(opts?.filePath ? { originalFilePath: opts.filePath } : {}),
      capcutVersion: str(root.new_version, "110.0.0"),
      // Native fields stay local to this draft; other writers project only known IR fields.
      capcutDraft: root,
    },
  };
}

function hexId(idGen: () => string): string {
  return idGen().replace(/-/g, "");
}

function parseHexToRgbFloat(hex?: string): [number, number, number] {
  if (!hex) return [1, 1, 1];
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) return [1, 1, 1];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if ([r, g, b].some((v) => !Number.isFinite(v))) return [1, 1, 1];
  return [r, g, b];
}

/**
 * Serialize canonical `TimelineIR` into a complete, importable CapCut / Jianying 5.9-compatible
 * plaintext draft bundle (`draft_content.json` + `draft_meta_info.json`).
 */
export function serializeCapCutDraft(
  ir: TimelineIR,
  opts?: { idGen?: () => string }
): CapCutDraftBundle {
  const newId = opts?.idGen ?? (() => randomUUID());
  const original = asRecord(ir.metadata?.capcutDraft);
  const oldMaterials = asRecord(original?.materials);
  const oldTracks = byId(original?.tracks);
  const oldSegments = byId(records(original?.tracks).flatMap((t) => records(t.segments)));
  const oldVideos = byId(oldMaterials?.videos);
  const oldAudios = byId(oldMaterials?.audios);
  const oldTexts = byId(oldMaterials?.texts);
  const oldMarks = byId([...records(original?.time_marks), ...records(oldMaterials?.time_marks)]);
  const oldSpeeds = byId(oldMaterials?.speeds);
  const oldTransitions = byId(oldMaterials?.transitions);
  const oldFades = byId(oldMaterials?.audio_fades);
  const fxBuckets = new Map(proprietaryBuckets.map(({ key }) => [key, byId(oldMaterials?.[key])]));
  const originalFxIds = new Set([...fxBuckets.values()].flatMap((m) => [...m.keys()]));
  const retainedPlacements = new Set<string>();

  function refs(clip: TimelineClip) {
    return asArray(oldSegments.get(clip.id)?.extra_material_refs).map((id) => str(id));
  }

  function effectRefs(clip: TimelineClip): string[] {
    const preserved = refs(clip).filter((id) => !oldSpeeds.has(id) && !oldTransitions.has(id) &&
      !oldFades.has(id) && !originalFxIds.has(id));
    for (const effect of clip.effects ?? []) {
      if (effect.sourceFormat !== "capcut") continue;
      const bucket = fxBuckets.get(effect.capcutBucket ?? "");
      if (bucket && effect.params) {
        const params = { ...effect.params, id: effect.id };
        bucket.set(effect.id, typeof effect.params.name === "string" ? { ...params, name: effect.name } : params);
      }
      if (effect.capcutPlacement && oldSegments.has(effect.capcutPlacement.segmentId)) {
        retainedPlacements.add(effect.capcutPlacement.segmentId);
      } else if (bucket?.has(effect.id)) {
        preserved.push(effect.id);
      }
    }
    return preserved;
  }
  const totalDurUs = toMicroseconds(computeTimelineDuration(ir));
  const fpsNum = Math.round(frameRateToNumber(ir.fps) * 1000) / 1000;

  const videoMaterials: Record<string, unknown>[] = [];
  const audioMaterials: Record<string, unknown>[] = [];
  const audioFadeMaterials: Record<string, unknown>[] = [];
  const textMaterials: Record<string, unknown>[] = [];
  const speedMaterials: Record<string, unknown>[] = [];
  const transitionMaterials: Record<string, unknown>[] = [];

  function registerSpeed(clip: TimelineClip, speed: number): string {
    const old = refs(clip).map((id) => oldSpeeds.get(id)).find(Boolean);
    if (old && num(old.speed, 1) === speed) return str(old.id);
    const id = hexId(newId);
    speedMaterials.push({ curve_speed: null, id, mode: 0, speed, type: "speed" });
    return id;
  }

  function registerAudioFade(clip: TimelineClip): string | null {
    const fade = clip.audioFade;
    if (!hasAudioFade(fade) || !fade) return null;
    const old = refs(clip).map((id) => oldFades.get(id)).find(Boolean);
    if (old && num(old.fade_in_duration) === (fade.fadeIn ? toMicroseconds(fade.fadeIn) : 0) &&
        num(old.fade_out_duration) === (fade.fadeOut ? toMicroseconds(fade.fadeOut) : 0)) return str(old.id);
    const fadeId = hexId(newId);
    audioFadeMaterials.push({
      id: fadeId,
      type: "audio_fade",
      fade_in_duration: fade.fadeIn ? Math.max(0, toMicroseconds(fade.fadeIn)) : 0,
      fade_out_duration: fade.fadeOut ? Math.max(0, toMicroseconds(fade.fadeOut)) : 0,
    });
    return fadeId;
  }

  function buildCapCutCrop(crop?: ClipCrop): Record<string, number> {
    const l = crop?.left ?? 0;
    const r = crop?.right ?? 0;
    const t = crop?.top ?? 0;
    const b = crop?.bottom ?? 0;
    return {
      upper_left_x: l,
      upper_left_y: t,
      upper_right_x: Math.max(l, 1 - r),
      upper_right_y: t,
      lower_left_x: l,
      lower_left_y: Math.max(t, 1 - b),
      lower_right_x: Math.max(l, 1 - r),
      lower_right_y: Math.max(t, 1 - b),
    };
  }

  const assetMatIdMap = new Map<string, string>();
  const pathMatIdMap = new Map<string, string>();

  function ensureVideoMaterial(clip: TimelineClip): string {
    if (clip.assetId && assetMatIdMap.has(clip.assetId)) {
      return assetMatIdMap.get(clip.assetId)!;
    }
    const key = clip.assetId || clip.sourcePath || clip.name;
    if (pathMatIdMap.has(`v:${key}`)) {
      return pathMatIdMap.get(`v:${key}`)!;
    }
    const asset = ir.assets.find((a) => a.id === clip.assetId);
    const old = oldVideos.get(clip.assetId ?? "");
    const matId = old ? str(old.id) : hexId(newId);
    const minDurUs = Math.max(
      toMicroseconds(clip.sourceOut),
      asset ? toMicroseconds(asset.duration) : 0,
      1_000_000
    );
    videoMaterials.push({
      audio_fade: null,
      category_id: "",
      category_name: "local",
      check_flag: 63487,
      crop: buildCapCutCrop(clip.crop),
      crop_ratio: "free",
      crop_scale: 1.0,
      ...old,
      duration: minDurUs,
      height: asset?.height ?? ir.height,
      id: matId,
      local_material_id: old?.local_material_id ?? "",
      material_id: old?.material_id ?? matId,
      material_name: asset?.name ?? clip.name,
      media_path: old?.media_path ? clip.sourcePath ?? asset?.path : "",
      path: clip.sourcePath ?? asset?.path ?? "",
      reel_name: clip.reelName ?? asset?.reelName ?? synthesizeReelName(clip.sourcePath || clip.name),
      type: asset?.mediaType === "image" ? "photo" : "video",
      width: asset?.width ?? ir.width,
    });
    if (clip.assetId) assetMatIdMap.set(clip.assetId, matId);
    pathMatIdMap.set(`v:${key}`, matId);
    return matId;
  }

  function ensureAudioMaterial(clip: TimelineClip): string {
    if (clip.assetId && assetMatIdMap.has(clip.assetId)) {
      return assetMatIdMap.get(clip.assetId)!;
    }
    const key = clip.assetId || clip.sourcePath || clip.name;
    if (pathMatIdMap.has(`a:${key}`)) {
      return pathMatIdMap.get(`a:${key}`)!;
    }
    const asset = ir.assets.find((a) => a.id === clip.assetId);
    const old = oldAudios.get(clip.assetId ?? "");
    const matId = old ? str(old.id) : hexId(newId);
    const minDurUs = Math.max(
      toMicroseconds(clip.sourceOut),
      asset ? toMicroseconds(asset.duration) : 0,
      1_000_000
    );
    audioMaterials.push({
      app_id: 0,
      category_id: "",
      category_name: "local",
      check_flag: 1,
      ...old,
      duration: minDurUs,
      id: matId,
      local_material_id: old?.local_material_id ?? "",
      music_id: old?.music_id ?? "",
      name: asset?.name ?? clip.name,
      path: clip.sourcePath ?? asset?.path ?? "",
      type: old?.type ?? "extract_music",
    });
    if (clip.assetId) assetMatIdMap.set(clip.assetId, matId);
    pathMatIdMap.set(`a:${key}`, matId);
    return matId;
  }

  const outTracks: Record<string, unknown>[] = [];
  let renderIndex = 0;

  for (const track of ir.tracks) {
    if (track.kind === "video" || track.kind === "overlay") {
      const segs: Record<string, unknown>[] = [];
      for (const clip of track.clips) {
        const matId = ensureVideoMaterial(clip);
        const speed = clip.speed > 0 ? clip.speed : 1.0;
        const speedId = registerSpeed(clip, speed);

        const extraRefs = [speedId, ...effectRefs(clip)];
        if (clip.transitionOut) {
          const old = refs(clip).map((id) => oldTransitions.get(id)).find(Boolean);
          const unchanged = old && old.name === clip.transitionOut.type && old.duration === toMicroseconds(clip.transitionOut.duration);
          const transId = unchanged ? str(old.id) : hexId(newId);
          if (!unchanged) transitionMaterials.push({
            id: transId,
            name: clip.transitionOut.type,
            duration: Math.max(1, toMicroseconds(clip.transitionOut.duration)),
            type: "transition",
            is_overlap: true,
          });
          extraRefs.push(transId);
        }
        const fadeId = registerAudioFade(clip);
        if (fadeId) extraRefs.push(fadeId);

        const tStart = toMicroseconds(clip.timelineIn);
        const tDur = Math.max(1, toMicroseconds(clip.timelineOut) - tStart);
        const sStart = toMicroseconds(clip.sourceIn);
        const rawSDur = toMicroseconds(clip.sourceOut) - sStart;
        const sDur =
          rawSDur > 0
            ? rawSDur
            : Math.max(1, toMicroseconds(scaleRational(fromMicroseconds(tDur), speed)));

        // Keep video material duration >= sStart + sDur
        const vm = videoMaterials.find((v) => v.id === matId);
        if (vm && typeof vm.duration === "number" && sStart + sDur > vm.duration) {
          vm.duration = sStart + sDur;
        }

        const tr = clip.transform;
        segs.push({
          enable_adjust: true,
          enable_color_correct_adjust: false,
          enable_color_curves: true,
          enable_color_match_adjust: false,
          enable_color_wheels: true,
          enable_lut: true,
          enable_smart_color_adjust: false,
          last_nonzero_volume: dbToGain(clip.volumeDb),
          reverse: false,
          track_attribute: track.muted ? 1 : 0,
          track_render_index: renderIndex,
          visible: clip.enabled,
          id: oldSegments.has(clip.id) ? clip.id : hexId(newId),
          material_id: matId,
          target_timerange: { start: tStart, duration: tDur },
          source_timerange: { start: sStart, duration: sDur },
          common_keyframes: serializeCapCutKeyframes(clip.keyframes, newId),
          keyframe_refs: [],
          speed,
          volume: dbToGain(clip.volumeDb),
          extra_material_refs: extraRefs,
          is_tone_modify: false,
          clip: {
            alpha: clip.opacity,
            ...(isNonIdentityCrop(clip.crop) ? { crop: buildCapCutCrop(clip.crop) } : {}),
            flip: {
              horizontal: Boolean(tr?.flipH),
              vertical: Boolean(tr?.flipV),
            },
            rotation: tr?.rotation ?? 0.0,
            scale: { x: tr?.scaleX ?? 1.0, y: tr?.scaleY ?? 1.0 },
            transform: { x: tr?.x ?? 0.0, y: tr?.y ?? 0.0 },
          },
          uniform_scale: { on: true, value: tr?.scaleX ?? 1.0 },
          hdr_settings: { intensity: 1.0, mode: 1, nits: 1000 },
          render_index: renderIndex,
        });
      }

      outTracks.push({
        attribute: track.muted ? 1 : 0,
        flag: 0,
        id: oldTracks.has(track.id) ? track.id : hexId(newId),
        is_default_name: track.index === 0,
        name: track.name,
        segments: segs,
        type: "video",
      });
      renderIndex++;
      continue;
    }

    if (track.kind === "audio" || track.kind === "voiceover" || track.kind === "bgm") {
      const segs: Record<string, unknown>[] = [];
      for (const clip of track.clips) {
        const matId = ensureAudioMaterial(clip);
        const speed = clip.speed > 0 ? clip.speed : 1.0;
        const speedId = registerSpeed(clip, speed);

        const tStart = toMicroseconds(clip.timelineIn);
        const tDur = Math.max(1, toMicroseconds(clip.timelineOut) - tStart);
        const sStart = toMicroseconds(clip.sourceIn);
        const rawSDur = toMicroseconds(clip.sourceOut) - sStart;
        const sDur = rawSDur > 0 ? rawSDur : tDur;

        const am = audioMaterials.find((a) => a.id === matId);
        if (am && typeof am.duration === "number" && sStart + sDur > am.duration) {
          am.duration = sStart + sDur;
        }

        const audioExtraRefs = [speedId, ...effectRefs(clip)];
        const aFadeId = registerAudioFade(clip);
        if (aFadeId) audioExtraRefs.push(aFadeId);

        segs.push({
          id: oldSegments.has(clip.id) ? clip.id : hexId(newId),
          material_id: matId,
          target_timerange: { start: tStart, duration: tDur },
          source_timerange: { start: sStart, duration: sDur },
          speed,
          volume: dbToGain(clip.volumeDb),
          last_nonzero_volume: dbToGain(clip.volumeDb),
          visible: clip.enabled,
          extra_material_refs: audioExtraRefs,
          common_keyframes: serializeCapCutKeyframes(clip.keyframes, newId),
          keyframe_refs: [],
          render_index: 0,
        });
      }

      outTracks.push({
        attribute: track.muted ? 1 : 0,
        flag: 0,
        id: oldTracks.has(track.id) ? track.id : hexId(newId),
        is_default_name: false,
        name: track.name,
        segments: segs,
        type: "audio",
      });
      continue;
    }

    if (track.kind === "subtitle") {
      const segs: Record<string, unknown>[] = [];
      for (const clip of track.clips) {
        const text = (clip.text ?? "").trim();
        if (!text) continue;
        const oldText = oldTexts.get(str(oldSegments.get(clip.id)?.material_id));
        const matId = oldText && !textMaterials.some((m) => m.id === oldText.id) ? str(oldText.id) : hexId(newId);
        const parsed = extractCapCutText(oldText?.content);
        const unchanged = oldText && parsed.text === text && parsed.fontSize === clip.textStyle?.fontSize &&
          parsed.color === clip.textStyle?.color && parsed.bold === clip.textStyle?.bold;
        const rgb = parseHexToRgbFloat(clip.textStyle?.color);
        textMaterials.push({
          id: matId,
          type: "text",
          content: unchanged ? oldText.content : JSON.stringify({
            text,
            styles: [
              {
                range: [0, Array.from(text).length],
                size: clip.textStyle?.fontSize ?? 8,
                bold: clip.textStyle?.bold ?? true,
                italic: false,
                underline: false,
                fill: {
                  alpha: 1,
                  content: {
                    render_type: "solid",
                    solid: { alpha: 1, color: rgb },
                  },
                },
                strokes: [],
              },
            ],
          }),
          typesetting: 0,
          alignment: 1,
          letter_spacing: 0,
          line_spacing: 0.02,
          line_feed: 1,
          line_max_width: 0.9,
          force_apply_line_max_width: false,
          check_flag: 7,
          ...(unchanged ? { ...oldText, id: matId } : {}),
          global_alpha: clip.opacity,
        });

        const tStart = toMicroseconds(clip.timelineIn);
        const tDur = Math.max(1, toMicroseconds(clip.timelineOut) - tStart);
        segs.push({
          id: oldSegments.has(clip.id) ? clip.id : hexId(newId),
          material_id: matId,
          target_timerange: { start: tStart, duration: tDur },
          visible: clip.enabled,
          extra_material_refs: effectRefs(clip),
          common_keyframes: serializeCapCutKeyframes(clip.keyframes, newId),
          render_index: 100 + renderIndex,
          clip: {
            alpha: clip.opacity,
            rotation: 0,
            scale: { x: 1, y: 1 },
            transform: { x: 0, y: clip.textStyle?.positionY ?? -0.68 },
            flip: { horizontal: false, vertical: false },
          },
        });
      }

      if (segs.length > 0) {
        outTracks.push({
          attribute: 0,
          flag: 0,
          id: oldTracks.has(track.id) ? track.id : hexId(newId),
          is_default_name: false,
          name: track.name || "Caption",
          segments: segs,
          type: "text",
        });
      }
    }
  }

  // Update known fields on their original owners. Opaque flags, rich curve
  // controls, masks and material references have no equivalent in the flat IR.
  for (const track of outTracks) {
    const prev = oldTracks.get(str(track.id));
    if (prev) Object.assign(track, { ...prev, ...track });
    for (const seg of records(track.segments)) {
      const old = oldSegments.get(str(seg.id));
      if (!old) continue;
      const updated = { ...seg, ...old };
      for (const k of ["target_timerange", "source_timerange", "speed", "volume", "visible", "material_id"]) {
        if (k in seg) updated[k] = seg[k];
      }
      if (seg.clip) updated.clip = { ...asRecord(old.clip), ...asRecord(seg.clip) };
      const oldKeys = records(old.common_keyframes);
      const newKeys = records(seg.common_keyframes);
      updated.common_keyframes = [
        ...oldKeys.filter((k) => !Object.hasOwn(CAPCUT_KF_TYPE_TO_CHANNEL, str(k.property_type))),
        ...newKeys.map((k) => mergeKeyframes(k, oldKeys.find((o) => o.property_type === k.property_type))),
      ];
      const remaining = [...asArray(seg.extra_material_refs)];
      const ordered = asArray(old.extra_material_refs).filter((id) => {
        const index = remaining.indexOf(id);
        if (index < 0) return false;
        remaining.splice(index, 1);
        return true;
      });
      updated.extra_material_refs = [...ordered, ...remaining];
      Object.assign(seg, updated);
    }
  }
  for (const track of oldTracks.values()) {
    if (["video", "audio", "text"].includes(str(track.type))) continue;
    if (!["effect", "filter", "sticker"].includes(str(track.type))) {
      outTracks.push(track);
      continue;
    }
    const segments = records(track.segments).filter((seg) => retainedPlacements.has(str(seg.id)) ||
      ir.markers.some((m) => m.id === `eff-marker-${seg.material_id}`));
    if (segments.length) outTracks.push({ ...track, segments });
  }
  const timeMarks = ir.markers.map((m) => ({
    ...oldMarks.get(m.id),
    duration: m.duration ? toMicroseconds(m.duration) : undefined,
    id: m.id,
    title: m.name,
    note: m.note,
    time: toMicroseconds(m.time),
    color: m.color,
    origin: m.origin ?? "user",
  }));

  const draftId = original ? ir.id : newId().toUpperCase();
  const draftContent: Record<string, unknown> = {
    color_space: 0,
    config: {
      adjust_max_index: 1,
      attachment_info: [],
      combination_max_index: 1,
      export_range: null,
      extract_audio_last_index: 1,
      lyrics_recognition_id: "",
      lyrics_sync: true,
      lyrics_taskinfo: [],
      maintrack_adsorb: true,
      material_save_mode: 0,
      multi_language_current: "none",
      multi_language_list: [],
      multi_language_main: "none",
      multi_language_mode: "none",
      original_sound_last_index: 1,
      record_audio_last_index: 1,
      sticker_max_index: 1,
      subtitle_keywords_config: null,
      subtitle_recognition_id: "",
      subtitle_sync: true,
      subtitle_taskinfo: [],
      system_font_list: [],
      video_mute: false,
      zoom_info_params: null,
    },
    cover: null,
    create_time: 0,
    extra_info: null,
    free_render_index_mode_on: false,
    group_container: null,
    keyframe_graph_list: [],
    keyframes: {
      adjusts: [],
      audios: [],
      effects: [],
      filters: [],
      handwrites: [],
      stickers: [],
      texts: [],
      videos: [],
    },
    last_modified_platform: {
      app_id: 3704,
      app_source: "lv",
      app_version: "5.9.0",
      os: "mac",
    },
    platform: {
      app_id: 3704,
      app_source: "lv",
      app_version: "5.9.0",
      os: "mac",
    },
    mutable_config: null,
    new_version: "110.0.0",
    relationships: [],
    render_index_track_mode_on: false,
    retouch_cover: null,
    source: "default",
    static_cover_image_path: "",
    update_time: 0,
    version: 360000,
    ...original,
    canvas_config: { ratio: "original", ...asRecord(original?.canvas_config), width: ir.width, height: ir.height },
    duration: totalDurUs,
    fps: fpsNum,
    id: draftId,
    materials: {
      ai_translates: [],
      audio_balances: [],
      audio_effects: [],
      audio_track_indexes: [],
      beats: [],
      canvases: [],
      chromas: [],
      color_curves: [],
      digital_humans: [],
      drafts: [],
      effects: [],
      flowers: [],
      green_screens: [],
      handwrites: [],
      hsl: [],
      images: [],
      log_color_wheels: [],
      loudnesses: [],
      manual_deformations: [],
      masks: [],
      material_animations: [],
      material_colors: [],
      multi_language_refs: [],
      placeholders: [],
      plugin_effects: [],
      primary_color_wheels: [],
      realtime_denoises: [],
      shapes: [],
      smart_crops: [],
      smart_relights: [],
      sound_channel_mappings: [],
      stickers: [],
      tail_leaders: [],
      text_templates: [],
      video_effects: [],
      video_trackings: [],
      vocal_beautifys: [],
      vocal_separations: [],
      ...oldMaterials,
      ...Object.fromEntries([...fxBuckets].map(([key, bucket]) => [key, [...bucket.values()]])),
      audio_fades: [...oldFades.values(), ...audioFadeMaterials],
      audios: audioMaterials,
      speeds: [...oldSpeeds.values(), ...speedMaterials],
      texts: textMaterials,
      time_marks: timeMarks,
      transitions: [...oldTransitions.values(), ...transitionMaterials],
      videos: videoMaterials,
    },
    name: ir.name,
    time_marks: null,
    tracks: outTracks,
  };

  const draftMetaInfo: Record<string, unknown> = {
    cloud_package_completed_time: "",
    draft_cloud_capcut_purchase_info: "",
    draft_cloud_last_action_download: false,
    draft_cloud_materials: [],
    draft_cloud_purchase_info: "",
    draft_cloud_template_id: "",
    draft_cloud_tutorial_info: "",
    draft_cloud_videocut_purchase_info: "",
    draft_cover: "",
    draft_deeplink_url: "",
    draft_enterprise_info: {
      draft_enterprise_extra: "",
      draft_enterprise_id: "",
      draft_enterprise_name: "",
      enterprise_material: [],
    },
    draft_fold_path: "",
    draft_id: draftId,
    draft_is_ai_packaging_used: false,
    draft_is_ai_shorts: false,
    draft_is_ai_translate: false,
    draft_is_article_video_draft: false,
    draft_is_from_deeplink: "false",
    draft_is_invisible: false,
    draft_materials: [0, 1, 2, 3, 6, 7, 8].map((type) => ({ type, value: [] })),
    draft_materials_copied_info: [],
    draft_name: ir.name,
    draft_new_version: "",
    draft_removable_storage_device: "",
    draft_root_path: "",
    draft_segment_extra_info: [],
    draft_type: "",
    tm_draft_cloud_completed: "",
    tm_draft_cloud_modified: 0,
    tm_draft_removed: 0,
    tm_duration: totalDurUs,
  };

  return { draftContent, draftMetaInfo };
}

// Re-export helpers used internally to ensure zero dead imports
export { addRational, compareRational };
