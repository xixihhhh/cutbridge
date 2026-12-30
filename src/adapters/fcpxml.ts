/**
 * DaVinci Resolve & Final Cut Pro FCPXML v1.10 bidirectional adapter.
 *
 * - Parses `<fcpxml version="1.8|1.9|1.10|1.11">` with exact rational frame math:
 *   `<resources>` (`<format>`, `<asset>`, `<media-rep>`, `<effect>`),
 *   `<sequence>` (`<spine>` primary clips + `<gap>`, connected secondary clips on
 *   `lane="1"`, `lane="2"`, `lane="-1"`, `lane="-2"`), `<timeMap>` speed ramps,
 *   `<adjust-transform>`, `<adjust-blend>`, `<adjust-volume>`, `<title>` captions,
 *   and `<marker>` / `<chapter-marker>`.
 * - Generates DaVinci Resolve & Final Cut Pro compliant `<fcpxml version="1.10">`.
 */
import { dialogueIdentity } from "./dialogues.js";
import { basename } from "node:path";
import { vectorKeyframes } from "../core/keyframes.js";
import {
  type AudioFade,
  type ClipCrop,
  type ImportWarning,
  type ClipKeyframe,
  type ClipKeyframes,
  type ClipTransform,
  type MarkerColor,
  type MediaAsset,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
  clipSourceDuration,
  clipTimelineDuration,
  computeTimelineDuration,
  hasAudioFade,
  hasClipKeyframes,
  isNonIdentityCrop,
  isNonIdentityTransform,
  preserveSequenceEnd,
  synthesizeReelName,
} from "../core/ir.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  formatTimecode,
  formatFcpxmlFrameDuration,
  formatFcpxmlTime,
  frameRateFromFcpxmlDuration,
  fromFrames,
  maxRational,
  minRational,
  parseFcpxmlTime,
  scaleRational,
  snapToFrame,
  subRational,
  toSeconds,
  zeroTime,
} from "../core/rational.js";
import {
  type XmlElement,
  el,
  findChild,
  findChildren,
  parseXml,
  serializeXml,
} from "../core/xml.js";

function fileUrlToPath(src: string): string {
  if (!src) return "";
  if (!src.startsWith("file://")) return src;
  try {
    const u = new URL(src);
    let p = decodeURIComponent(u.pathname);
    // Windows drive path `/C:/...` -> `C:/...`
    if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
    return p;
  } catch {
    return src.replace(/^file:\/\/localhost/, "").replace(/^file:\/\//, "");
  }
}

function pathToFileUrl(filePath: string, bundle?: boolean): string {
  if (!filePath) return "file:///untitled.mp4";
  if (filePath.startsWith("file://") || /^https?:\/\//i.test(filePath)) return filePath;
  const normalized = filePath.replace(/\\/g, "/");
  if (bundle && !normalized.startsWith("/") && !/^[A-Za-z]:/.test(normalized)) {
    if (normalized.split("/").includes("..")) throw new Error("Relative media must stay inside the Final Cut bundle.");
    return normalized.split("/").filter((part) => part && part !== ".").map(encodeURIComponent).join("/");
  }
  const prefixed = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const encoded = prefixed
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")
    .replace(/%3A/gi, ":");
  return `file://${encoded}`;
}

function parseSpeedFromTimeMap(clipNode: XmlElement): number {
  const timeMap = findChild(clipNode, "timeMap");
  if (!timeMap) return 1;
  const pts = findChildren(timeMap, "timept");
  if (pts.length < 2) return 1;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const t0 = toSeconds(parseFcpxmlTime(first.attrs.time));
  const t1 = toSeconds(parseFcpxmlTime(last.attrs.time));
  const v0 = toSeconds(parseFcpxmlTime(first.attrs.value));
  const v1 = toSeconds(parseFcpxmlTime(last.attrs.value));
  const dt = t1 - t0;
  const dv = v1 - v0;
  if (dt > 0 && dv > 0) {
    return Math.round((dv / dt) * 10000) / 10000;
  }
  return 1;
}

function parseTransform(clipNode: XmlElement): ClipTransform | undefined {
  const adj = findChild(clipNode, "adjust-transform");
  if (!adj) return undefined;
  const posParts = (adj.attrs.position ?? "0 0").trim().split(/\s+/).map(Number);
  const scaleParts = (adj.attrs.scale ?? "1 1").trim().split(/\s+/).map(Number);
  const rotation = Number(adj.attrs.rotation ?? "0");
  return {
    x: Number.isFinite(posParts[0]) ? posParts[0]! : 0,
    y: Number.isFinite(posParts[1]) ? posParts[1]! : 0,
    scaleX: Number.isFinite(scaleParts[0]) ? scaleParts[0]! : 1,
    scaleY: Number.isFinite(scaleParts[1]) ? scaleParts[1]! : 1,
    rotation: Number.isFinite(rotation) ? rotation : 0,
  };
}

function parseVolumeDb(clipNode: XmlElement): number {
  const vol = findChild(clipNode, "adjust-volume");
  if (!vol || !vol.attrs.amount) return 0;
  const parsed = Number(vol.attrs.amount.replace(/dB$/i, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseOpacity(clipNode: XmlElement): number {
  const blend = findChild(clipNode, "adjust-blend");
  if (!blend || !blend.attrs.amount) return 1;
  const parsed = Number(blend.attrs.amount.trim());
  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 1;
}

function parseCrop(clipNode: XmlElement): ClipCrop | undefined {
  const cropEl = findChild(clipNode, "adjust-crop");
  if (!cropEl) return undefined;
  const trim = findChild(cropEl, "trim-rect");
  if (!trim) return undefined;
  const pct = (raw?: string) => {
    const n = Number(raw ?? "0");
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(Math.min(100, n) * 100) / 10000;
  };
  const crop: ClipCrop = {
    left: pct(trim.attrs.left),
    right: pct(trim.attrs.right),
    top: pct(trim.attrs.top),
    bottom: pct(trim.attrs.bottom),
  };
  return isNonIdentityCrop(crop) ? crop : undefined;
}

function parseAudioFade(clipNode: XmlElement): AudioFade | undefined {
  const vol = findChild(clipNode, "adjust-volume");
  if (!vol) return undefined;
  const fi = findChild(vol, "fadeIn");
  const fo = findChild(vol, "fadeOut");
  const fadeIn = fi?.attrs.duration ? parseFcpxmlTime(fi.attrs.duration) : undefined;
  const fadeOut = fo?.attrs.duration ? parseFcpxmlTime(fo.attrs.duration) : undefined;
  const fade: AudioFade = {
    ...(fadeIn && toSeconds(fadeIn) > 0 ? { fadeIn } : {}),
    ...(fadeOut && toSeconds(fadeOut) > 0 ? { fadeOut } : {}),
  };
  return hasAudioFade(fade) ? fade : undefined;
}

function parseFcpxmlKeyframes(clipNode: XmlElement, clipStart: RationalTime): ClipKeyframes | undefined {
  const kf: ClipKeyframes = {};
  const zero = zeroTime(30);

  const relOffset = (timeAttr?: string): RationalTime => {
    const abs = parseFcpxmlTime(timeAttr ?? "0s");
    const rel = subRational(abs, clipStart);
    return compareRational(rel, zero) < 0 ? zero : rel;
  };

  const interpOf = (curve?: string): ClipKeyframe["interpolation"] => {
    const c = (curve ?? "").toLowerCase();
    if (c === "smooth") return "ease";
    return "linear";
  };

  const adjTransform = findChild(clipNode, "adjust-transform");
  if (adjTransform) {
    for (const param of findChildren(adjTransform, "param")) {
      const pName = (param.attrs.name ?? "").toLowerCase();
      const anim = findChild(param, "keyframeAnimation");
      if (!anim) continue;
      for (const kEl of findChildren(anim, "keyframe")) {
        const offset = relOffset(kEl.attrs.time);
        const interp = interpOf(kEl.attrs.curve);
        const raw = (kEl.attrs.value ?? "").trim();
        if (pName === "position") {
          const [xStr, yStr] = raw.split(/\s+/);
          const x = Number(xStr);
          const y = Number(yStr);
          if (Number.isFinite(x)) (kf.positionX ??= []).push({ offset, value: x, interpolation: interp });
          if (Number.isFinite(y)) (kf.positionY ??= []).push({ offset, value: y, interpolation: interp });
        } else if (pName === "scale") {
          const [sxStr, syStr] = raw.split(/\s+/);
          const sx = Number(sxStr);
          const sy = Number(syStr ?? sxStr);
          if (Number.isFinite(sx)) (kf.scaleX ??= []).push({ offset, value: sx, interpolation: interp });
          if (Number.isFinite(sy)) (kf.scaleY ??= []).push({ offset, value: sy, interpolation: interp });
        } else if (pName === "rotation") {
          const r = Number(raw);
          if (Number.isFinite(r)) (kf.rotation ??= []).push({ offset, value: r, interpolation: interp });
        }
      }
    }
  }

  const adjBlend = findChild(clipNode, "adjust-blend");
  if (adjBlend) {
    for (const param of findChildren(adjBlend, "param")) {
      if ((param.attrs.name ?? "").toLowerCase() !== "opacity") continue;
      const anim = findChild(param, "keyframeAnimation");
      if (!anim) continue;
      for (const kEl of findChildren(anim, "keyframe")) {
        const v = Number((kEl.attrs.value ?? "").trim());
        if (Number.isFinite(v)) {
          (kf.opacity ??= []).push({
            offset: relOffset(kEl.attrs.time),
            value: Math.max(0, Math.min(1, v)),
            interpolation: interpOf(kEl.attrs.curve),
          });
        }
      }
    }
  }

  const adjVol = findChild(clipNode, "adjust-volume");
  if (adjVol) {
    for (const param of findChildren(adjVol, "param")) {
      if ((param.attrs.name ?? "").toLowerCase() !== "volume") continue;
      const anim = findChild(param, "keyframeAnimation");
      if (!anim) continue;
      for (const kEl of findChildren(anim, "keyframe")) {
        const v = Number((kEl.attrs.value ?? "").replace(/dB$/i, "").trim());
        if (Number.isFinite(v)) {
          (kf.volumeDb ??= []).push({
            offset: relOffset(kEl.attrs.time),
            value: v,
            interpolation: interpOf(kEl.attrs.curve),
          });
        }
      }
    }
  }

  return hasClipKeyframes(kf) ? kf : undefined;
}

function parseAssetReelName(assetEl: XmlElement): string | undefined {
  const meta = findChild(assetEl, "metadata");
  if (!meta) return undefined;
  for (const md of findChildren(meta, "md")) {
    const k = (md.attrs.key ?? "").toLowerCase();
    if (k === "com.apple.proapps.studio.reel" || k === "reel" || k.endsWith(".reel")) {
      const val = (md.attrs.value ?? "").trim();
      if (val) return val;
    }
  }
  return undefined;
}

function parseMarkerColorFromNote(value?: string, note?: string): MarkerColor {
  const raw = `${value ?? ""} ${note ?? ""}`.toLowerCase();
  if (raw.includes("[cutbridge]") || raw.includes("downgraded") || raw.includes("yellow")) return "yellow";
  if (raw.includes("missing") || raw.includes("error") || raw.includes("red")) return "red";
  if (raw.includes("green") || raw.includes("approved")) return "green";
  if (raw.includes("purple")) return "purple";
  if (raw.includes("cyan")) return "cyan";
  if (raw.includes("orange")) return "orange";
  if (raw.includes("pink")) return "pink";
  return "blue";
}

function extractTitleText(titleNode: XmlElement): string {
  const textEl = findChild(titleNode, "text");
  if (textEl) {
    const styles = findChildren(textEl, "text-style");
    if (styles.length > 0) {
      return styles.map((s) => s.text).join("").trim();
    }
    if (textEl.text.trim()) return textEl.text.trim();
  }
  return titleNode.attrs.name?.trim() ?? "";
}

/** Parse FCPXML (v1.8–v1.11) into canonical `TimelineIR`. */
export function parseFcpxml(xmlSource: string, opts?: { name?: string }): TimelineIR {
  const root = parseXml(xmlSource);
  if (root.tag !== "fcpxml") {
    throw new Error(`Expected <fcpxml> root element, got <${root.tag}>`);
  }

  const resources = findChild(root, "resources");
  const formats = new Map<string, { fps: FrameRate; width: number; height: number; colorSpace?: string }>();
  const assets: MediaAsset[] = [];
  const assetById = new Map<string, MediaAsset>();

  for (const fmt of findChildren(resources, "format")) {
    const id = fmt.attrs.id ?? "r1";
    const fps = fmt.attrs.frameDuration
      ? frameRateFromFcpxmlDuration(fmt.attrs.frameDuration)
      : { num: 30, den: 1, dropFrame: false };
    const width = Number(fmt.attrs.width) || 1920;
    const height = Number(fmt.attrs.height) || 1080;
    formats.set(id, { fps, width, height, colorSpace: fmt.attrs.colorSpace });
  }

  for (const assetEl of findChildren(resources, "asset")) {
    const id = assetEl.attrs.id ?? `r${assets.length + 2}`;
    const mediaRep = findChild(assetEl, "media-rep");
    const rawSrc = mediaRep?.attrs.src ?? assetEl.attrs.src ?? "";
    const filePath = fileUrlToPath(rawSrc);
    const hasVideo = assetEl.attrs.hasVideo === "1" || assetEl.attrs.hasVideo === "true";
    const hasAudio = assetEl.attrs.hasAudio === "1" || assetEl.attrs.hasAudio === "true";
    const mediaType: MediaAsset["mediaType"] = /\.(png|jpe?g|webp|tiff?|heic|avif|bmp)(?:[?#]|$)/i.test(filePath)
      ? "image" : !hasVideo && (hasAudio || /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(filePath)) ? "audio" : "video";

    const duration = assetEl.attrs.duration
      ? parseFcpxmlTime(assetEl.attrs.duration)
      : { value: 10, rate: 1 };

    const fmtInfo = assetEl.attrs.format ? formats.get(assetEl.attrs.format) : undefined;
    const assetName = assetEl.attrs.name || (filePath ? basename(filePath) : id);
    const reelName = parseAssetReelName(assetEl) ?? synthesizeReelName(filePath || assetName, assets.length + 1);
    const asset: MediaAsset = {
      id,
      name: assetName,
      path: filePath,
      reelName,
      mediaType,
      duration,
      width: fmtInfo?.width,
      height: fmtInfo?.height,
      fps: fmtInfo?.fps,
      colorSpace: assetEl.attrs.colorSpaceOverride || fmtInfo?.colorSpace,
      sampleRate: Number(assetEl.attrs.audioRate) > 0 ? Number(assetEl.attrs.audioRate) : undefined,
      hasVideo: hasVideo || mediaType === "video" || mediaType === "image",
      hasAudio: hasAudio || mediaType === "audio",
    };
    assets.push(asset);
    assetById.set(id, asset);
  }

  // Locate <sequence> inside <library>/<event>/<project> or directly under root
  const library = findChild(root, "library");
  const event = findChild(library, "event") ?? findChild(root, "event");
  const project = findChild(event, "project") ?? findChild(root, "project");
  const sequence = findChild(project, "sequence") ?? findChild(root, "sequence");
  if (!sequence) {
    throw new Error("FCPXML document does not contain a <sequence> element");
  }

  const seqFormat =
    (sequence.attrs.format ? formats.get(sequence.attrs.format) : undefined) ??
    formats.values().next().value ?? {
      fps: { num: 30, den: 1, dropFrame: false },
      width: 1920,
      height: 1080,
    };

  const tcStart = parseFcpxmlTime(sequence.attrs.tcStart ?? "0s");
  if (sequence.attrs.tcFormat) seqFormat.fps = { ...seqFormat.fps, dropFrame: sequence.attrs.tcFormat === "DF" };
  const spine = findChild(sequence, "spine");
  if (!spine) {
    throw new Error("FCPXML <sequence> does not contain a <spine> element");
  }

  const importWarnings: ImportWarning[] = [];
  if ((sequence.attrs.audioLayout && sequence.attrs.audioLayout !== "stereo") ||
      (sequence.attrs.audioRate && !["48k", "48000"].includes(sequence.attrs.audioRate))) {
    importWarnings.push({ category: "audio", feature: "Sequence audio layout",
      message: `FCPXML ${sequence.attrs.audioLayout ?? ""} ${sequence.attrs.audioRate ?? ""} is projected to 48 kHz stereo.` });
  }
  for (const asset of findChildren(resources, "asset")) {
    if (Number(asset.attrs.audioChannels) > 2) importWarnings.push({
      category: "audio", feature: "Multichannel source", message: `${asset.attrs.id}: ${asset.attrs.audioChannels} channels have no routing in the flat timeline.`,
    });
  }
  if (toSeconds(tcStart)) importWarnings.push({ category: "cuts", feature: "Sequence timecode",
    message: `FCPXML sequence start ${sequence.attrs.tcStart} is normalized to zero.` });
  function inspectNative(node: XmlElement, owner: string) {
    const label = node.attrs.name || node.attrs.ref || owner;
    if (["ref-clip", "mc-clip", "sync-clip", "audition"].includes(node.tag)) {
      importWarnings.push({ category: "cuts", feature: "Unsupported compound clip", severity: "red",
        message: `${node.tag} ${label} (${node.attrs.duration ?? "unknown duration"}) cannot be expanded. Render or flatten it first.` });
    }
    if (node.tag === "timeMap") {
      const points = findChildren(node, "timept");
      if (points.length !== 2 || points.some((pt) => pt.attrs.interp && pt.attrs.interp !== "linear") ||
          toSeconds(parseFcpxmlTime(points[1]?.attrs.value)) <= toSeconds(parseFcpxmlTime(points[0]?.attrs.value))) {
        importWarnings.push({ category: "speed", feature: "Nonlinear or non-forward timeMap",
          message: `${owner}: ${points.length} time points reduced to one forward rate.` });
      }
    }
    if (["filter-video", "filter-audio", "filter-video-mask"].includes(node.tag)) {
      importWarnings.push({ category: "effects", feature: "FCPXML filter omitted", message: `${owner}: ${node.tag} ${label}.` });
    }
    if (node.tag === "keyframe" && ((node.attrs.curve && !["linear", "smooth"].includes(node.attrs.curve)) ||
        node.attrs.interp || node.attrs.inTime || node.attrs.outTime)) {
      importWarnings.push({ category: "keyframes", feature: "FCPXML interpolation simplified",
        message: `${owner} at ${node.attrs.time}: curve controls are not represented.` });
    }
    if (node.tag === "param" && findChild(node, "keyframeAnimation") &&
        !["position", "scale", "rotation", "volume", "opacity"].includes((node.attrs.name ?? "").toLowerCase())) {
      importWarnings.push({ category: "keyframes", feature: "FCPXML animation omitted", message: `${owner}: ${label}.` });
    }
    for (const child of node.children) inspectNative(child, label);
  }
  const laneBuckets = new Map<string, { kind: TrackKind; laneNum: number; name: string; clips: TimelineClip[] }>();
  const markers: TimelineMarker[] = [];
  let clipCounter = 0;

  function ensureBucket(laneKey: string, kind: TrackKind, laneNum: number, name: string): TimelineClip[] {
    let bucket = laneBuckets.get(laneKey);
    if (!bucket) {
      bucket = { kind, laneNum, name, clips: [] };
      laneBuckets.set(laneKey, bucket);
    }
    return bucket.clips;
  }

  function collectMarkers(
    node: XmlElement,
    parentTimelineIn: RationalTime,
    parentStart: RationalTime
  ): void {
    for (const child of node.children) {
      if (child.tag === "marker" || child.tag === "chapter-marker") {
        const mStart = parseFcpxmlTime(child.attrs.start ?? "0s");
        const mDur = child.attrs.duration ? parseFcpxmlTime(child.attrs.duration) : undefined;
        // FCPXML marker start is in parent clip's local time space relative to parentStart
        const rawTime = addRational(parentTimelineIn, subRational(mStart, parentStart));
        const time = compareRational(rawTime, zeroTime(seqFormat.fps.num)) < 0 ? zeroTime(seqFormat.fps.num) : rawTime;
        const mName = child.attrs.value ?? `Marker ${markers.length + 1}`;
        const mNote = child.attrs.note ?? "";
        markers.push({
          id: `m-${markers.length + 1}`,
          name: mName,
          note: mNote,
          time,
          ...(mDur ? { duration: mDur } : {}),
          color: parseMarkerColorFromNote(mName, mNote),
          origin: mName.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
        });
      }
    }
  }

  function processConnectedChildren(
    parentNode: XmlElement,
    parentTimelineIn: RationalTime,
    parentStart: RationalTime
  ): void {
    collectMarkers(parentNode, parentTimelineIn, parentStart);

    for (const child of parentNode.children) {
      if (
        child.tag !== "asset-clip" &&
        child.tag !== "clip" &&
        child.tag !== "video" &&
        child.tag !== "audio" &&
        child.tag !== "title"
      ) {
        continue;
      }

      const laneNum = Number(child.attrs.lane ?? "0");
      const childOffset = parseFcpxmlTime(child.attrs.offset ?? "0s");
      const childStart = parseFcpxmlTime(child.attrs.start ?? "0s");
      const childDur = parseFcpxmlTime(child.attrs.duration ?? "0s");
      if (compareRational(childDur, zeroTime(seqFormat.fps.num)) <= 0) continue;

      // Standard FCPXML connected clip positioning: timelineIn = parentTimelineIn + (childOffset - parentStart)
      const relOffset = subRational(childOffset, parentStart);
      const timelineIn = addRational(parentTimelineIn, relOffset);
      const timelineOut = addRational(timelineIn, childDur);

      clipCounter++;

      if (child.tag === "title") {
        const text = extractTitleText(child);
        if (!text) continue;
        const fields = new Map(findChildren(findChild(child, "metadata"), "md").map((m) => [m.attrs.key, m.attrs.value]));
        const dialogueId = fields.get("io.github.xixihhhh.dialogueId");
        const revision = Number(fields.get("io.github.xixihhhh.semanticRevision") ?? 1);
        const laneKey = `subtitle:${laneNum}`;
        const bucket = ensureBucket(
          laneKey,
          "subtitle",
          laneNum,
          laneNum >= 3 ? `T${laneNum - 2} Subtitles` : "T1 Subtitles"
        );
        bucket.push({
          id: `sub-${clipCounter}`,
          name: text.split("\n")[0]!.slice(0, 40),
          sourceIn: zeroTime(seqFormat.fps.num),
          sourceOut: childDur,
          timelineIn,
          timelineOut,
          speed: 1,
          volumeDb: 0,
          opacity: parseOpacity(child),
          enabled: child.attrs.enabled !== "0",
          text,
          ...(dialogueId ? { metadata: { dialogue: {
            dialogueId, speaker: fields.get("io.github.xixihhhh.speaker") || "narrator",
            semanticRevision: Number.isSafeInteger(revision) && revision > 0 ? revision : 1,
          } } } : {}),
        });
        continue;
      }

      const refId = child.attrs.ref;
      const asset = refId ? assetById.get(refId) : undefined;
      const speed = parseSpeedFromTimeMap(child);
      const sourceDur = speed !== 1 ? scaleRational(childDur, speed) : childDur;
      const role = (child.attrs.audioRole ?? child.attrs.role ?? "").toLowerCase();
      const isAudio =
        child.tag === "audio" ||
        laneNum < 0 ||
        asset?.mediaType === "audio" ||
        role.includes("dialogue") ||
        role.includes("music") ||
        role.includes("effects");

      let kind: TrackKind;
      let laneName: string;
      if (isAudio) {
        if (role.includes("music") || /bgm|music/i.test(child.attrs.name ?? asset?.name ?? "")) {
          kind = "bgm";
          laneName = `A${Math.abs(laneNum) || 1} BGM`;
        } else if (role.includes("dialogue") || /voice|vo|narration/i.test(child.attrs.name ?? asset?.name ?? "")) {
          kind = "voiceover";
          laneName = `A${Math.abs(laneNum) || 1} Voiceover`;
        } else {
          kind = "audio";
          laneName = `A${Math.abs(laneNum) || 1} Audio`;
        }
      } else {
        kind = "overlay";
        laneName = `V${laneNum + 1} Overlay`;
      }

      const laneKey = `${isAudio ? "audio" : "overlay"}:${laneNum}`;
      const bucket = ensureBucket(laneKey, kind, laneNum, laneName);
      const crop = parseCrop(child);
      const keyframes = parseFcpxmlKeyframes(child, childStart);
      const audioFade = parseAudioFade(child);
      bucket.push({
        id: `c-${clipCounter}`,
        name: child.attrs.name || asset?.name || `Clip ${clipCounter}`,
        assetId: asset?.id,
        sourcePath: asset?.path,
        reelName: asset?.reelName ?? synthesizeReelName(asset?.path || child.attrs.name || `c-${clipCounter}`),
        sourceIn: childStart,
        sourceOut: addRational(childStart, sourceDur),
        timelineIn,
        timelineOut,
        speed,
        volumeDb: parseVolumeDb(child),
        opacity: parseOpacity(child),
        enabled: child.attrs.enabled !== "0",
        transform: parseTransform(child),
        ...(crop ? { crop } : {}),
        ...(keyframes ? { keyframes } : {}),
        ...(audioFade ? { audioFade } : {}),
      });

      processConnectedChildren(child, timelineIn, childStart);
    }
  }

  // Primary spine clips
  const v1Clips = ensureBucket("video:0", "video", 0, "V1 Main");
  let spineCursor = zeroTime(seqFormat.fps.num);
  let pendingTransitionIn: TimelineClip["transitionIn"];
  const media = new Map(findChildren(resources, "media").map(m => [m.attrs.id, findChild(m, "sequence")]));

  // Flatten a bounded, linear primary storyline only. Never guess media for
  // unresolved references, recursive nests, retimes or connected storylines.
  function expandCompound(node: XmlElement, at: RationalTime, duration: RationalTime) {
    if (!node.attrs.ref) return false;
    const nested = media.get(node.attrs.ref);
    const inner = findChild(nested, "spine");
    if (!nested || !inner?.children.length || duration.value <= 0 || node.children.length ||
        inner.children.some(child => !["asset-clip", "gap"].includes(child.tag) ||
          child.children.length || !child.attrs.duration || Number(child.attrs.lane ?? 0) !== 0 ||
          (child.tag === "asset-clip" && !assetById.get(child.attrs.ref ?? "")?.hasVideo))) return false;
    let cursor = parseFcpxmlTime(nested.attrs.tcStart);
    const start = node.attrs.start ? parseFcpxmlTime(node.attrs.start) : cursor;
    const end = addRational(start, duration);
    const edits: XmlElement[] = [];
    for (const child of inner.children) {
      const offset = child.attrs.offset ? parseFcpxmlTime(child.attrs.offset) : cursor;
      const length = parseFcpxmlTime(child.attrs.duration);
      if (length.value <= 0 || compareRational(offset, cursor) < 0) return false;
      cursor = addRational(offset, length);
      const left = maxRational(offset, start);
      const right = minRational(cursor, end);
      if (compareRational(left, right) >= 0) continue;
      edits.push({ ...child, attrs: {
        ...child.attrs,
        offset: formatFcpxmlTime(addRational(tcStart, addRational(at, subRational(left, start)))),
        start: formatFcpxmlTime(addRational(parseFcpxmlTime(child.attrs.start), subRational(left, offset))),
        duration: formatFcpxmlTime(subRational(right, left)),
        enabled: node.attrs.enabled === "0" ? "0" : child.attrs.enabled ?? "1",
      } });
    }
    if (!edits.length) return false;
    importWarnings.push({ category: "tracks", feature: "Compound clip flattened",
      message: `${node.attrs.name || node.attrs.ref}: edits were cropped to the parent window. The compound grouping is lost.` });
    for (const edit of edits) readPrimary(edit);
    return true;
  }

  function readPrimary(node: XmlElement) {
    if (node.tag === "transition") {
      inspectNative(node, "spine");
      const dur = parseFcpxmlTime(node.attrs.duration ?? "1/2s");
      const transObj: NonNullable<TimelineClip["transitionOut"]> = { type: node.attrs.name || "Cross Dissolve", duration: dur };
      const previous = v1Clips.at(-1);
      if (node.attrs.offset) {
        const offset = subRational(parseFcpxmlTime(node.attrs.offset), tcStart);
        const before = subRational(spineCursor, offset);
        if (before.value >= 0 && compareRational(before, dur) <= 0) {
          transObj.inOffset = before;
          transObj.outOffset = subRational(dur, before);
        }
      }
      if (previous && compareRational(previous.timelineOut, spineCursor) === 0) previous.transitionOut = transObj;
      pendingTransitionIn = transObj;
      return;
    }

    const dur = parseFcpxmlTime(node.attrs.duration ?? "0s");
    const nodeStart = parseFcpxmlTime(node.attrs.start ?? "0s");
    const explicitOffset = node.attrs.offset
      ? subRational(parseFcpxmlTime(node.attrs.offset), tcStart)
      : spineCursor;
    const timelineIn =
      compareRational(explicitOffset, zeroTime(seqFormat.fps.num)) < 0
        ? spineCursor
        : explicitOffset;
    const timelineOut = addRational(timelineIn, dur);

    if (node.tag === "ref-clip" && expandCompound(node, timelineIn, dur)) {
      spineCursor = timelineOut;
      return;
    }
    inspectNative(node, "spine");
    if (node.tag === "gap") {
      processConnectedChildren(node, timelineIn, nodeStart);
      pendingTransitionIn = undefined;
      spineCursor = timelineOut;
      return;
    }

    if (node.tag === "asset-clip" || node.tag === "clip" || node.tag === "video") {
      clipCounter++;
      const refId = node.attrs.ref;
      const asset = refId ? assetById.get(refId) : undefined;
      const speed = parseSpeedFromTimeMap(node);
      const sourceDur = speed !== 1 ? scaleRational(dur, speed) : dur;
      const crop = parseCrop(node);
      const keyframes = parseFcpxmlKeyframes(node, nodeStart);
      const audioFade = parseAudioFade(node);
      v1Clips.push({
        id: `c-${clipCounter}`,
        name: node.attrs.name || asset?.name || `Clip ${clipCounter}`,
        assetId: asset?.id,
        sourcePath: asset?.path,
        reelName: asset?.reelName ?? synthesizeReelName(asset?.path || node.attrs.name || `c-${clipCounter}`),
        sourceIn: nodeStart,
        sourceOut: addRational(nodeStart, sourceDur),
        timelineIn,
        timelineOut,
        speed,
        volumeDb: parseVolumeDb(node),
        opacity: parseOpacity(node),
        enabled: node.attrs.enabled !== "0",
        transform: parseTransform(node),
        ...(crop ? { crop } : {}),
        ...(keyframes ? { keyframes } : {}),
        ...(audioFade ? { audioFade } : {}),
        ...(pendingTransitionIn ? { transitionIn: pendingTransitionIn } : {}),
      });
      pendingTransitionIn = undefined;
      processConnectedChildren(node, timelineIn, nodeStart);
      spineCursor = timelineOut;
    } else if (dur.value > 0) {
      pendingTransitionIn = undefined;
      spineCursor = timelineOut;
    }
  }
  for (const node of spine.children) readPrimary(node);

  // Assemble ordered tracks
  const tracks: TimelineTrack[] = [];
  const sortedBuckets = Array.from(laneBuckets.values()).sort((a, b) => {
    const order = (k: TrackKind) =>
      k === "video" ? 0 : k === "overlay" ? 1 : k === "voiceover" || k === "audio" ? 2 : k === "bgm" ? 3 : 4;
    const d = order(a.kind) - order(b.kind);
    if (d !== 0) return d;
    return Math.abs(a.laneNum) - Math.abs(b.laneNum);
  });

  let vCount = 0;
  let aCount = 0;
  let tCount = 0;
  for (const b of sortedBuckets) {
    if (b.clips.length === 0 && b.kind !== "video") continue;
    const idx =
      b.kind === "video" || b.kind === "overlay"
        ? vCount++
        : b.kind === "subtitle"
          ? tCount++
          : aCount++;
    tracks.push({
      id: `${b.kind === "voiceover" ? "vo" : b.kind[0]}${idx + 1}`,
      name: b.name,
      kind: b.kind,
      index: idx,
      clips: b.clips,
    });
  }

  preserveSequenceEnd(tracks.slice(0, 1), spineCursor);
  preserveSequenceEnd(tracks, parseFcpxmlTime(sequence.attrs.duration));
  return {
    schemaVersion: "1.0",
    id: project?.attrs.uid ?? `fcpxml-${Date.now()}`,
    name: opts?.name || project?.attrs.name || event?.attrs.name || "FCPXML Timeline",
    sourceFormat: "fcpxml",
    metadata: { fcpxmlVersion: root.attrs.version },
    importWarnings,
    fps: seqFormat.fps,
    startTimecode: formatTimecode(tcStart, seqFormat.fps),
    width: seqFormat.width,
    height: seqFormat.height,
    audioSampleRate: 48000,
    assets,
    tracks,
    markers,
  };
}

/** Serialize canonical `TimelineIR` into DaVinci Resolve & Final Cut Pro FCPXML v1.10. */
export function serializeFcpxml(ir: TimelineIR, opts?: { bundle?: boolean }): string {
  const fps = ir.fps;
  const totalDur = snapToFrame(computeTimelineDuration(ir), fps);
  const resourceNodes: XmlElement[] = [];

  // Format r1
  resourceNodes.push(
    el("format", {
      id: "r1",
      name: `FFVideoFormat${ir.height}p${Math.round((fps.num / fps.den) * 100) / 100}`,
      frameDuration: formatFcpxmlFrameDuration(fps),
      width: ir.width,
      height: ir.height,
      colorSpace: "1-1-1 (Rec. 709)",
    })
  );

  // Deduplicate assets into r2, r3, ...
  const assetRefByKey = new Map<string, string>();
  let nextResId = 2;

  function ensureAssetRef(clip: TimelineClip, isAudioOnly: boolean): string {
    const key = clip.assetId || clip.sourcePath || clip.name;
    const existing = assetRefByKey.get(key);
    if (existing) return existing;

    const asset = ir.assets.find((a) => a.id === clip.assetId);
    const refId = `r${nextResId++}`;
    assetRefByKey.set(key, refId);

    const filePath = clip.sourcePath || asset?.path || `/${clip.name.replace(/\s+/g, "_")}.${isAudioOnly ? "wav" : "mp4"}`;
    const isAudio = isAudioOnly || asset?.mediaType === "audio";
    const assetDur = asset ? snapToFrame(asset.duration, fps) : snapToFrame(clip.sourceOut, fps);
    const safeDur =
      compareRational(assetDur, clip.sourceOut) < 0
        ? snapToFrame(clip.sourceOut, fps)
        : assetDur;

    const reelName =
      clip.reelName || asset?.reelName || synthesizeReelName(filePath || clip.name, nextResId);

    resourceNodes.push(
      el(
        "asset",
        {
          id: refId,
          name: asset?.name || clip.name,
          start: "0s",
          duration: formatFcpxmlTime(
            compareRational(safeDur, zeroTime(fps.num)) > 0 ? safeDur : fromFrames(30, fps),
            fps
          ),
          hasVideo: isAudio ? undefined : "1",
          hasAudio: asset?.mediaType === "image" ? undefined : "1",
          format: isAudio ? undefined : "r1",
          audioSources: "1",
          audioChannels: "2",
          audioRate: String(ir.audioSampleRate ?? 48000),
        },
        [
          el("media-rep", {
            kind: "original-media",
            src: pathToFileUrl(filePath, opts?.bundle),
          }),
          el("metadata", {}, [
            el("md", {
              key: "com.apple.proapps.studio.reel",
              value: reelName,
            }),
          ]),
        ]
      )
    );
    return refId;
  }

  const hasSubtitles = ir.tracks.some((t) => t.kind === "subtitle" && t.clips.length > 0);
  const titleEffectId = `r${nextResId++}`;
  if (hasSubtitles) {
    resourceNodes.push(
      el("effect", {
        id: titleEffectId,
        name: "Basic Title",
        uid: ".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti",
      })
    );
  }

  function buildClipAdjustments(clip: TimelineClip): XmlElement[] {
    const children: XmlElement[] = [];
    const srcIn = snapToFrame(clip.sourceIn, fps);
    const kf = clip.keyframes;

    if (clip.speed && Math.abs(clip.speed - 1) > 0.001) {
      const tlDur = clipTimelineDuration(clip);
      const srcDur = clipSourceDuration(clip);
      const effectiveSrc =
        compareRational(srcDur, zeroTime(fps.num)) > 0
          ? srcDur
          : scaleRational(tlDur, clip.speed);
      children.push(
        el("timeMap", {}, [
          el("timept", { time: "0s", value: "0s", interp: "smooth2" }),
          el("timept", {
            time: formatFcpxmlTime(tlDur, fps),
            value: formatFcpxmlTime(effectiveSrc, fps),
            interp: "smooth2",
          }),
        ])
      );
    }

    if (isNonIdentityCrop(clip.crop) && clip.crop) {
      children.push(
        el("adjust-crop", { mode: "trim" }, [
          el("trim-rect", {
            left: String(Math.round(clip.crop.left * 10000) / 100),
            right: String(Math.round(clip.crop.right * 10000) / 100),
            top: String(Math.round(clip.crop.top * 10000) / 100),
            bottom: String(Math.round(clip.crop.bottom * 10000) / 100),
          }),
        ])
      );
    }

    const hasTransformKf = Boolean(
      kf?.positionX?.length ||
        kf?.positionY?.length ||
        kf?.scaleX?.length ||
        kf?.scaleY?.length ||
        kf?.rotation?.length
    );
    if ((isNonIdentityTransform(clip.transform) && clip.transform) || hasTransformKf) {
      const tr = clip.transform ?? { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
      const transformParams: XmlElement[] = [];

      if (kf?.positionX?.length || kf?.positionY?.length) {
        const kfNodes = vectorKeyframes(kf.positionX ?? [], kf.positionY ?? [], tr.x, tr.y).map((pt) =>
          el("keyframe", {
            time: formatFcpxmlTime(addRational(srcIn, pt.offset), fps),
            value: `${pt.x} ${pt.y}`,
            curve: pt.interpolation === "ease" ? "smooth" : "linear",
          })
        );
        transformParams.push(el("param", { name: "position" }, [el("keyframeAnimation", {}, kfNodes)]));
      }

      if (kf?.scaleX?.length || kf?.scaleY?.length) {
        const kfNodes = vectorKeyframes(kf.scaleX ?? [], kf.scaleY ?? [], tr.scaleX, tr.scaleY).map((pt) =>
          el("keyframe", {
            time: formatFcpxmlTime(addRational(srcIn, pt.offset), fps),
            value: `${pt.x} ${pt.y}`,
            curve: pt.interpolation === "ease" ? "smooth" : "linear",
          })
        );
        transformParams.push(el("param", { name: "scale" }, [el("keyframeAnimation", {}, kfNodes)]));
      }

      if (kf?.rotation?.length) {
        transformParams.push(
          el("param", { name: "rotation" }, [
            el(
              "keyframeAnimation",
              {},
              kf.rotation.map((pt) =>
                el("keyframe", {
                  time: formatFcpxmlTime(addRational(srcIn, pt.offset), fps),
                  value: String(pt.value),
                  curve: pt.interpolation === "ease" ? "smooth" : "linear",
                })
              )
            ),
          ])
        );
      }

      children.push(
        el(
          "adjust-transform",
          {
            position: `${tr.x} ${tr.y}`,
            scale: `${tr.scaleX} ${tr.scaleY}`,
            rotation: `${tr.rotation}`,
          },
          transformParams
        )
      );
    }

    const hasOpacityKf = Boolean(kf?.opacity?.length);
    if (clip.opacity < 0.999 || hasOpacityKf) {
      const blendChildren = hasOpacityKf
        ? [
            el("param", { name: "opacity" }, [
              el(
                "keyframeAnimation",
                {},
                kf!.opacity!.map((pt) =>
                  el("keyframe", {
                    time: formatFcpxmlTime(addRational(srcIn, pt.offset), fps),
                    value: String(Math.round(pt.value * 1000) / 1000),
                    curve: pt.interpolation === "ease" ? "smooth" : "linear",
                  })
                )
              ),
            ]),
          ]
        : [];
      children.push(
        el("adjust-blend", { amount: String(Math.round(clip.opacity * 1000) / 1000) }, blendChildren)
      );
    }

    const hasVolKf = Boolean(kf?.volumeDb?.length);
    const hasFade = hasAudioFade(clip.audioFade);
    if (Math.abs(clip.volumeDb) > 0.01 || hasVolKf || hasFade) {
      const volChildren: XmlElement[] = [];
      if (clip.audioFade?.fadeIn && toSeconds(clip.audioFade.fadeIn) > 0) {
        volChildren.push(
          el("fadeIn", {
            type: "easeIn",
            duration: formatFcpxmlTime(clip.audioFade.fadeIn, fps),
          })
        );
      }
      if (clip.audioFade?.fadeOut && toSeconds(clip.audioFade.fadeOut) > 0) {
        volChildren.push(
          el("fadeOut", {
            type: "easeOut",
            duration: formatFcpxmlTime(clip.audioFade.fadeOut, fps),
          })
        );
      }
      if (hasVolKf) {
        volChildren.push(
          el("param", { name: "volume" }, [
            el(
              "keyframeAnimation",
              {},
              kf!.volumeDb!.map((pt) =>
                el("keyframe", {
                  time: formatFcpxmlTime(addRational(srcIn, pt.offset), fps),
                  value: `${pt.value}dB`,
                  curve: pt.interpolation === "ease" ? "smooth" : "linear",
                })
              )
            ),
          ])
        );
      }
      children.push(el("adjust-volume", { amount: `${clip.volumeDb}dB` }, volChildren));
    }

    return children;
  }

  // Collect connected elements (secondary overlays, audio tracks, subtitles, markers)
  const connectedNodes: XmlElement[] = [];

  // Secondary video/overlay tracks -> positive lanes 1, 2, ...
  let posLane = 1;
  for (const track of ir.tracks) {
    if (track.kind === "overlay" || (track.kind === "video" && track.index > 0)) {
      const lane = posLane++;
      for (const clip of track.clips) {
        const refId = ensureAssetRef(clip, false);
        const tlIn = snapToFrame(clip.timelineIn, fps);
        const tlDur = snapToFrame(clipTimelineDuration(clip), fps);
        const srcIn = snapToFrame(clip.sourceIn, fps);
        connectedNodes.push(
          el(
            "asset-clip",
            {
              name: clip.name,
              ref: refId,
              lane,
              offset: formatFcpxmlTime(tlIn, fps),
              start: formatFcpxmlTime(srcIn, fps),
              duration: formatFcpxmlTime(tlDur, fps),
              enabled: clip.enabled ? undefined : "0",
              format: "r1",
            },
            buildClipAdjustments(clip)
          )
        );
      }
    }
  }

  // Audio / Voiceover / BGM tracks -> negative lanes -1, -2, ...
  let negLane = -1;
  for (const track of ir.tracks) {
    if (track.kind === "audio" || track.kind === "voiceover" || track.kind === "bgm") {
      const lane = negLane--;
      const audioRole =
        track.kind === "bgm" ? "music" : track.kind === "voiceover" ? "dialogue" : "dialogue";
      for (const clip of track.clips) {
        const refId = ensureAssetRef(clip, true);
        const tlIn = snapToFrame(clip.timelineIn, fps);
        const tlDur = snapToFrame(clipTimelineDuration(clip), fps);
        const srcIn = snapToFrame(clip.sourceIn, fps);
        connectedNodes.push(
          el(
            "asset-clip",
            {
              name: clip.name,
              ref: refId,
              lane,
              offset: formatFcpxmlTime(tlIn, fps),
              start: formatFcpxmlTime(srcIn, fps),
              duration: formatFcpxmlTime(tlDur, fps),
              audioRole,
              enabled: clip.enabled ? undefined : "0",
            },
            buildClipAdjustments(clip)
          )
        );
      }
    }
  }

  // Subtitle tracks -> positive title lanes above overlays
  let subLane = Math.max(posLane, 3);
  let textStyleCounter = 1;
  for (const track of ir.tracks) {
    if (track.kind === "subtitle") {
      const lane = subLane++;
      for (const clip of track.clips) {
        const text = (clip.text ?? "").trim();
        if (!text) continue;
        const tlIn = snapToFrame(clip.timelineIn, fps);
        const tlDur = snapToFrame(clipTimelineDuration(clip), fps);
        const identity = dialogueIdentity(clip);
        const tsId = `ts${textStyleCounter++}`;
        connectedNodes.push(
          el(
            "title",
            {
              name: text.split("\n")[0]!.slice(0, 40),
              ref: titleEffectId,
              lane,
              offset: formatFcpxmlTime(tlIn, fps),
              start: "0s",
              duration: formatFcpxmlTime(tlDur, fps),
            },
            [
              el("text", {}, [el("text-style", { ref: tsId }, text)]),
              el("text-style-def", { id: tsId }, [
                el("text-style", {
                  font: "Helvetica",
                  fontSize: clip.textStyle?.fontSize ? String(Math.round(clip.textStyle.fontSize * 6)) : "48",
                  fontFace: "Bold",
                  fontColor: "1 1 1 1",
                  alignment: "center",
                }),
              ]),
              ...(identity ? [el("metadata", {}, Object.entries(identity).map(([name, value]) =>
                el("md", { key: "io.github.xixihhhh." + name, value: String(value) })))] : []),
            ]
          )
        );
      }
    }
  }

  // Markers (both user markers and [CutBridge] downgrade markers)
  const markerNodes: XmlElement[] = ir.markers.map((m) =>
    el("marker", {
      start: formatFcpxmlTime(snapToFrame(m.time, fps), fps),
      duration: formatFcpxmlTime(m.duration ? snapToFrame(m.duration, fps) : fromFrames(1, fps), fps),
      value: m.name,
      note: m.note || undefined,
    })
  );

  // Build primary spine from V1 video track (inserting <gap> where timeline gaps exist)
  const primaryTrack = ir.tracks.find((t) => t.kind === "video" && t.index === 0) ??
    ir.tracks.find((t) => t.kind === "video");
  const spineNodes: XmlElement[] = [];
  let cursor = zeroTime(fps.num);
  let anchorNode: XmlElement | null = null;
  let anchorStart = zeroTime(fps.num);
  let anchorTimelineIn = zeroTime(fps.num);

  if (primaryTrack && primaryTrack.clips.length > 0) {
    const sorted = [...primaryTrack.clips].sort((a, b) => compareRational(a.timelineIn, b.timelineIn));
    for (const clip of sorted) {
      const tlIn = snapToFrame(clip.timelineIn, fps);
      const tlOut = snapToFrame(clip.timelineOut, fps);
      const tlDur = subRational(tlOut, tlIn);
      if (compareRational(tlDur, zeroTime(fps.num)) <= 0) continue;

      if (compareRational(tlIn, cursor) > 0) {
        const gapDur = subRational(tlIn, cursor);
        const gapEl = el("gap", {
          name: "Gap",
          offset: formatFcpxmlTime(cursor, fps),
          start: "0s",
          duration: formatFcpxmlTime(gapDur, fps),
        });
        spineNodes.push(gapEl);
        if (!anchorNode) {
          anchorNode = gapEl;
          anchorStart = zeroTime(fps.num);
          anchorTimelineIn = cursor;
        }
      }

      const refId = ensureAssetRef(clip, false);
      const srcIn = snapToFrame(clip.sourceIn, fps);
      const clipEl = el(
        "asset-clip",
        {
          name: clip.name,
          ref: refId,
          offset: formatFcpxmlTime(tlIn, fps),
          start: formatFcpxmlTime(srcIn, fps),
          duration: formatFcpxmlTime(tlDur, fps),
          enabled: clip.enabled ? undefined : "0",
          format: "r1",
          tcFormat: fps.dropFrame ? "DF" : "NDF",
        },
        buildClipAdjustments(clip)
      );
      spineNodes.push(clipEl);
      if (!anchorNode) {
        anchorNode = clipEl;
        anchorStart = srcIn;
        anchorTimelineIn = tlIn;
      }
      if (clip.transitionOut && compareRational(clip.transitionOut.duration, zeroTime(fps.num)) > 0) {
        const transDurRaw = snapToFrame(clip.transitionOut.duration, fps);
        const transDur =
          compareRational(transDurRaw, zeroTime(fps.num)) > 0 ? transDurRaw : fromFrames(1, fps);
        const atEnd = clip === sorted.at(-1) && !primaryTrack.trailingGap?.value;
        const before = clip.transitionOut.inOffset ?? (atEnd ? transDur : scaleRational(transDur, 0.5));
        const rawOffset = subRational(tlOut, snapToFrame(before, fps));
        const transOffset =
          compareRational(rawOffset, zeroTime(fps.num)) >= 0 ? rawOffset : zeroTime(fps.num);
        spineNodes.push(
          el("transition", {
            name: clip.transitionOut.type || "Cross Dissolve",
            offset: formatFcpxmlTime(transOffset, fps),
            duration: formatFcpxmlTime(transDur, fps),
          })
        );
      }
      cursor = tlOut;
    }
    if (primaryTrack.trailingGap?.value) {
      spineNodes.push(el("gap", {
        name: "Gap", offset: formatFcpxmlTime(cursor, fps), start: "0s",
        duration: formatFcpxmlTime(primaryTrack.trailingGap, fps),
      }));
    }
  } else {
    // Audio/subtitle-only timeline: anchor everything to a spine <gap> spanning the timeline
    const gapEl = el("gap", {
      name: "Gap",
      offset: "0s",
      start: "0s",
      duration: formatFcpxmlTime(totalDur, fps),
    });
    spineNodes.push(gapEl);
    anchorNode = gapEl;
    anchorStart = zeroTime(fps.num);
    anchorTimelineIn = zeroTime(fps.num);
  }

  // Re-anchor connected clips & markers relative to anchorNode's local time space
  // FCPXML rule: childOffset = anchorStart + (childTimelineIn - anchorTimelineIn)
  if (anchorNode) {
    const shift = subRational(anchorStart, anchorTimelineIn);
    for (const cNode of connectedNodes) {
      const origTimelineIn = parseFcpxmlTime(cNode.attrs.offset ?? "0s");
      cNode.attrs.offset = formatFcpxmlTime(addRational(origTimelineIn, shift), fps);
      anchorNode.children.push(cNode);
    }
    for (const mNode of markerNodes) {
      const origTime = parseFcpxmlTime(mNode.attrs.start ?? "0s");
      mNode.attrs.start = formatFcpxmlTime(addRational(origTime, shift), fps);
      anchorNode.children.push(mNode);
    }
  }

  const doc = el("fcpxml", { version: "1.10" }, [
    el("resources", {}, resourceNodes),
    el("library", {}, [
      el("event", { name: ir.name }, [
        el("project", { name: ir.name }, [
          el(
            "sequence",
            {
              format: "r1",
              duration: formatFcpxmlTime(totalDur, fps),
              tcStart: "0s",
              tcFormat: fps.dropFrame ? "DF" : "NDF",
              audioLayout: "stereo",
              audioRate: `${Math.round((ir.audioSampleRate ?? 48000) / 1000)}k`,
            },
            [el("spine", {}, spineNodes)]
          ),
        ]),
      ]),
    ]),
  ]);

  return serializeXml(doc, { declaration: true, doctype: "fcpxml" });
}
