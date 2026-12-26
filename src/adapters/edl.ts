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

  const fps: FrameRate = opts?.fps
    ? { ...opts.fps, dropFrame }
    : dropFrame
      ? { num: 30000, den: 1001, dropFrame: true }
      : { num: 30, den: 1, dropFrame: false };

  const nominalFps = frameRateToNumber(fps);
  const videoClips: TimelineClip[] = [];
  const audioClips: TimelineClip[] = [];
  const markers: TimelineMarker[] = [];
  const assets: MediaAsset[] = [];
  const assetByPath = new Map<string, MediaAsset>();

  let lastClip: TimelineClip | null = null;
  let lastTrackIsAudio = false;
  let minRecordIn = zeroTime(fps.num);
  let hasRecordIn = false;

  const eventRe =
    /^(\d{3})\s+(\S+)\s+(V|A\d?|AA\/V|AA|B)\s+(C|D|W\d+)\s+(?:(\d{3})\s+)?(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})/;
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

      if (!hasRecordIn || compareRational(recIn, minRecordIn) < 0) {
        minRecordIn = recIn;
        hasRecordIn = true;
      }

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

      const isAudioOnly = /^A\d?$/i.test(channel) || channel === "AA";
      if (isAudioOnly) {
        audioClips.push(clip);
        lastTrackIsAudio = true;
      } else {
        videoClips.push(clip);
        lastTrackIsAudio = false;
      }
      lastClip = clip;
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
      markers.push({
        id: `m-${markers.length + 1}`,
        name: mName,
        note: noteMatch ? noteMatch[1]!.trim() : "",
        time: mTime,
        ...(durMatch ? { duration: fromFrames(Math.max(1, Number(durMatch[1])), fps) } : {}),
        color: resolveColorToMarkerColor(colorMatch ? colorMatch[1]!.trim() : "Blue"),
        origin: mName.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
      });
    }
  }

  // Normalize standard 01:00:00:00 broadcast record-start offset down to 00:00:00:00 if applicable
  const oneHour = fromFrames(Math.round(3600 * nominalFps), fps);
  let startTimecode = fps.dropFrame ? "00:00:00;00" : "00:00:00:00";
  if (hasRecordIn && compareRational(minRecordIn, oneHour) >= 0) {
    startTimecode = formatTimecode(oneHour, fps);
    for (const c of [...videoClips, ...audioClips]) {
      c.timelineIn = subRational(c.timelineIn, oneHour);
      c.timelineOut = subRational(c.timelineOut, oneHour);
    }
    for (const m of markers) {
      if (compareRational(m.time, oneHour) >= 0) {
        m.time = subRational(m.time, oneHour);
      }
    }
  }

  const tracks: TimelineTrack[] = [];
  if (videoClips.length > 0) {
    tracks.push({
      id: "v1",
      name: "V1 Main",
      kind: "video",
      index: 0,
      clips: videoClips,
    });
  }
  if (audioClips.length > 0) {
    tracks.push({
      id: "a1",
      name: "A1 Audio",
      kind: "audio",
      index: 0,
      clips: audioClips,
    });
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

/** Serialize canonical `TimelineIR` into CMX 3600 `.edl` text. */
export function serializeEdl(ir: TimelineIR): string {
  const fps = ir.fps;
  const nominalFps = frameRateToNumber(fps);
  const lines: string[] = [
    `TITLE: ${ir.name.replace(/[\r\n]+/g, " ")}`,
    `FCM: ${fps.dropFrame ? "DROP FRAME" : "NON-DROP FRAME"}`,
    "",
  ];

  const primaryVideo = ir.tracks.find((t) => t.kind === "video") ?? ir.tracks.find((t) => t.kind === "overlay");
  const primaryAudio = ir.tracks.find((t) => t.kind === "audio" || t.kind === "voiceover" || t.kind === "bgm");

  const events: Array<{ channel: string; clip: TimelineClip }> = [];
  for (const clip of primaryVideo?.clips ?? []) {
    events.push({ channel: "V", clip });
  }
  for (const clip of primaryAudio?.clips ?? []) {
    events.push({ channel: "A", clip });
  }

  let eventIdx = 1;
  const emittedMarkers = new Set<string>();

  for (const { channel, clip } of events) {
    const idx = eventIdx++;
    const numStr = String(idx).padStart(3, "0");
    const reel = synthesizeEdlReelName(clip.reelName || clip.sourcePath || clip.name, idx);
    const trans = clip.transitionIn ? "D" : "C";
    const transDur = clip.transitionIn
      ? String(Math.max(1, toFrames(clip.transitionIn.duration, fps))).padStart(3, "0")
      : "";
    const srcIn = formatTimecode(clip.sourceIn, fps);
    const srcOut = formatTimecode(clip.sourceOut, fps);
    const recIn = formatTimecode(clip.timelineIn, fps);
    const recOut = formatTimecode(clip.timelineOut, fps);

    const transCol = trans === "D" ? `${trans}    ${transDur}` : `${trans}       `;
    lines.push(
      `${numStr}  ${reel.padEnd(8)} ${channel.padEnd(5)} ${transCol} ${srcIn} ${srcOut} ${recIn} ${recOut}`
    );

    if (clip.speed && Math.abs(clip.speed - 1) > 0.001) {
      const m2Fps = (nominalFps * clip.speed).toFixed(1).padStart(5, "0");
      lines.push(`M2   ${reel.padEnd(8)} ${m2Fps}                ${srcIn}`);
    }
    lines.push(`* FROM CLIP NAME: ${clip.name}`);
    if (clip.sourcePath) {
      lines.push(`* SOURCE FILE: ${clip.sourcePath}`);
    }

    // Attach markers falling inside this clip's timeline range
    for (const m of ir.markers) {
      if (emittedMarkers.has(m.id)) continue;
      if (compareRational(m.time, clip.timelineIn) >= 0 && compareRational(m.time, clip.timelineOut) <= 0) {
        emittedMarkers.add(m.id);
        const durFrames = m.duration ? Math.max(1, toFrames(m.duration, fps)) : 1;
        const cleanName = m.name.replace(/\|/g, "/");
        const cleanNote = m.note ? ` |N:${m.note.replace(/\|/g, "/")}` : "";
        lines.push(
          `${formatTimecode(m.time, fps)} |C:${markerColorToResolve(m.color)} |M:${cleanName} |D:${durFrames}${cleanNote}`
        );
      }
    }
    lines.push("");
  }

  // Emit any remaining markers not attached to a specific clip
  for (const m of ir.markers) {
    if (emittedMarkers.has(m.id)) continue;
    const durFrames = m.duration ? Math.max(1, toFrames(m.duration, fps)) : 1;
    const cleanName = m.name.replace(/\|/g, "/");
    const cleanNote = m.note ? ` |N:${m.note.replace(/\|/g, "/")}` : "";
    lines.push(
      `${formatTimecode(m.time, fps)} |C:${markerColorToResolve(m.color)} |M:${cleanName} |D:${durFrames}${cleanNote}`
    );
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

function toFrames(rt: Parameters<typeof formatTimecode>[0], fps: FrameRate): number {
  return Math.round((rt.value / rt.rate) * frameRateToNumber(fps));
}
