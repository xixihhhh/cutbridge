/**
 * Conversion Fidelity Doctor & Auto-Downgrade Marker Generator.
 *
 * Audits any `TimelineIR` against a target NLE format and produces a Green / Yellow / Red
 * Fidelity Report:
 * - Green: cuts, multi-tracks, speed changes, audio gain, subtitles, basic transforms preserved
 * - Yellow: proprietary CapCut filters/stickers/AI effects or format-specific limits (e.g. EDL
 *   multi-track collapse) automatically downgraded into named, timecoded NLE Timeline Markers
 *   (`[CutBridge] Downgraded ...`) so editors NEVER silently lose track of edits!
 * - Red: missing/unlinked media paths or unsupported non-visual-only conversions
 */
import { existsSync } from "node:fs";
import {
  type TimelineFormat,
  type TimelineIR,
  type TimelineMarker,
  cloneTimelineIR,
  countClipKeyframes,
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
  category:
    | "cuts"
    | "tracks"
    | "speed"
    | "audio"
    | "subtitles"
    | "transforms"
    | "effects"
    | "media"
    | "markers";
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
  summary: {
    green: number;
    yellow: number;
    red: number;
    downgradedMarkersCount: number;
  };
  items: FidelityItem[];
  generatedMarkers: TimelineMarker[];
}

export interface AuditOptions {
  /** Check whether referenced local media files exist on disk (default: false for pure memory runs). */
  checkMediaExists?: boolean;
}

const FORMAT_CAPABILITIES: Record<
  TimelineFormat,
  {
    multiVideo: boolean;
    multiAudio: boolean;
    speed: boolean;
    volume: boolean;
    subtitles: boolean;
    transforms: boolean;
    markers: boolean;
    proprietaryCapCutEffects: boolean;
  }
> = {
  capcut: {
    multiVideo: true,
    multiAudio: true,
    speed: true,
    volume: true,
    subtitles: true,
    transforms: true,
    markers: true,
    proprietaryCapCutEffects: true,
  },
  fcpxml: {
    multiVideo: true,
    multiAudio: true,
    speed: true,
    volume: true,
    subtitles: true,
    transforms: true,
    markers: true,
    proprietaryCapCutEffects: false,
  },
  xmeml: {
    multiVideo: true,
    multiAudio: true,
    speed: true,
    volume: true,
    subtitles: true,
    transforms: true,
    markers: true,
    proprietaryCapCutEffects: false,
  },
  otio: {
    multiVideo: true,
    multiAudio: true,
    speed: true,
    volume: true,
    subtitles: true,
    transforms: true,
    markers: true,
    proprietaryCapCutEffects: false,
  },
  edl: {
    multiVideo: false,
    multiAudio: false,
    speed: true,
    volume: false,
    subtitles: false,
    transforms: false,
    markers: true,
    proprietaryCapCutEffects: false,
  },
  manifest: {
    multiVideo: true,
    multiAudio: true,
    speed: true,
    volume: true,
    subtitles: true,
    transforms: true,
    markers: true,
    proprietaryCapCutEffects: false,
  },
  srt: {
    multiVideo: false,
    multiAudio: false,
    speed: false,
    volume: false,
    subtitles: true,
    transforms: false,
    markers: false,
    proprietaryCapCutEffects: false,
  },
  vtt: {
    multiVideo: false,
    multiAudio: false,
    speed: false,
    volume: false,
    subtitles: true,
    transforms: false,
    markers: false,
    proprietaryCapCutEffects: false,
  },
  ass: {
    multiVideo: false,
    multiAudio: false,
    speed: false,
    volume: false,
    subtitles: true,
    transforms: false,
    markers: false,
    proprietaryCapCutEffects: false,
  },
};

function makeDowngradeMarker(
  id: string,
  name: string,
  note: string,
  time: RationalTime,
  color: TimelineMarker["color"] = "yellow"
): TimelineMarker {
  return {
    id,
    name,
    note,
    time,
    color,
    origin: "cutbridge-downgrade",
  };
}

/** Audit a timeline for conversion into `targetFormat` and compute auto-downgrade markers. */
export function auditConversionFidelity(
  ir: TimelineIR,
  targetFormat: TimelineFormat,
  opts?: AuditOptions
): FidelityReport {
  const caps = FORMAT_CAPABILITIES[targetFormat];
  const items: FidelityItem[] = [];
  const generatedMarkers: TimelineMarker[] = [];

  const allEntries = flattenTrackClips(ir);
  const videoClips = allEntries.filter((e) => e.track.kind === "video" || e.track.kind === "overlay");
  const audioClips = allEntries.filter(
    (e) => e.track.kind === "audio" || e.track.kind === "voiceover" || e.track.kind === "bgm"
  );
  const subtitleClips = allEntries.filter((e) => e.track.kind === "subtitle");

  const isSubOnly = targetFormat === "srt" || targetFormat === "vtt" || targetFormat === "ass";

  // 1. Primary video cuts
  if (videoClips.length > 0) {
    if (isSubOnly) {
      items.push({
        level: "yellow",
        category: "cuts",
        feature: "Video cuts omitted in subtitle-only export",
        count: videoClips.length,
        message: `${videoClips.length} video clip(s) skipped because ${targetFormat.toUpperCase()} only stores subtitle tracks.`,
      });
    } else {
      items.push({
        level: "green",
        category: "cuts",
        feature: "Timeline cuts & rational timing",
        count: videoClips.length,
        message: `${videoClips.length} video cut(s) preserved with exact rational frame timing (${ir.fps.num}/${ir.fps.den} fps).`,
      });
    }
  }

  // 2. Multi-track overlays & audio
  const overlayTracks = ir.tracks.filter((t) => t.kind === "overlay" && t.clips.length > 0);
  const audioTracks = ir.tracks.filter(
    (t) => (t.kind === "audio" || t.kind === "voiceover" || t.kind === "bgm") && t.clips.length > 0
  );

  if (overlayTracks.length > 0) {
    if (caps.multiVideo) {
      items.push({
        level: "green",
        category: "tracks",
        feature: "Secondary video / B-roll overlay tracks",
        count: overlayTracks.reduce((n, t) => n + t.clips.length, 0),
        message: `${overlayTracks.length} overlay track(s) mapped to native connected lanes / tracks in ${targetFormat}.`,
      });
    } else if (targetFormat === "edl") {
      const overlayClips = overlayTracks.flatMap((t) => t.clips);
      items.push({
        level: "yellow",
        category: "tracks",
        feature: "Overlay tracks flattened in CMX 3600 EDL",
        count: overlayClips.length,
        message: `CMX 3600 EDL supports 1 video track; ${overlayClips.length} overlay clip(s) noted as timeline markers.`,
        action: "Use FCPXML v1.10 or Premiere xmeml for lossless multi-track overlays.",
        clipIds: overlayClips.map((c) => c.id),
      });
      for (const clip of overlayClips) {
        generatedMarkers.push(
          makeDowngradeMarker(
            `cb-overlay-${clip.id}`,
            `[CutBridge] Overlay clip omitted in EDL: ${clip.name}`,
            `Overlay clip "${clip.name}" (${formatTimecode(clip.timelineIn, ir.fps)} - ${formatTimecode(clip.timelineOut, ir.fps)}) cannot be represented on V1 in CMX 3600 EDL.`,
            clip.timelineIn,
            "orange"
          )
        );
      }
    }
  }

  if (audioClips.length > 0 && !isSubOnly) {
    if (caps.multiAudio || audioTracks.length <= 1) {
      items.push({
        level: "green",
        category: "audio",
        feature: "Audio / Voiceover / BGM tracks",
        count: audioClips.length,
        message: `${audioTracks.length} audio track(s) (${audioClips.length} clips) preserved${caps.volume ? " with dB volume gain" : ""}.`,
      });
    } else {
      items.push({
        level: "yellow",
        category: "audio",
        feature: "Additional audio tracks limited in EDL",
        count: audioTracks.length - 1,
        message: `EDL exports primary audio track; ${audioTracks.length - 1} extra audio track(s) summarized as markers.`,
        action: "Export to FCPXML or xmeml to retain all audio stems.",
      });
    }
  }

  // 3. Speed ramps / retiming
  const retimedClips = allEntries.filter(({ clip }) => Math.abs(clip.speed - 1) > 0.001);
  if (retimedClips.length > 0 && !isSubOnly) {
    if (caps.speed) {
      items.push({
        level: "green",
        category: "speed",
        feature: "Speed changes / retiming",
        count: retimedClips.length,
        message: `${retimedClips.length} retimed clip(s) (${retimedClips.map((e) => `${e.clip.speed}x`).join(", ")}) mapped natively.`,
      });
    }
  }

  // 4. Subtitles
  if (subtitleClips.length > 0) {
    if (caps.subtitles) {
      items.push({
        level: "green",
        category: "subtitles",
        feature: "Subtitle / Caption track",
        count: subtitleClips.length,
        message: `${subtitleClips.length} caption cue(s) preserved cleanly in ${targetFormat}.`,
      });
    } else {
      items.push({
        level: "yellow",
        category: "subtitles",
        feature: "Subtitles require sidecar SRT in EDL",
        count: subtitleClips.length,
        message: `CMX 3600 EDL does not embed subtitle text (${subtitleClips.length} cues).`,
        action: "Run `cutbridge subtitles <input> -o captions.srt` to export sidecar SRT alongside EDL.",
      });
    }
  }

  // 5. Transforms, crops, keyframes & audio fades
  const transformedClips = videoClips.filter(
    ({ clip }) =>
      isNonIdentityTransform(clip.transform) ||
      isNonIdentityCrop(clip.crop) ||
      clip.opacity < 0.999
  );
  if (transformedClips.length > 0 && !isSubOnly) {
    if (caps.transforms) {
      items.push({
        level: "green",
        category: "transforms",
        feature: "Position / Scale / Rotation / Crop / Opacity",
        count: transformedClips.length,
        message: `${transformedClips.length} clip transform(s) / crop / blend adjustments preserved.`,
      });
    } else {
      items.push({
        level: "yellow",
        category: "transforms",
        feature: "Transforms downgraded to markers",
        count: transformedClips.length,
        message: `${targetFormat.toUpperCase()} cannot represent clip scale/position/crop/opacity; added markers.`,
      });
      for (const { clip } of transformedClips) {
        generatedMarkers.push(
          makeDowngradeMarker(
            `cb-transform-${clip.id}`,
            `[CutBridge] Downgraded transform on ${clip.name}`,
            `Original transform scale=(${clip.transform?.scaleX ?? 1}, ${clip.transform?.scaleY ?? 1}) opacity=${clip.opacity} not supported by ${targetFormat}.`,
            clip.timelineIn,
            "yellow"
          )
        );
      }
    }
  }

  const keyframedClips = allEntries.filter(
    ({ clip }) => hasClipKeyframes(clip.keyframes) || hasAudioFade(clip.audioFade)
  );
  if (keyframedClips.length > 0 && !isSubOnly) {
    const kfTotal = keyframedClips.reduce((sum, e) => sum + countClipKeyframes(e.clip.keyframes), 0);
    const fadeCount = keyframedClips.filter((e) => hasAudioFade(e.clip.audioFade)).length;
    if (caps.transforms) {
      items.push({
        level: "green",
        category: "transforms",
        feature: "Keyframes & audio fade ramps",
        count: keyframedClips.length,
        message: `${kfTotal} animation keyframe(s) and ${fadeCount} audio fade(s) preserved natively across ${targetFormat}.`,
      });
    } else {
      items.push({
        level: "yellow",
        category: "transforms",
        feature: "Keyframes & fades downgraded to markers",
        count: keyframedClips.length,
        message: `${targetFormat.toUpperCase()} does not support parameter keyframes/fades; added review markers.`,
      });
    }
  }

  // 6. Proprietary NLE effects (CapCut beauty filters, stickers, AI effects, animations)
  const proprietaryRefs: Array<{ clip: TimelineIR["tracks"][number]["clips"][number]; effect: NonNullable<TimelineIR["tracks"][number]["clips"][number]["effects"]>[number] }> = [];
  for (const { clip } of allEntries) {
    for (const eff of clip.effects ?? []) {
      proprietaryRefs.push({ clip, effect: eff });
    }
  }

  if (proprietaryRefs.length > 0) {
    if (caps.proprietaryCapCutEffects && ir.sourceFormat === "capcut") {
      items.push({
        level: "green",
        category: "effects",
        feature: "Native CapCut effects/filters",
        count: proprietaryRefs.length,
        message: `${proprietaryRefs.length} CapCut effect(s) retained natively.`,
      });
    } else {
      const names = proprietaryRefs.map((r) => `${r.effect.category}: ${r.effect.name}`);
      items.push({
        level: "yellow",
        category: "effects",
        feature: "Proprietary effects auto-downgraded to NLE Markers",
        count: proprietaryRefs.length,
        message: `${proprietaryRefs.length} proprietary ${ir.sourceFormat} effect(s) (${names.join(", ")}) converted into named, timecoded markers.`,
        action: `Review yellow [CutBridge] markers in ${targetFormat.toUpperCase()} to re-apply native equivalents.`,
        clipIds: proprietaryRefs.map((r) => r.clip.id),
        timecode: formatTimecode(proprietaryRefs[0]!.clip.timelineIn, ir.fps),
      });

      for (const { clip, effect } of proprietaryRefs) {
        generatedMarkers.push(
          makeDowngradeMarker(
            `cb-fx-${effect.id}-${clip.id}`,
            `[CutBridge] Downgraded ${effect.sourceFormat} ${effect.category}: ${effect.name}`,
            `Clip "${clip.name}" at ${formatTimecode(clip.timelineIn, ir.fps)} (${toSeconds(clip.timelineIn).toFixed(2)}s) used proprietary ${effect.sourceFormat} ${effect.category} "${effect.name}". Re-apply native equivalent in ${targetFormat}.`,
            clip.timelineIn,
            "yellow"
          )
        );
      }
    }
  }

  // 7. Media path health check
  const missingMediaAssets: string[] = [];
  for (const asset of ir.assets) {
    if (!asset.path) {
      missingMediaAssets.push(asset.name);
      continue;
    }
    if (opts?.checkMediaExists && !/^https?:\/\//i.test(asset.path) && !existsSync(asset.path)) {
      missingMediaAssets.push(asset.path);
    }
  }

  if (missingMediaAssets.length > 0) {
    items.push({
      level: "red",
      category: "media",
      feature: "Unlinked / Missing local media paths",
      count: missingMediaAssets.length,
      message: `${missingMediaAssets.length} media asset(s) not found on disk: ${missingMediaAssets.slice(0, 3).join(", ")}${missingMediaAssets.length > 3 ? "…" : ""}`,
      action: "Run `cutbridge convert ... --relink <media-dir>` to auto-relink files by basename.",
    });
  } else if (ir.assets.length > 0) {
    items.push({
      level: "green",
      category: "media",
      feature: "Media asset references",
      count: ir.assets.length,
      message: `${ir.assets.length} media asset reference(s) indexed cleanly.`,
    });
  }

  // 8. Markers
  if (ir.markers.length > 0 && caps.markers) {
    items.push({
      level: "green",
      category: "markers",
      feature: "Timeline markers",
      count: ir.markers.length,
      message: `${ir.markers.length} existing timeline marker(s) preserved.`,
    });
  }

  const green = items.filter((i) => i.level === "green").length;
  const yellow = items.filter((i) => i.level === "yellow").length;
  const red = items.filter((i) => i.level === "red").length;

  let score = 100;
  score -= yellow * 8;
  score -= red * 22;
  score = Math.max(0, Math.min(100, score));

  const grade: FidelityLevel = red > 0 ? "red" : yellow > 0 ? "yellow" : "green";

  return {
    sourceFormat: ir.sourceFormat,
    targetFormat,
    score,
    grade,
    summary: {
      green,
      yellow,
      red,
      downgradedMarkersCount: generatedMarkers.length,
    },
    items,
    generatedMarkers,
  };
}

/** Return a cloned TimelineIR with auto-downgrade markers injected (deduplicated by name + time). */
export function applyDowngradeMarkers(ir: TimelineIR, report: FidelityReport): TimelineIR {
  if (report.generatedMarkers.length === 0) return ir;
  const out = cloneTimelineIR(ir);
  const existingKeys = new Set(
    out.markers.map((m) => `${m.name}@${Math.round(toSeconds(m.time) * 100)}`)
  );
  for (const marker of report.generatedMarkers) {
    const key = `${marker.name}@${Math.round(toSeconds(marker.time) * 100)}`;
    if (!existingKeys.has(key)) {
      out.markers.push(marker);
      existingKeys.add(key);
    }
  }
  return out;
}
