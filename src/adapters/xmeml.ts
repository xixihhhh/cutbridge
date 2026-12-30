/**
 * Adobe Premiere Pro & DaVinci Resolve FCP7 XML (`<xmeml version="4">`)
 * bidirectional adapter.
 *
 * Handles:
 * - Sequence rate (`timebase` + `ntsc` TRUE/FALSE -> exact 23.976/29.97/30/59.94/60 fps)
 * - Multi-track `<video><track><clipitem>` + `<generatoritem>` (captions/titles)
 * - Multi-track `<audio><track><clipitem>`
 * - `<file><pathurl>` cross-platform URL encoding/decoding
 * - Speed (`Time Remapping` / `timeremap`), opacity (`opacity`), audio gain (`audiolevels`),
 *   basic motion transform (`basic` motion filter), and sequence `<marker>` elements.
 */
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
  compareRational,
  dbToGain,
  formatTimecode,
  fromFrames,
  gainToDb,
  isNtscFrameRate,
  parseTimecode,
  subRational,
  toFrames,
  toSeconds,
  zeroTime,
} from "../core/rational.js";
import {
  type XmlElement,
  childText,
  el,
  findChild,
  findChildren,
  parseXml,
  serializeXml,
} from "../core/xml.js";

function decodePathUrl(raw?: string): string {
  if (!raw) return "";
  const cleaned = raw.trim();
  if (!cleaned.startsWith("file://")) return cleaned;
  try {
    const u = new URL(cleaned);
    let p = decodeURIComponent(u.pathname);
    if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
    return p;
  } catch {
    return decodeURIComponent(cleaned.replace(/^file:\/\/localhost/, "").replace(/^file:\/\//, ""));
  }
}

function encodePathUrl(filePath: string): string {
  if (!filePath) return "file://localhost/untitled.mp4";
  if (filePath.startsWith("file://") || /^https?:\/\//i.test(filePath)) return filePath;
  const normalized = filePath.replace(/\\/g, "/");
  const prefixed = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const encoded = prefixed
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")
    .replace(/%3A/gi, ":");
  return `file://localhost${encoded}`;
}

function parseRate(rateEl: XmlElement | undefined): FrameRate {
  const timebase = Number(childText(rateEl, "timebase") ?? "30") || 30;
  const ntsc = (childText(rateEl, "ntsc") ?? "FALSE").toUpperCase() === "TRUE";
  if (ntsc) {
    return {
      num: timebase * 1000,
      den: 1001,
      dropFrame: timebase === 30 || timebase === 60,
    };
  }
  return { num: timebase, den: 1, dropFrame: false };
}

function buildRateEl(fps: FrameRate): XmlElement {
  const ntsc = isNtscFrameRate(fps);
  const timebase = ntsc ? Math.round(fps.num / 1000) : Math.round(fps.num / fps.den);
  return el("rate", {}, [
    el("timebase", {}, String(timebase)),
    el("ntsc", {}, ntsc ? "TRUE" : "FALSE"),
  ]);
}

function markerColorToRgba(color: MarkerColor): { r: number; g: number; b: number } {
  switch (color) {
    case "yellow":
      return { r: 245, g: 196, b: 24 };
    case "red":
      return { r: 235, g: 77, b: 75 };
    case "green":
      return { r: 46, g: 204, b: 113 };
    case "orange":
      return { r: 243, g: 156, b: 18 };
    case "purple":
      return { r: 155, g: 89, b: 182 };
    case "cyan":
      return { r: 0, g: 206, b: 209 };
    case "pink":
      return { r: 253, g: 121, b: 168 };
    default:
      return { r: 59, g: 130, b: 246 };
  }
}

function rgbaToMarkerColor(colorEl: XmlElement | undefined, name: string): MarkerColor {
  if (name.startsWith("[CutBridge]")) return "yellow";
  if (!colorEl) return "blue";
  const r = Number(childText(colorEl, "red") ?? "59");
  const g = Number(childText(colorEl, "green") ?? "130");
  const b = Number(childText(colorEl, "blue") ?? "246");
  if (r > 200 && g > 170 && b < 80) return "yellow";
  if (r > 200 && g < 110 && b < 110) return "red";
  if (g > 170 && r < 110) return "green";
  if (r > 200 && g > 110 && b < 80) return "orange";
  if (r > 130 && b > 150) return "purple";
  if (g > 170 && b > 170) return "cyan";
  return "blue";
}

function parseClipEffects(
  item: XmlElement,
  fps: FrameRate,
  inFrames: number,
  clipDurationFrames: number
): {
  speed: number;
  opacity: number;
  volumeDb: number;
  transform?: ClipTransform;
  crop?: ClipCrop;
  keyframes?: ClipKeyframes;
  audioFade?: AudioFade;
} {
  let speed = 1;
  let opacity = 1;
  let volumeDb = 0;
  let transform: ClipTransform | undefined;
  let crop: ClipCrop | undefined;
  const kf: ClipKeyframes = {};
  let audioFade: AudioFade | undefined;

  const parseScalarKfs = (
    paramEl: XmlElement | undefined,
    transformVal: (n: number) => number
  ): ClipKeyframe[] => {
    if (!paramEl) return [];
    const pts: ClipKeyframe[] = [];
    for (const kEl of findChildren(paramEl, "keyframe")) {
      const whenF = Number(childText(kEl, "when") ?? "0");
      const rawVal = Number(childText(kEl, "value") ?? "NaN");
      if (!Number.isFinite(whenF) || !Number.isFinite(rawVal)) continue;
      const relFrames = Math.max(0, whenF - inFrames);
      pts.push({
        offset: fromFrames(relFrames, fps),
        value: transformVal(rawVal),
        interpolation: "linear",
      });
    }
    return pts;
  };

  for (const filter of findChildren(item, "filter")) {
    const eff = findChild(filter, "effect");
    if (!eff) continue;
    const effId = (childText(eff, "effectid") ?? "").toLowerCase();
    const params = findChildren(eff, "parameter");

    if (effId === "timeremap") {
      const speedParam = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "speed");
      const val = Number(childText(speedParam, "value") ?? "100");
      if (Number.isFinite(val) && val > 0) {
        speed = Math.round((val / 100) * 10000) / 10000;
      }
    } else if (effId === "opacity") {
      const opParam = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "opacity");
      const val = Number(childText(opParam, "value") ?? "100");
      if (Number.isFinite(val)) {
        opacity = Math.max(0, Math.min(1, val / 100));
      }
      const opKfs = parseScalarKfs(opParam, (n) => Math.max(0, Math.min(1, n / 100)));
      if (opKfs.length > 0) kf.opacity = opKfs;
    } else if (effId === "audiolevels") {
      const lvlParam = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "level");
      const val = Number(childText(lvlParam, "value") ?? "1");
      if (Number.isFinite(val)) {
        volumeDb = gainToDb(val);
      }
      const volKfs = parseScalarKfs(lvlParam, (n) => gainToDb(n));
      if (volKfs.length > 0) {
        kf.volumeDb = volKfs;
        // Detect standard fade-in (starts near silence <= -60dB and ramps up) / fade-out (ramps down to silence at end)
        const first = volKfs[0]!;
        const second = volKfs[1];
        const last = volKfs[volKfs.length - 1]!;
        const prevLast = volKfs[volKfs.length - 2];
        const detectedFade: AudioFade = {};
        if (second && toFrames(first.offset, fps) <= 1 && first.value <= -60 && second.value > -40) {
          detectedFade.fadeIn = second.offset;
        }
        if (
          prevLast &&
          clipDurationFrames > 0 &&
          Math.abs(toFrames(last.offset, fps) - clipDurationFrames) <= 2 &&
          last.value <= -60 &&
          prevLast.value > -40
        ) {
          const fadeOutDur = subRational(last.offset, prevLast.offset);
          if (toSeconds(fadeOutDur) > 0) detectedFade.fadeOut = fadeOutDur;
        }
        if (hasAudioFade(detectedFade)) audioFade = detectedFade;
      }
    } else if (effId === "crop") {
      const getPct = (pid: string) => {
        const p = params.find((x) => (childText(x, "parameterid") ?? "").toLowerCase() === pid);
        const v = Number(childText(p, "value") ?? "0");
        return Number.isFinite(v) && v > 0 ? Math.round(Math.min(100, v) * 100) / 10000 : 0;
      };
      const candidate: ClipCrop = {
        left: getPct("left"),
        right: getPct("right"),
        top: getPct("top"),
        bottom: getPct("bottom"),
      };
      if (isNonIdentityCrop(candidate)) crop = candidate;
    } else if (effId === "basic") {
      const scaleP = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "scale");
      const rotP = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "rotation");
      const centerP = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "center");
      const centerVal = findChild(centerP, "value");
      const scaleVal = Number(childText(scaleP, "value") ?? "100") / 100;
      const rotVal = Number(childText(rotP, "value") ?? "0");
      const cx = Number(childText(centerVal, "horiz") ?? "0");
      const cy = Number(childText(centerVal, "vert") ?? "0");
      transform = {
        x: Number.isFinite(cx) ? cx : 0,
        y: Number.isFinite(cy) ? cy : 0,
        scaleX: Number.isFinite(scaleVal) ? scaleVal : 1,
        scaleY: Number.isFinite(scaleVal) ? scaleVal : 1,
        rotation: Number.isFinite(rotVal) ? rotVal : 0,
      };

      const scaleKfs = parseScalarKfs(scaleP, (n) => Math.round((n / 100) * 10000) / 10000);
      if (scaleKfs.length > 0) {
        kf.scaleX = scaleKfs;
        kf.scaleY = scaleKfs.map((pt) => ({ ...pt }));
      }
      const rotKfs = parseScalarKfs(rotP, (n) => n);
      if (rotKfs.length > 0) kf.rotation = rotKfs;

      if (centerP) {
        const px: ClipKeyframe[] = [];
        const py: ClipKeyframe[] = [];
        for (const kEl of findChildren(centerP, "keyframe")) {
          const whenF = Number(childText(kEl, "when") ?? "0");
          const valEl = findChild(kEl, "value");
          const h = Number(childText(valEl, "horiz") ?? "NaN");
          const v = Number(childText(valEl, "vert") ?? "NaN");
          const off = fromFrames(Math.max(0, whenF - inFrames), fps);
          if (Number.isFinite(h)) px.push({ offset: off, value: h, interpolation: "linear" });
          if (Number.isFinite(v)) py.push({ offset: off, value: v, interpolation: "linear" });
        }
        if (px.length > 0) kf.positionX = px;
        if (py.length > 0) kf.positionY = py;
      }
    }
  }

  return {
    speed,
    opacity,
    volumeDb,
    transform,
    crop,
    keyframes: hasClipKeyframes(kf) ? kf : undefined,
    audioFade,
  };
}

/** Parse Adobe Premiere Pro / FCP7 `<xmeml>` XML into canonical `TimelineIR`. */
export function parseXmeml(xmlSource: string, opts?: { name?: string }): TimelineIR {
  const root = parseXml(xmlSource);
  if (root.tag !== "xmeml") {
    throw new Error(`Expected <xmeml> root element, got <${root.tag}>`);
  }

  // Locate <sequence> directly under <xmeml> or inside <project>/<children>
  let sequence = findChild(root, "sequence");
  if (!sequence) {
    const project = findChild(root, "project");
    const children = findChild(project, "children");
    sequence = findChild(children, "sequence");
  }
  if (!sequence) {
    throw new Error("xmeml document does not contain a <sequence> element");
  }

  const fps = parseRate(findChild(sequence, "rate"));
  const clock = findChild(sequence, "timecode");
  const display = childText(clock, "displayformat")?.toUpperCase();
  if (display === "NDF" || display === "DF") fps.dropFrame = display === "DF";
  const label = childText(clock, "string");
  const frame = childText(clock, "frame");
  let startTimecode: string | undefined;
  if (label) {
    // Some FCP7 writers use colons even when displayformat selects drop-frame.
    const normalized = fps.dropFrame ? label.replace(/:(\d{2})$/, ";$1") : label;
    startTimecode = formatTimecode(parseTimecode(normalized, fps), fps);
    if (startTimecode !== normalized.padStart(11, "0")) {
      throw new Error("Invalid SMPTE timecode in the FCP7 sequence. Check the frame number and DF setting.");
    }
  } else if (frame !== undefined) {
    if (!Number.isSafeInteger(Number(frame)) || Number(frame) < 0)
      throw new Error("Invalid SMPTE timecode in the FCP7 sequence. Check the start frame.");
    startTimecode = formatTimecode(fromFrames(Number(frame), fps), fps);
  }
  const media = findChild(sequence, "media");
  const videoEl = findChild(media, "video");
  const audioEl = findChild(media, "audio");

  const sampleChar = findChild(findChild(videoEl, "format"), "samplecharacteristics");
  const width = Number(childText(sampleChar, "width") ?? "1920") || 1920;
  const height = Number(childText(sampleChar, "height") ?? "1080") || 1080;

  const assets: MediaAsset[] = [];
  const fileAssetMap = new Map<string, MediaAsset>();
  const tracks: TimelineTrack[] = [];
  const markers: TimelineMarker[] = [];

  const importWarnings: ImportWarning[] = [];
  function inspectItem(item: XmlElement) {
    const id = item.attrs.id ?? childText(item, "name") ?? "clipitem";
    function warn(category: ImportWarning["category"], feature: string, message: string) {
      importWarnings.push({ category, feature, clipId: id, message: `${id}: ${message}`,
        severity: category === "cuts" ? "red" : "yellow" });
    }
    if (findChild(item, "sequence")) warn("cuts", "Nested sequence omitted", "Flatten the sequence before conversion.");
    if (findChild(item, "link")) warn("tracks", "Clip links omitted", "Linked edits will be independent.");
    const sourceTrack = childText(findChild(item, "sourcetrack"), "trackindex");
    if (sourceTrack && sourceTrack !== "1") warn("audio", "Source channel routing changed", `Source track ${sourceTrack} is not mapped.`);
    const audio = findChild(findChild(findChild(item, "file"), "media"), "audio");
    const channels = Number(childText(audio, "channelcount"));
    if (channels > 2) warn("audio", "Multichannel source", `${channels} channels are projected to stereo.`);
    for (const m of findChildren(item, "marker")) warn("markers", "Clip marker omitted", childText(m, "name") ?? "unnamed marker");
    for (const filter of findChildren(item, "filter")) {
      const effect = findChild(filter, "effect");
      const name = childText(effect, "effectid")?.toLowerCase() ?? "";
      if (!["timeremap", "opacity", "audiolevels", "crop", "basic"].includes(name)) {
        warn("effects", "xmeml filter omitted", name || childText(effect, "name") || "unnamed filter");
      }
      for (const param of findChildren(effect, "parameter")) {
        const channel = childText(param, "parameterid") ?? "";
        const points = findChildren(param, "keyframe");
        if (points.length && (!["opacity", "level", "scale", "center", "rotation"].includes(channel) ||
            points.some((pt) => findChild(pt, "interp") || findChild(pt, "inbez") || findChild(pt, "outbez")))) {
          warn("keyframes", "xmeml animation simplified", `${name}.${channel} has ${points.length} unsupported or non-linear keys.`);
        }
      }
    }
  }
  for (const medium of [videoEl, audioEl]) {
    for (const track of findChildren(medium, "track")) {
      for (const item of findChildren(track, "clipitem")) inspectItem(item);
    }
  }

  function registerFile(fileEl: XmlElement | undefined, defaultType: MediaAsset["mediaType"]): MediaAsset | undefined {
    if (!fileEl) return undefined;
    const fileId = fileEl.attrs.id ?? "";
    if (fileId && fileAssetMap.has(fileId)) {
      return fileAssetMap.get(fileId)!;
    }
    const pathUrl = childText(fileEl, "pathurl");
    const filePath = decodePathUrl(pathUrl);
    const name = childText(fileEl, "name") || (filePath ? basename(filePath) : fileId || "Untitled");
    const fileRate = findChild(fileEl, "rate") ? parseRate(findChild(fileEl, "rate")) : fps;
    const durFrames = Number(childText(fileEl, "duration") ?? "300") || 300;
    const tcEl = findChild(fileEl, "timecode");
    const reelName =
      childText(findChild(tcEl, "reel"), "name") ||
      synthesizeReelName(filePath || name, assets.length + 1);
    const id = fileId || `file-${assets.length + 1}`;
    const asset: MediaAsset = {
      id,
      name,
      path: filePath,
      reelName,
      mediaType: defaultType === "video" && /\.(png|jpe?g|webp|tiff?|heic|avif|bmp)$/i.test(filePath) ? "image" : defaultType,
      duration: fromFrames(durFrames, fileRate),
      fps: fileRate,
      width: defaultType === "video" ? width : undefined,
      height: defaultType === "video" ? height : undefined,
      hasVideo: defaultType === "video",
      hasAudio: true,
    };
    assets.push(asset);
    fileAssetMap.set(id, asset);
    return asset;
  }

  // Video tracks + subtitle generator items
  const videoTracks = findChildren(videoEl, "track");
  let vIdx = 0;
  let subIdx = 0;

  for (const trackEl of videoTracks) {
    const clipItems = findChildren(trackEl, "clipitem");
    const genItems = findChildren(trackEl, "generatoritem");

    if (genItems.length > 0) {
      const subClips: TimelineClip[] = [];
      for (const gen of genItems) {
        const startF = Number(childText(gen, "start") ?? "0");
        const endF = Number(childText(gen, "end") ?? "0");
        if (endF <= startF) continue;
        const eff = findChild(gen, "effect");
        const params = findChildren(eff, "parameter");
        const textParam = params.find((p) => (childText(p, "parameterid") ?? "").toLowerCase() === "str");
        const text = (childText(textParam, "value") ?? childText(gen, "name") ?? "").trim();
        if (!text) continue;
        const tlIn = fromFrames(startF, fps);
        const tlOut = fromFrames(endF, fps);
        subClips.push({
          id: gen.attrs.id || `sub-${subClips.length + 1}`,
          name: text.split("\n")[0]!.slice(0, 40),
          sourceIn: zeroTime(fps.num),
          sourceOut: fromFrames(endF - startF, fps),
          timelineIn: tlIn,
          timelineOut: tlOut,
          speed: 1,
          volumeDb: 0,
          opacity: 1,
          enabled: (childText(gen, "enabled") ?? "TRUE").toUpperCase() !== "FALSE",
          text,
        });
      }
      if (subClips.length > 0) {
        tracks.push({
          id: `t${subIdx + 1}`,
          name: subIdx === 0 ? "T1 Subtitles" : `T${subIdx + 1} Subtitles`,
          kind: "subtitle",
          index: subIdx,
          clips: subClips,
        });
        subIdx++;
      }
      if (!clipItems.length) continue;
    }

    const clips: TimelineClip[] = [];
    for (const item of clipItems) {
      const startF = Number(childText(item, "start") ?? "0");
      const endF = Number(childText(item, "end") ?? "0");
      if (endF <= startF) continue;
      const inF = Number(childText(item, "in") ?? "0");
      const outF = Number(childText(item, "out") ?? String(endF - startF));
      const asset = registerFile(findChild(item, "file"), "video");
      const fx = parseClipEffects(item, fps, Math.max(0, inF), endF - startF);
      clips.push({
        id: item.attrs.id || `v-${vIdx}-${clips.length + 1}`,
        name: childText(item, "name") || asset?.name || `Clip ${clips.length + 1}`,
        assetId: asset?.id,
        sourcePath: asset?.path,
        reelName: asset?.reelName ?? synthesizeReelName(asset?.path || childText(item, "name") || `v-${clips.length + 1}`),
        sourceIn: fromFrames(Math.max(0, inF), fps),
        sourceOut: fromFrames(Math.max(inF + 1, outF), fps),
        timelineIn: fromFrames(startF, fps),
        timelineOut: fromFrames(endF, fps),
        speed: fx.speed,
        volumeDb: fx.volumeDb,
        opacity: fx.opacity,
        enabled: (childText(item, "enabled") ?? "TRUE").toUpperCase() !== "FALSE",
        transform: fx.transform,
        ...(fx.crop ? { crop: fx.crop } : {}),
        ...(fx.keyframes ? { keyframes: fx.keyframes } : {}),
        ...(fx.audioFade ? { audioFade: fx.audioFade } : {}),
      });
    }

    // Attach any <transitionitem> elements on this video track to adjacent clips
    for (const trEl of findChildren(trackEl, "transitionitem")) {
      const startF = Number(childText(trEl, "start") ?? "0");
      const endF = Number(childText(trEl, "end") ?? "0");
      if (endF <= startF) continue;
      const effEl = findChild(trEl, "effect");
      const transType = childText(effEl, "name") || childText(effEl, "effectid") || "Cross Dissolve";
      // The adjacent edit, when present, is a better anchor than the
      // midpoint of an asymmetric transition.
      const prev = trackEl.children[trackEl.children.indexOf(trEl) - 1];
      const edit = prev?.tag === "clipitem" ? Number(childText(prev, "end")) : NaN;
      const cutFrame = edit >= startF && edit <= endF ? edit : Math.round((startF + endF) / 2);
      const transObj = { type: transType, duration: fromFrames(endF - startF, fps),
        inOffset: fromFrames(cutFrame - startF, fps), outOffset: fromFrames(endF - cutFrame, fps) };
      for (const c of clips) {
        if (toFrames(c.timelineOut, fps) === cutFrame) {
          c.transitionOut = transObj;
        }
        if (toFrames(c.timelineIn, fps) === cutFrame) {
          c.transitionIn = transObj;
        }
      }
    }

    const kind: TrackKind = vIdx === 0 ? "video" : "overlay";
    tracks.push({
      id: `v${vIdx + 1}`,
      name: vIdx === 0 ? "V1 Main" : `V${vIdx + 1} Overlay`,
      kind,
      index: vIdx,
      clips,
    });
    vIdx++;
  }

  // Audio tracks
  const audioTracks = findChildren(audioEl, "track");
  let aIdx = 0;
  for (const trackEl of audioTracks) {
    const clipItems = findChildren(trackEl, "clipitem");
    const clips: TimelineClip[] = [];
    for (const item of clipItems) {
      const startF = Number(childText(item, "start") ?? "0");
      const endF = Number(childText(item, "end") ?? "0");
      if (endF <= startF) continue;
      const inF = Number(childText(item, "in") ?? "0");
      const outF = Number(childText(item, "out") ?? String(endF - startF));
      const asset = registerFile(findChild(item, "file"), "audio");
      const fx = parseClipEffects(item, fps, Math.max(0, inF), endF - startF);
      clips.push({
        id: item.attrs.id || `a-${aIdx}-${clips.length + 1}`,
        name: childText(item, "name") || asset?.name || `Audio ${clips.length + 1}`,
        assetId: asset?.id,
        sourcePath: asset?.path,
        reelName: asset?.reelName ?? synthesizeReelName(asset?.path || childText(item, "name") || `a-${clips.length + 1}`),
        sourceIn: fromFrames(Math.max(0, inF), fps),
        sourceOut: fromFrames(Math.max(inF + 1, outF), fps),
        timelineIn: fromFrames(startF, fps),
        timelineOut: fromFrames(endF, fps),
        speed: fx.speed,
        volumeDb: fx.volumeDb,
        opacity: 1,
        enabled: (childText(item, "enabled") ?? "TRUE").toUpperCase() !== "FALSE",
        ...(fx.keyframes ? { keyframes: fx.keyframes } : {}),
        ...(fx.audioFade ? { audioFade: fx.audioFade } : {}),
      });
    }

    if (clips.length > 0) {
      const hasBgm = clips.some((c) => /bgm|music|beat|配乐/i.test(c.name));
      const hasVo = clips.some((c) => /voice|vo|narration|配音/i.test(c.name));
      const kind: TrackKind = hasBgm ? "bgm" : hasVo ? "voiceover" : "audio";
      tracks.push({
        id: `a${aIdx + 1}`,
        name:
          kind === "bgm"
            ? `A${aIdx + 1} BGM`
            : kind === "voiceover"
              ? `A${aIdx + 1} Voiceover`
              : `A${aIdx + 1} Audio`,
        kind,
        index: aIdx,
        clips,
      });
      aIdx++;
    }
  }

  const sequenceFrames = Number(childText(sequence, "duration") ?? 0);
  if (!Number.isSafeInteger(sequenceFrames)) throw new Error("Unsafe time value in FCP7 sequence duration.");
  preserveSequenceEnd(tracks, fromFrames(sequenceFrames, fps));

  // Sequence-level markers
  for (const mEl of findChildren(sequence, "marker")) {
    const mName = childText(mEl, "name") || `Marker ${markers.length + 1}`;
    const mComment = childText(mEl, "comment") ?? "";
    const inF = Number(childText(mEl, "in") ?? "0");
    const outF = Number(childText(mEl, "out") ?? "-1");
    markers.push({
      id: `m-${markers.length + 1}`,
      name: mName,
      note: mComment,
      time: fromFrames(Math.max(0, inF), fps),
      ...(outF > inF ? { duration: fromFrames(outF - inF, fps) } : {}),
      color: rgbaToMarkerColor(findChild(mEl, "color"), mName),
      origin: mName.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
    });
  }

  return {
    schemaVersion: "1.0",
    id: sequence.attrs.id || `xmeml-${Date.now()}`,
    name: opts?.name || childText(sequence, "name") || "Premiere Sequence",
    sourceFormat: "xmeml",
    startTimecode,
    importWarnings,
    fps,
    width,
    height,
    audioSampleRate: 48000,
    assets,
    tracks,
    markers,
  };
}

/** Serialize canonical `TimelineIR` into Adobe Premiere Pro / FCP7 `<xmeml version="4">`. */
export function serializeXmeml(ir: TimelineIR): string {
  const fps = ir.fps;
  const totalFrames = toFrames(computeTimelineDuration(ir), fps);
  const declaredFiles = new Set<string>();
  const fileIdByKey = new Map<string, string>();
  let nextFileNum = 1;

  function buildFileEl(clip: TimelineClip, isAudio: boolean): XmlElement {
    const key = clip.assetId || clip.sourcePath || clip.name;
    let fileId = fileIdByKey.get(key);
    if (!fileId) {
      fileId = `file-${nextFileNum++}`;
      fileIdByKey.set(key, fileId);
    }

    if (declaredFiles.has(fileId)) {
      return el("file", { id: fileId });
    }
    declaredFiles.add(fileId);

    const asset = ir.assets.find((a) => a.id === clip.assetId);
    const filePath = clip.sourcePath || asset?.path || `/${clip.name.replace(/\s+/g, "_")}.${isAudio ? "wav" : "mp4"}`;
    const durFrames = Math.max(
      toFrames(clip.sourceOut, fps),
      asset ? toFrames(asset.duration, fps) : 0,
      30
    );

    const mediaChildren: XmlElement[] = [];
    if (!isAudio) {
      mediaChildren.push(
        el("video", {}, [
          el("samplecharacteristics", {}, [
            buildRateEl(fps),
            el("width", {}, String(asset?.width ?? ir.width)),
            el("height", {}, String(asset?.height ?? ir.height)),
          ]),
        ])
      );
    }
    mediaChildren.push(
      el("audio", {}, [
        el("samplecharacteristics", {}, [
          el("depth", {}, "16"),
          el("samplerate", {}, String(ir.audioSampleRate ?? 48000)),
        ]),
        el("channelcount", {}, "2"),
      ])
    );

    const reelName =
      clip.reelName || asset?.reelName || synthesizeReelName(filePath || clip.name, nextFileNum);

    return el("file", { id: fileId }, [
      el("name", {}, asset?.name || clip.name),
      el("pathurl", {}, encodePathUrl(filePath)),
      buildRateEl(fps),
      el("duration", {}, String(durFrames)),
      el("timecode", {}, [
        buildRateEl(fps),
        el("string", {}, fps.dropFrame ? "00:00:00;00" : "00:00:00:00"),
        el("frame", {}, "0"),
        el("displayformat", {}, fps.dropFrame ? "DF" : "NDF"),
        el("reel", {}, [el("name", {}, reelName)]),
      ]),
      el("media", {}, mediaChildren),
    ]);
  }

  function buildClipFilters(clip: TimelineClip, isAudio: boolean, inF: number): XmlElement[] {
    const filters: XmlElement[] = [];
    const kf = clip.keyframes;

    if (clip.speed && Math.abs(clip.speed - 1) > 0.001) {
      filters.push(
        el("filter", {}, [
          el("effect", {}, [
            el("name", {}, "Time Remap"),
            el("effectid", {}, "timeremap"),
            el("effectcategory", {}, "motion"),
            el("effecttype", {}, "motion"),
            el("parameter", {}, [
              el("parameterid", {}, "speed"),
              el("name", {}, "Speed"),
              el("value", {}, String(Math.round(clip.speed * 10000) / 100)),
            ]),
          ]),
        ])
      );
    }

    const hasOpacityKf = Boolean(kf?.opacity?.length);
    if (!isAudio && (clip.opacity < 0.999 || hasOpacityKf)) {
      const opKfEls = (kf?.opacity ?? []).map((pt) =>
        el("keyframe", {}, [
          el("when", {}, String(inF + toFrames(pt.offset, fps))),
          el("value", {}, String(Math.round(pt.value * 10000) / 100)),
        ])
      );
      filters.push(
        el("filter", {}, [
          el("effect", {}, [
            el("name", {}, "Opacity"),
            el("effectid", {}, "opacity"),
            el("effectcategory", {}, "motion"),
            el("effecttype", {}, "motion"),
            el("parameter", {}, [
              el("parameterid", {}, "opacity"),
              el("name", {}, "opacity"),
              el("value", {}, String(Math.round(clip.opacity * 10000) / 100)),
              ...opKfEls,
            ]),
          ]),
        ])
      );
    }

    if (!isAudio && isNonIdentityCrop(clip.crop) && clip.crop) {
      filters.push(
        el("filter", {}, [
          el("effect", {}, [
            el("name", {}, "Crop"),
            el("effectid", {}, "crop"),
            el("effectcategory", {}, "motion"),
            el("effecttype", {}, "motion"),
            el("parameter", {}, [
              el("parameterid", {}, "left"),
              el("name", {}, "Left"),
              el("value", {}, String(Math.round(clip.crop.left * 10000) / 100)),
            ]),
            el("parameter", {}, [
              el("parameterid", {}, "right"),
              el("name", {}, "Right"),
              el("value", {}, String(Math.round(clip.crop.right * 10000) / 100)),
            ]),
            el("parameter", {}, [
              el("parameterid", {}, "top"),
              el("name", {}, "Top"),
              el("value", {}, String(Math.round(clip.crop.top * 10000) / 100)),
            ]),
            el("parameter", {}, [
              el("parameterid", {}, "bottom"),
              el("name", {}, "Bottom"),
              el("value", {}, String(Math.round(clip.crop.bottom * 10000) / 100)),
            ]),
          ]),
        ])
      );
    }

    const hasMotionKf = Boolean(
      kf?.positionX?.length || kf?.positionY?.length || kf?.scaleX?.length || kf?.rotation?.length
    );
    if (!isAudio && ((isNonIdentityTransform(clip.transform) && clip.transform) || hasMotionKf)) {
      const tr = clip.transform ?? { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
      const scaleKfs = (kf?.scaleX ?? []).map((pt) =>
        el("keyframe", {}, [
          el("when", {}, String(inF + toFrames(pt.offset, fps))),
          el("value", {}, String(Math.round(pt.value * 10000) / 100)),
        ])
      );
      const rotKfs = (kf?.rotation ?? []).map((pt) =>
        el("keyframe", {}, [
          el("when", {}, String(inF + toFrames(pt.offset, fps))),
          el("value", {}, String(pt.value)),
        ])
      );
      const centerKfs = vectorKeyframes(kf?.positionX ?? [], kf?.positionY ?? [], tr.x, tr.y).map((pt) =>
        el("keyframe", {}, [
          el("when", {}, String(inF + toFrames(pt.offset, fps))),
          el("value", {}, [el("horiz", {}, String(pt.x)), el("vert", {}, String(pt.y))]),
        ])
      );

      filters.push(
        el("filter", {}, [
          el("effect", {}, [
            el("name", {}, "Basic Motion"),
            el("effectid", {}, "basic"),
            el("effectcategory", {}, "motion"),
            el("effecttype", {}, "motion"),
            el("parameter", {}, [
              el("parameterid", {}, "scale"),
              el("name", {}, "Scale"),
              el("value", {}, String(Math.round(tr.scaleX * 10000) / 100)),
              ...scaleKfs,
            ]),
            el("parameter", {}, [
              el("parameterid", {}, "rotation"),
              el("name", {}, "Rotation"),
              el("value", {}, String(tr.rotation)),
              ...rotKfs,
            ]),
            el("parameter", {}, [
              el("parameterid", {}, "center"),
              el("name", {}, "Center"),
              el("value", {}, [
                el("horiz", {}, String(tr.x)),
                el("vert", {}, String(tr.y)),
              ]),
              ...centerKfs,
            ]),
          ]),
        ])
      );
    }

    const hasVolKf = Boolean(kf?.volumeDb?.length);
    const hasFade = hasAudioFade(clip.audioFade);
    if (Math.abs(clip.volumeDb) > 0.01 || hasVolKf || hasFade) {
      let volPoints: ClipKeyframe[] = kf?.volumeDb ? [...kf.volumeDb] : [];
      if (volPoints.length === 0 && hasFade && clip.audioFade) {
        const clipDur = clipTimelineDuration(clip);
        const targetDb = clip.volumeDb;
        if (clip.audioFade.fadeIn && toSeconds(clip.audioFade.fadeIn) > 0) {
          volPoints.push({ offset: zeroTime(fps.num), value: -96 });
          volPoints.push({ offset: clip.audioFade.fadeIn, value: targetDb });
        }
        if (clip.audioFade.fadeOut && toSeconds(clip.audioFade.fadeOut) > 0) {
          const outStart = subRational(clipDur, clip.audioFade.fadeOut);
          if (compareRational(outStart, zeroTime(fps.num)) >= 0) {
            volPoints.push({ offset: outStart, value: targetDb });
            volPoints.push({ offset: clipDur, value: -96 });
          }
        }
      }
      const volKfEls = volPoints.map((pt) =>
        el("keyframe", {}, [
          el("when", {}, String(inF + toFrames(pt.offset, fps))),
          el("value", {}, String(dbToGain(pt.value))),
        ])
      );
      filters.push(
        el("filter", {}, [
          el("effect", {}, [
            el("name", {}, "Audio Levels"),
            el("effectid", {}, "audiolevels"),
            el("effectcategory", {}, "audiolevels"),
            el("effecttype", {}, "audiolevels"),
            el("parameter", {}, [
              el("parameterid", {}, "level"),
              el("name", {}, "Level"),
              el("value", {}, String(dbToGain(clip.volumeDb))),
              ...volKfEls,
            ]),
          ]),
        ])
      );
    }

    return filters;
  }

  let clipIdSeq = 1;
  const videoTrackEls: XmlElement[] = [];
  const audioTrackEls: XmlElement[] = [];

  for (const track of ir.tracks) {
    if (track.kind === "video" || track.kind === "overlay") {
      const items: XmlElement[] = [];
      for (const clip of track.clips) {
        const startF = toFrames(clip.timelineIn, fps);
        const endF = toFrames(clip.timelineOut, fps);
        const inF = toFrames(clip.sourceIn, fps);
        const outF = Math.max(inF + 1, toFrames(clip.sourceOut, fps));
        items.push(
          el("clipitem", { id: `clipitem-${clipIdSeq++}` }, [
            el("name", {}, clip.name),
            el("enabled", {}, clip.enabled ? "TRUE" : "FALSE"),
            el("duration", {}, String(Math.max(1, outF - inF))),
            buildRateEl(fps),
            el("start", {}, String(startF)),
            el("end", {}, String(endF)),
            el("in", {}, String(inF)),
            el("out", {}, String(outF)),
            buildFileEl(clip, false),
            ...buildClipFilters(clip, false, inF),
          ])
        );
        if (clip.transitionOut && compareRational(clip.transitionOut.duration, zeroTime(fps.num)) > 0) {
          const durF = Math.max(1, toFrames(clip.transitionOut.duration, fps));
          const atEnd = clip === track.clips.at(-1) && !track.trailingGap?.value;
          const before = clip.transitionOut.inOffset ? toFrames(clip.transitionOut.inOffset, fps) :
            atEnd ? durF : Math.floor(durF / 2);
          const tStart = Math.max(0, endF - before);
          const tEnd = tStart + durF;
          const trName = clip.transitionOut.type || "Cross Dissolve";
          items.push(
            el("transitionitem", {}, [
              el("start", {}, String(tStart)),
              el("end", {}, String(tEnd)),
              el("alignment", {}, "center"),
              buildRateEl(fps),
              el("effect", {}, [
                el("name", {}, trName),
                el("effectid", {}, trName),
                el("effectcategory", {}, "Dissolve"),
                el("effecttype", {}, "transition"),
                el("mediatype", {}, "video"),
              ]),
            ])
          );
        }
      }
      videoTrackEls.push(el("track", {}, items));
    } else if (track.kind === "subtitle") {
      const items = track.clips
        .filter((c) => Boolean(c.text?.trim()))
        .map((clip) => {
          const startF = toFrames(clip.timelineIn, fps);
          const endF = toFrames(clip.timelineOut, fps);
          const durF = Math.max(1, endF - startF);
          return el("generatoritem", { id: `gen-${clipIdSeq++}` }, [
            el("name", {}, clip.name),
            el("enabled", {}, clip.enabled ? "TRUE" : "FALSE"),
            el("duration", {}, String(durF)),
            buildRateEl(fps),
            el("start", {}, String(startF)),
            el("end", {}, String(endF)),
            el("in", {}, "0"),
            el("out", {}, String(durF)),
            el("effect", {}, [
              el("name", {}, "Text"),
              el("effectid", {}, "Text"),
              el("effectcategory", {}, "Text"),
              el("effecttype", {}, "generator"),
              el("parameter", {}, [
                el("parameterid", {}, "str"),
                el("name", {}, "Text"),
                el("value", {}, clip.text ?? ""),
              ]),
            ]),
          ]);
        });
      if (items.length > 0) {
        videoTrackEls.push(el("track", {}, items));
      }
    } else {
      const items = track.clips.map((clip) => {
        const startF = toFrames(clip.timelineIn, fps);
        const endF = toFrames(clip.timelineOut, fps);
        const inF = toFrames(clip.sourceIn, fps);
        const outF = Math.max(inF + 1, toFrames(clip.sourceOut, fps));
        return el("clipitem", { id: `clipitem-${clipIdSeq++}` }, [
          el("name", {}, clip.name),
          el("enabled", {}, clip.enabled ? "TRUE" : "FALSE"),
          el("duration", {}, String(Math.max(1, outF - inF))),
          buildRateEl(fps),
          el("start", {}, String(startF)),
          el("end", {}, String(endF)),
          el("in", {}, String(inF)),
          el("out", {}, String(outF)),
          buildFileEl(clip, true),
          el("sourcetrack", {}, [el("mediatype", {}, "audio"), el("trackindex", {}, "1")]),
          ...buildClipFilters(clip, true, inF),
        ]);
      });
      audioTrackEls.push(el("track", {}, items));
    }
  }

  const markerEls = ir.markers.map((m) => {
    const inF = toFrames(m.time, fps);
    const outF = m.duration ? inF + Math.max(1, toFrames(m.duration, fps)) : -1;
    const rgb = markerColorToRgba(m.color);
    return el("marker", {}, [
      el("name", {}, m.name),
      el("comment", {}, m.note),
      el("in", {}, String(inF)),
      el("out", {}, String(outF)),
      el("color", {}, [
        el("alpha", {}, "255"),
        el("red", {}, String(rgb.r)),
        el("green", {}, String(rgb.g)),
        el("blue", {}, String(rgb.b)),
      ]),
    ]);
  });

  const sequenceChildren: XmlElement[] = [
    el("name", {}, ir.name),
    el("duration", {}, String(totalFrames)),
    buildRateEl(fps),
    el("timecode", {}, [
      buildRateEl(fps),
      el("string", {}, ir.startTimecode ?? (fps.dropFrame ? "00:00:00;00" : "00:00:00:00")),
      el("frame", {}, ir.startTimecode ? String(toFrames(parseTimecode(ir.startTimecode, fps), fps)) : "0"),
      el("displayformat", {}, fps.dropFrame ? "DF" : "NDF"),
    ]),
    el("media", {}, [
      el("video", {}, [
        el("format", {}, [
          el("samplecharacteristics", {}, [
            buildRateEl(fps),
            el("width", {}, String(ir.width)),
            el("height", {}, String(ir.height)),
            el("pixelaspectratio", {}, "square"),
          ]),
        ]),
        ...videoTrackEls,
      ]),
      el("audio", {}, [
        el("format", {}, [
          el("samplecharacteristics", {}, [
            el("depth", {}, "16"),
            el("samplerate", {}, String(ir.audioSampleRate ?? 48000)),
          ]),
        ]),
        ...audioTrackEls,
      ]),
    ]),
    ...markerEls,
  ];

  const doc = el("xmeml", { version: "4" }, [
    el("sequence", { id: "sequence-1" }, sequenceChildren),
  ]);

  return serializeXml(doc, { declaration: true, doctype: "xmeml" });
}
