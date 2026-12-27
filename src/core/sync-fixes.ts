import { open, unlink } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { serializeResolveMarkers } from "../adapters/edl.js";
import type { TimelineMarker } from "./ir.js";
import {
  addRational, formatFcpxmlFrameDuration, formatFcpxmlTime, formatTimecode, fromFrames,
  parseTimecode, toMicroseconds, type FrameRate,
} from "./rational.js";
import type { CutAudit, SyncFinding, SyncReport } from "./verify-sync.js";
import { escapeXmlAttr } from "./xml.js";

export interface FixClock { fps?: FrameRate; startTimecode?: string }
export function syncClock(report: SyncReport, options: FixClock = {}) {
  const [num, den] = report.videoFps ?? [30, 1];
  const fps = options.fps ?? { num, den, dropFrame: report.dropFrame ?? report.startTimecode?.includes(";") ?? false };
  if (fps.num / fps.den < 1 || fps.num / fps.den >= 100 ||
      (fps.dropFrame && !(fps.den === 1001 && [30000, 60000].includes(fps.num))))
    throw new Error("Choose a timecode rate below 100 fps. Drop-frame requires 29.97 or 59.94.");
  const start = options.startTimecode ?? report.startTimecode ?? (fps.dropFrame ? "00:00:00;00" : "00:00:00:00");
  const origin = parseTimecode(start, fps);
  if (formatTimecode(origin, fps) !== start)
    throw new Error("Check the start timecode and drop-frame setting.");
  const at = (sample: number) => ({ value: sample, rate: report.sampleRate });
  // Never place a marker after a sub-frame fault. Cover the entire half-open interval.
  const floor = (sample: number) => Number(BigInt(sample) * BigInt(fps.num) / (BigInt(report.sampleRate) * BigInt(fps.den)));
  const tc = (sample: number) => formatTimecode(addRational(origin, fromFrames(floor(sample), fps)), fps);
  return { at, floor, tc, fps, origin, start };
}

export function signed(n: number) { return (n > 0 ? "+" : "") + n; }
export function offsetText(n: number, rate: number) {
  return (n > 0 ? "+" : "") + (1000 * n / rate).toFixed(3) + " ms · " + signed(n) + " samples";
}
export function recommendation(f: SyncFinding, cut?: CutAudit) {
  switch (f.code) {
    case "wrong-track": return `Replace mic ${f.matchedTrack} with ${cut?.track}.`;
    case "wrong-camera": return `Switch from ${f.matchedTrack} to ${cut?.picture?.track}.`;
    case "picture-offset":
    case "offset": return `Move ${f.code === "offset" ? "audio" : "picture"} ${Math.abs(f.offsetSamples!)} samples ${f.offsetSamples! > 0 ? "earlier" : "later"}.`;
    case "missing-track": return "Relink the reference recording and check again.";
    case "ambiguous-picture": return "Check source frames around this edit.";
    case "ambiguous": return "Solo the microphone and check against the slate.";
    case "unsupported": return "Check speed, fades and transitions by ear.";
    case "silence": return "Listen to the surrounding words and verify the pause.";
    case "uncovered": return "Check the uncovered range and the export length.";
  }
}

export function syncFindings(report: SyncReport) {
  const all: { cut?: CutAudit; finding: SyncFinding }[] = [];
  for (const cut of report.cuts) for (const finding of cut.findings) all.push({ cut, finding });
  for (const [startSample, endSample] of report.uncovered)
    all.push({ finding: { code: "uncovered", status: "review", startSample, endSample } });
  return all.sort((a, b) => a.finding.startSample - b.finding.startSample);
}

export function serializeFixMarkers(report: SyncReport, format: "edl" | "fcpxml" | "json", options: FixClock = {}) {
  const { fps, start, origin, at, floor } = syncClock(report, options);
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ");
  const events = syncFindings(report);
  const markers: TimelineMarker[] = events.map(({ cut, finding: f }, i) => {
    const first = floor(f.startSample);
    const end = floor(f.endSample);
    const exactEnd = BigInt(end) * BigInt(fps.den) * BigInt(report.sampleRate) === BigInt(f.endSample) * BigInt(fps.num);
    const offset = f.offsetSamples === undefined ? "" : " · " + offsetText(f.offsetSamples, report.sampleRate);
    return {
      id: "sync-" + (i + 1),
      name: clean(`${f.status === "fail" ? "Fix" : "Review"} · ${cut?.id ?? "Gap"} · ${f.code}${offset}`),
      note: clean(`${recommendation(f, cut)} Samples [${f.startSample}, ${f.endSample}) at ${report.sampleRate} Hz.${cut?.lockedByEditor ? " Check editor lock." : ""}`),
      color: f.status === "fail" ? "red" : "yellow",
      time: fromFrames(first, fps),
      duration: fromFrames(Math.max(1, end + Number(!exactEnd) - first), fps),
    };
  });
  if (format === "edl") return serializeResolveMarkers(markers, fps, start);
  let endSample = report.cuts.at(-1)?.programSamples[1] ?? 0;
  for (const range of report.uncovered) endSample = Math.max(endSample, range[1]);
  if (format === "json") {
    const time_marks = markers.map((m, i) => {
      const { startSample: a, endSample: b } = events[i]!.finding;
      const time = toMicroseconds(at(a));
      return { id: m.id, time, duration: toMicroseconds(at(b)) - time, title: m.name, note: m.note, color: m.color };
    });
    return JSON.stringify({ name: "CutBridge Sync Fixes", fps: fps.num / fps.den, duration: toMicroseconds(at(endSample)),
      tracks: [], materials: { time_marks } }, null, 2) + "\n";
  }
  const last = floor(endSample);
  const ticks = BigInt(last) * BigInt(fps.den) * BigInt(report.sampleRate);
  const count = last + Number(ticks < BigInt(endSample) * BigInt(fps.num));
  const duration = formatFcpxmlTime(fromFrames(Math.max(1, count), fps));
  const tcStart = formatFcpxmlTime(origin);
  const nodes = markers.map(m => `        <marker start="${formatFcpxmlTime(m.time)}" duration="${formatFcpxmlTime(m.duration!)}" value="${escapeXmlAttr(m.name)}" note="${escapeXmlAttr(m.note)}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources><format id="r1" frameDuration="${formatFcpxmlFrameDuration(fps)}" width="1920" height="1080"/></resources>
  <library><event name="CutBridge"><project name="Sync Fixes">
    <sequence format="r1" duration="${duration}" tcStart="${tcStart}" tcFormat="${fps.dropFrame ? "DF" : "NDF"}">
      <spine><gap name="Sync review" offset="${tcStart}" start="0s" duration="${duration}">
${nodes.join("\n")}
      </gap></spine>
    </sequence>
  </project></event></library>
</fcpxml>
`;
}

export function fixFormat(file: string) {
  const format = extname(file).slice(1).toLowerCase();
  if (format !== "edl" && format !== "fcpxml" && format !== "json")
    throw new Error("Choose a .edl, .fcpxml or .json file for --markers-out.");
  return format;
}

// Reserve every destination exclusively before writing. A failure leaves existing files untouched.
export async function writeSyncOutputs(files: { path: string; content: string }[]) {
  const created: { path: string; handle: Awaited<ReturnType<typeof open>> }[] = [];
  try {
    for (const file of files) {
      const path = resolve(file.path);
      created.push({ path, handle: await open(path, "wx") });
    }
    for (const [i, file] of files.entries()) await created[i]!.handle.writeFile(file.content);
    for (const { handle } of created) await handle.close();
  } catch (error) {
    for (const { path, handle } of created) {
      await handle.close().catch(() => {});
      await unlink(path).catch(() => {});
    }
    throw error;
  }
}
