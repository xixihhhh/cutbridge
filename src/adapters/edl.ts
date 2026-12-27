/**
 * CMX 3600 EDL (`.edl`) bidirectional adapter.
 *
 * Supports:
 * - `TITLE:` & `FCM: NON-DROP FRAME` / `DROP FRAME`
 * - Standard video (`V`) and audio (`A`, `A2`, `AA`, `AA/V`) cut & dissolve (`D`) events
 * - `M2` motion/speed events (`M2 <REEL> <FPS> <SRC_IN>`)
 * - `* FROM CLIP NAME:` and `* SOURCE FILE:` comments
 * - DaVinci Resolve / Premiere Pro marker comments (`|C:ResolveColorBlue |M:... |D:1`)
 */
import { basename } from "node:path";
import {
  type MarkerColor,
  type MediaAsset,
  type TimelineClip,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  synthesizeEdlReelName,
} from "../core/ir.js";
import {
  type FrameRate,
  addRational,
  toFrames,
  compareRational,
  formatTimecode,
  frameRateToNumber,
  fromFrames,
  parseTimecode,
  subRational,
  zeroTime,
} from "../core/rational.js";

function resolveColorToMarkerColor(name: string): MarkerColor {
  const c = name.toLowerCase();
  if (c.includes("yellow")) return "yellow";
  if (c.includes("red") || c.includes("rose")) return "red";
  if (c.includes("green") || c.includes("mint")) return "green";
  if (c.includes("cyan") || c.includes("sky")) return "cyan";
  if (c.includes("pink") || c.includes("fuchsia")) return "pink";
  if (c.includes("purple") || c.includes("lavender")) return "purple";
  if (c.includes("sand") || c.includes("lemon") || c.includes("orange")) return "orange";
  return "blue";
}

function markerColorToResolve(color: MarkerColor): string {
  switch (color) {
    case "yellow":
      return "ResolveColorYellow";
    case "red":
      return "ResolveColorRed";
    case "green":
      return "ResolveColorGreen";
    case "cyan":
      return "ResolveColorCyan";
    case "pink":
      return "ResolveColorPink";
    case "purple":
      return "ResolveColorPurple";
    case "orange":
      return "ResolveColorSand";
    default:
      return "ResolveColorBlue";
  }
}

/** Parse CMX 3600 `.edl` text into canonical `TimelineIR`. */
export function parseEdl(
  edlText: string,
  opts?: { fps?: FrameRate; name?: string }
): TimelineIR {
  const lines = edlText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let title = opts?.name || "EDL Timeline";
  let dropFrame = opts?.fps?.dropFrame ?? false;

  // Sniff header for TITLE and FCM before parsing timecodes
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^TITLE:/i.test(trimmed)) {
      const t = trimmed.replace(/^TITLE:\s*/i, "").trim();
      if (t) title = t;
    } else if (/^FCM:\s*DROP\s*FRAME/i.test(trimmed)) {
      dropFrame = true;
    } else if (/^FCM:\s*NON-DROP\s*FRAME/i.test(trimmed)) {
      dropFrame = false;
    }
  }

  const frameHint = edlText.match(/^\* CUTBRIDGE FPS: ([1-9]\d{0,6})\/([1-9]\d{0,6})\s*$/m);
  const declared = opts?.fps ?? (frameHint && { num: Number(frameHint[1]), den: Number(frameHint[2]) });
  const fps: FrameRate = declared
    ? { ...declared, dropFrame }
    : dropFrame
      ? { num: 30000, den: 1001, dropFrame: true }
      : { num: 30, den: 1, dropFrame: false };

  const nominalFps = frameRateToNumber(fps);
  // Resolve writes an event for each marker. These are anchors, not editorial cuts.
  const markerList = /^\* CUTBRIDGE MARKERS ONLY\s*$/m.test(edlText);
  const events: { clip: TimelineClip; channels: string[]; kind?: TimelineTrack["kind"] }[] = [];
  const markers: TimelineMarker[] = [];
  const assets: MediaAsset[] = [];
  const assetByPath = new Map<string, MediaAsset>();

  let lastClip: TimelineClip | null = null;
  let lastTrackIsAudio = false;
  let lastEvent: (typeof events)[number] | undefined;

  const eventRe =
    /^(\d{3,})\s+(\S+)\s+(V\d*|A\d*(?:\/V)?|AA(?:\/V)?|B)\s+(C|D|W\d+)\s+(?:(\d{3})\s+)?(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})/;
  const m2Re = /^M2\s+(\S+)\s+([0-9.]+)\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^TITLE:/i.test(line) || /^FCM:/i.test(line)) continue;

    const ev = line.match(eventRe);
    if (ev) {
      const eventNum = ev[1]!;
      const reel = ev[2]!;
      const channel = ev[3]!;
      const transType = ev[4]!;
      const transDurFrames = ev[5] ? Number(ev[5]) : 0;
      const srcIn = parseTimecode(ev[6]!, fps);
      const srcOut = parseTimecode(ev[7]!, fps);
      const recIn = parseTimecode(ev[8]!, fps);
      const recOut = parseTimecode(ev[9]!, fps);

      const clip: TimelineClip = {
        id: `edl-${eventNum}`,
        name: reel === "AX" || reel === "BL" ? `Event ${eventNum}` : reel,
        ...(reel !== "AX" && reel !== "BL" ? { reelName: reel } : {}),
        sourceIn: srcIn,
        sourceOut: srcOut,
        timelineIn: recIn,
        timelineOut: recOut,
        speed: 1,
        volumeDb: 0,
        opacity: 1,
        enabled: true,
        ...(transType === "D" && transDurFrames > 0
          ? { transitionIn: { type: "dissolve", duration: fromFrames(transDurFrames, fps) } }
          : {}),
      };

      const channels: string[] = [];
      if (channel.startsWith("V") || channel.includes("/V") || channel === "B")
        channels.push(channel.startsWith("V") && channel.length > 1 ? channel : "V1");
      if (channel.startsWith("AA") || channel === "B") channels.push("A1", "A2");
      else if (channel.startsWith("A")) channels.push("A" + (channel.match(/\d+/)?.[0] ?? "1"));
      lastTrackIsAudio = channels[0]!.startsWith("A");
      lastEvent = { clip, channels };
      if (!markerList) events.push(lastEvent);
      lastClip = clip;
      continue;
    }

    const lane = line.match(/^\* CUTBRIDGE TRACK: ([VA][1-9]\d{0,4}) (video|overlay|audio|voiceover|bgm)$/);
    if (lane && lastEvent) {
      lastEvent.channels = [lane[1]!];
      lastEvent.kind = lane[2] as TimelineTrack["kind"];
      continue;
    }
    const aud = line.match(/^AUD\s+([1-9][\d\s]*)$/i);
    if (aud && lastEvent) {
      for (const n of aud[1]!.trim().split(/\s+/)) {
        if (!lastEvent.channels.includes("A" + n)) lastEvent.channels.push("A" + n);
      }
      continue;
    }
    const m2 = line.match(m2Re);
    if (m2 && lastClip) {
      const m2Fps = Number(m2[2]);
      if (Number.isFinite(m2Fps) && m2Fps > 0 && nominalFps > 0) {
        lastClip.speed = Math.round((m2Fps / nominalFps) * 10000) / 10000;
      }
      continue;
    }

    if (/^\*\s*FROM CLIP NAME:/i.test(line) && lastClip) {
      const clipName = line.replace(/^\*\s*FROM CLIP NAME:\s*/i, "").trim();
      if (clipName) {
        lastClip.name = clipName;
      }
      continue;
    }

    if (/^\*\s*SOURCE FILE:/i.test(line) && lastClip) {
      const srcPath = line.replace(/^\*\s*SOURCE FILE:\s*/i, "").trim();
      if (srcPath) {
        lastClip.sourcePath = srcPath;
        let asset = assetByPath.get(srcPath);
        if (!asset) {
          asset = {
            id: `asset-${assets.length + 1}`,
            name: basename(srcPath) || lastClip.name,
            path: srcPath,
            reelName: lastClip.reelName ?? synthesizeEdlReelName(srcPath, assets.length + 1),
            mediaType: lastTrackIsAudio ? "audio" : "video",
            duration: lastClip.sourceOut,
            hasVideo: !lastTrackIsAudio,
            hasAudio: true,
          };
          assets.push(asset);
          assetByPath.set(srcPath, asset);
        }
        if (!lastTrackIsAudio) {
          asset.mediaType = "video";
          asset.hasVideo = true;
        }
        if (compareRational(lastClip.sourceOut, asset.duration) > 0) asset.duration = lastClip.sourceOut;
        lastClip.assetId = asset.id;
      }
      continue;
    }

    // Resolve / Premiere marker line: |C:ResolveColorYellow |M:Marker Name |D:1 |N:Optional Note
    if (line.includes("|C:") && line.includes("|M:")) {
      const colorMatch = line.match(/\|C:([^|]+)/);
      const nameMatch = line.match(/\|M:([^|]+)/);
      const durMatch = line.match(/\|D:(\d+)/);
      const noteMatch = line.match(/\|N:([^|]+)/);
      const tcMatch = line.match(/^(\d{2}:\d{2}:\d{2}[:;]\d{2})/);
      const mName = nameMatch ? nameMatch[1]!.trim() : `Marker ${markers.length + 1}`;
      const mTime = tcMatch
        ? parseTimecode(tcMatch[1]!, fps)
        : lastClip
          ? lastClip.timelineIn
          : zeroTime(fps.num);
      const beforeColor = line.slice(0, line.indexOf("|C:")).replace(/^\*?\s*/, "").trim();
      markers.push({
        id: `m-${markers.length + 1}`,
        name: mName,
        note: noteMatch ? noteMatch[1]!.trim() : tcMatch ? "" : beforeColor,
        time: mTime,
        ...(durMatch ? { duration: fromFrames(Math.max(1, Number(durMatch[1])), fps) } : {}),
        color: resolveColorToMarkerColor(colorMatch ? colorMatch[1]!.trim() : "Blue"),
        origin: mName.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
      });
    }
  }

  const lanes = new Map<string, TimelineTrack>();
  const ids = new Set<string>();
  for (const event of events) {
    for (const key of event.channels) {
      const index = Number(key.slice(1)) - 1;
      const track = lanes.get(key) ?? {
        id: key.toLowerCase(), name: key,
        kind: event.kind ?? (key[0] === "A" ? "audio" : index === 0 ? "video" : "overlay"),
        index, clips: [] as TimelineClip[],
      };
      lanes.set(key, track);
      let id = event.clip.id;
      if (ids.has(id)) id += "-" + key + "-" + track.clips.length;
      ids.add(id);
      track.clips.push({ ...event.clip, id });
    }
  }
  const tracks = Array.from(lanes.values()).sort((a, b) =>
    Number(a.id.startsWith("a")) - Number(b.id.startsWith("a")) || a.index - b.index);
  // Honor explicit timecode origins, including zero for long programs whose first cut is late.
  const header = edlText.match(/^\* CUTBRIDGE START: (\d\d:\d\d:\d\d[:;]\d\d)\s*$/m);
  const hour = parseTimecode("01:00:00:00", fps);
  const origin = header ? parseTimecode(header[1]!, fps) :
    events.length && events.every(({ clip }) => compareRational(clip.timelineIn, hour) >= 0)
      ? hour : zeroTime(fps.num);
  const startTimecode = formatTimecode(origin, fps);
  for (const track of tracks) {
    for (const c of track.clips) {
      c.timelineIn = subRational(c.timelineIn, origin);
      c.timelineOut = subRational(c.timelineOut, origin);
    }
  }
  for (const m of markers) {
    if (compareRational(m.time, origin) >= 0) m.time = subRational(m.time, origin);
  }

  return {
    schemaVersion: "1.0",
    id: `edl-${Date.now()}`,
    name: title,
    sourceFormat: "edl",
    fps,
    width: 1920,
    height: 1080,
    startTimecode,
    assets,
    tracks,
    markers,
  };
}

const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\|/g, "/").trim();
function header(title: string, fps: FrameRate, start: string) {
  return [
    "TITLE: " + clean(title),
    "FCM: " + (fps.dropFrame ? "DROP FRAME" : "NON-DROP FRAME"),
    "* CUTBRIDGE FPS: " + fps.num + "/" + fps.den,
    "* CUTBRIDGE START: " + start,
  ];
}

function markerFields(m: TimelineMarker, frames: number) {
  return "|C:" + markerColorToResolve(m.color) + " |M:" + clean(m.name) + " |D:" + frames;
}

/** Resolve's Import Timeline Markers command expects one CMX event per marker. */
export function serializeResolveMarkers(markers: TimelineMarker[], fps: FrameRate, startTimecode?: string): string {
  const origin = parseTimecode(startTimecode || "00:00:00:00", fps);
  const lines = [...header("CutBridge Sync Fixes", fps, formatTimecode(origin, fps)), "* CUTBRIDGE MARKERS ONLY", ""];
  for (const [i, m] of markers.entries()) {
    const start = addRational(origin, m.time);
    const frames = m.duration ? Math.max(1, toFrames(m.duration, fps)) : 1;
    const first = formatTimecode(start, fps);
    const last = formatTimecode(addRational(start, fromFrames(frames, fps)), fps);
    const number = String(i + 1).padStart(3, "0");
    lines.push(number + "  001      V     C        " + [first, last, first, last].join(" "),
      (m.note ? clean(m.note) + " " : "") + markerFields(m, frames), "");
  }
  return lines.join("\n") + "\n";
}

/** CMX 3600 has a single picture channel. Retain secondary lane identities in
 * comments, since a strict CMX reader can only reconstruct a flat picture. */
export function serializeEdl(ir: TimelineIR): string {
  const fps = ir.fps;
  const origin = parseTimecode(ir.startTimecode || "00:00:00:00", fps);
  const lines = [...header(ir.name, fps, formatTimecode(origin, fps)), ""];
  const record = (t: TimelineClip["timelineIn"]) => formatTimecode(addRational(origin, t), fps);
  const events: { clip: TimelineClip; key: string; kind: TimelineTrack["kind"] }[] = [];
  const lanes = new Set<string>();
  for (const track of [...ir.tracks].sort((a, b) => Number(a.kind === "overlay") - Number(b.kind === "overlay"))) {
    if (track.kind === "subtitle") continue;
    const prefix = track.kind === "video" || track.kind === "overlay" ? "V" : "A";
    let n = track.index + 1;
    while (lanes.has(prefix + n)) n++;
    const key = prefix + n;
    lanes.add(key);
    for (const clip of track.clips) events.push({ clip, key, kind: track.kind });
  }
  events.sort((a, b) => compareRational(a.clip.timelineIn, b.clip.timelineIn));
  for (const [index, { clip, key, kind }] of events.entries()) {
    const number = String(index + 1).padStart(3, "0");
    const reel = synthesizeEdlReelName(clip.reelName || clip.sourcePath || clip.name, index + 1);
    const channel = key[0] === "V" ? "V" : key === "A1" ? "A" : key;
    const transition = clip.transitionIn
      ? "D    " + String(Math.max(1, toFrames(clip.transitionIn.duration, fps))).padStart(3, "0")
      : "C       ";
    const srcIn = formatTimecode(clip.sourceIn, fps);
    lines.push([number + " ", reel.padEnd(8), channel.padEnd(5), transition, srcIn, formatTimecode(clip.sourceOut, fps),
      record(clip.timelineIn), record(clip.timelineOut)].join(" "));
    if (clip.speed && Math.abs(clip.speed - 1) > 0.001) {
      const rate = (frameRateToNumber(fps) * clip.speed).toFixed(1).padStart(5, "0");
      lines.push("M2   " + reel.padEnd(8) + " " + rate + "                " + srcIn);
    }
    lines.push("* CUTBRIDGE TRACK: " + key + " " + kind, "* FROM CLIP NAME: " + clean(clip.name));
    if (clip.sourcePath) lines.push("* SOURCE FILE: " + clip.sourcePath.replace(/[\r\n]/g, " "));
    lines.push("");
  }
  for (const m of ir.markers) {
    const frames = m.duration ? Math.max(1, toFrames(m.duration, fps)) : 1;
    lines.push(record(m.time) + " " + markerFields(m, frames) + (m.note ? " |N:" + clean(m.note) : ""));
  }
  return lines.join("\n").trimEnd() + "\n";
}
