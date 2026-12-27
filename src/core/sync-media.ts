import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { readTimelineFile } from "./formats.js";
import { correlation } from "./sync-correlation.js";
import {
  addFinding,
  syncPlanFromTimeline,
  validateSyncPlan,
  verifySyncPcm,
  worstSyncStatus,
  type SampleRange,
  type SyncCut,
  type SyncPlan,
  type SyncReport,
  type SyncStatus,
} from "./verify-sync.js";

type Json = Record<string, unknown>;
const row = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
function local(root: string, path: unknown) {
  if (typeof path !== "string" || !path.trim() || path.includes("\0") || /^[a-z]+:\/\//i.test(path))
    throw new Error("Choose a local file in the sync plan folder.");
  const rel = relative(root, resolve(root, path));
  if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep))
    throw new Error("Media leaves the plan folder.");
  let file = root;
  for (const part of rel.split(sep)) {
    file = join(file, part);
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Error("Use regular local media, without symbolic links.");
  }
  return file;
}
const formats = "mov,matroska,webm,avi,wav,mp3,flac,ogg,aac,mpeg,mpegts,mxf,aiff,caf";
function run(bin: "ffmpeg" | "ffprobe", args: string[]) {
  const result = spawnSync(
    bin,
    ["-v", "error", "-protocol_whitelist", "file", "-format_whitelist", formats, ...args],
    { timeout: 120_000, maxBuffer: 256 * 1024 * 1024, windowsHide: true },
  );
  if (result.error || result.status !== 0)
    throw new Error(bin + " could not decode the local media. Check the codec, stream and file size.");
  return result.stdout;
}
function audio(path: string, rate: number, channel?: number): Int16Array {
  if (!lstatSync(path).isFile()) throw new Error("Choose a regular audio or video file.");
  if (channel !== undefined && (!Number.isSafeInteger(channel) || channel < 0 || channel > 63))
    throw new Error("Choose a valid zero-based audio channel.");
  const filters =
    (channel === undefined ? "" : "pan=mono|c0=c" + channel + ",") + "aresample=" + rate + ":first_pts=0";
  const raw = run("ffmpeg", [
    "-nostdin",
    "-copyts",
    "-i",
    path,
    "-map",
    "0:a:0",
    "-af",
    filters,
    "-ac",
    "1",
    "-ar",
    String(rate),
    "-f",
    "s16le",
    "pipe:1",
  ]);
  if (!raw.length || raw.length % 2) throw new Error("Missing audio samples.");
  return new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
}

interface Picture {
  frames: Buffer;
  timestamps: number[];
}
const pixels = 16 * 9;
function picture(path: string, rate: number): Picture {
  if (!lstatSync(path).isFile()) throw new Error("Choose a regular video file.");
  const probe = run("ffprobe", [
    "-select_streams",
    "v:0",
    "-show_entries",
    "frame=best_effort_timestamp_time",
    "-of",
    "json",
    path,
  ]);
  const frames = run("ffmpeg", [
    "-nostdin",
    "-i",
    path,
    "-map",
    "0:v:0",
    "-vf",
    "scale=16:9:flags=area,format=gray",
    "-fps_mode",
    "passthrough",
    "-f",
    "rawvideo",
    "pipe:1",
  ]);
  const timestamps: number[] = JSON.parse(probe.toString()).frames.map((f: Json) =>
    Math.round(Number(f.best_effort_timestamp_time) * rate),
  );
  if (
    !timestamps.length ||
    frames.length !== pixels * timestamps.length ||
    timestamps.some((t, i) => !Number.isSafeInteger(t) || (i && t <= timestamps[i - 1]!))
  )
    throw new Error("Cannot identify presentation timestamps for this video.");
  return { frames, timestamps };
}

/** Compare decoded picture content independently of the audio decision. Static, repeated
 * or variable-rate frames remain reviewable. No face recognition or lip-sync inference. */
function verifyPictures(
  plan: SyncPlan,
  report: SyncReport,
  output: Picture | undefined,
  sources: Map<string, Picture>,
) {
  const nominal = plan.videoFps && (plan.sampleRate * plan.videoFps[1]) / plan.videoFps[0];
  const radius = nominal ? Math.ceil(report.searchSamples / nominal) : 0;
  for (const [i, cut] of plan.cuts.entries()) {
    if (!cut.picture) continue;
    const audit = report.cuts[i]!;
    const track = cut.picture.track;
    const [start, end] = cut.programSamples;
    const [first, last] = cut.picture.sourceFrames;
    const offsets: number[] = [];
    let status: SyncStatus = "pass",
      frames = 0;
    const review = () => {
      status = worstSyncStatus(status, "review");
      addFinding(audit, { code: "ambiguous-picture", status: "review", startSample: start, endSample: end });
    };
    if (
      !nominal ||
      !output ||
      !sources.has(track) ||
      radius > 1000 ||
      Math.abs((last - first) * nominal - (end - start)) > 1
    )
      review();
    else {
      for (const [frame, t] of output.timestamps.entries()) {
        if (t < start || t >= end) continue;
        frames++;
        const expected = first + Math.round((t - start) / nominal);
        let best = -1,
          second = -1,
          matched = "",
          offset = 0;
        for (const [name, src] of sources) {
          for (
            let j = Math.max(0, expected - radius);
            j < Math.min(expected + radius + 1, src.timestamps.length);
            j++
          ) {
            const score = correlation(output.frames, frame * pixels, src.frames, j * pixels, pixels);
            if (score > best) {
              second = best;
              best = score;
              matched = name;
              offset = t - start - (src.timestamps[j]! - (src.timestamps[first] ?? 0));
            } else second = Math.max(second, score);
          }
        }
        const unclear = best < 0.7 || best - second < 0.1 || Math.abs(t - start - (frames - 1) * nominal) > 1;
        const code = unclear
          ? "ambiguous-picture"
          : matched !== track
            ? "wrong-camera"
            : Math.abs(offset) > (cut.toleranceSamples ?? report.toleranceSamples)
              ? "picture-offset"
              : undefined;
        if (!unclear) offsets.push(offset);
        if (code) {
          const severity = unclear ? "review" : "fail";
          status = worstSyncStatus(status, severity);
          addFinding(audit, {
            code,
            status: severity,
            startSample: t,
            endSample: Math.min(end, Math.round(t + nominal)),
            ...(unclear ? {} : { offsetSamples: offset, matchedTrack: matched }),
          });
        }
      }
      if (frames !== last - first) review();
    }
    audit.picture = {
      track,
      status,
      frames,
      offsetSamples: offsets.length && offsets.every((v) => v === offsets[0]) ? offsets[0]! : null,
    };
    audit.audioMinusPictureSamples =
      audit.picture.offsetSamples !== null && audit.audioOffsetSamples != null
        ? audit.audioOffsetSamples - audit.picture.offsetSamples
        : null;
    report.status = worstSyncStatus(report.status, audit.status);
  }
}

function normalizeCut(item: unknown): SyncCut {
  const c = row(item),
    a = row(c.audio),
    intent = row(c.intent),
    check = row(c.check),
    pic = row(c.picture);
  return {
    id: (c.id ?? c.cut) as string,
    track: (c.track ?? a.track) as string,
    programSamples: (c.programSamples ?? c.program_samples) as SampleRange,
    sourceSamples: (c.sourceSamples ??
      c.source_samples ??
      a.sourceSamples ??
      a.source_samples) as SampleRange,
    audioLeadSamples: (c.audioLeadSamples ??
      intent.audioLeadSamples ??
      intent.audio_lead_samples ??
      0) as number,
    lockedByEditor: (c.lockedByEditor ??
      c.locked ??
      intent.lockedByEditor ??
      intent.locked_by_editor ??
      false) as boolean,
    toleranceSamples: (c.toleranceSamples ?? check.toleranceSamples ?? check.tolerance_samples) as
      number | undefined,
    speed: (c.speed ?? a.speed ?? 1) as number,
    ...(c.picture
      ? {
          picture: {
            track: pic.track as string,
            sourceFrames: (pic.sourceFrames ?? pic.source_frames) as SampleRange,
          },
        }
      : {}),
    ...(c.speedPoints || c.fade || c.transition || c.mix || c.unsupported
      ? { unsupported: "mixed or transformed source" }
      : {}),
  };
}

export interface SyncFileOptions {
  exportPath?: string;
  references?: Record<string, string>;
}
export interface MediaSyncReport extends SyncReport {
  audioSha256: string;
  referenceSha256: Record<string, string>;
  unavailable: string[];
}
const hash = (pcm: Int16Array) => createHash("sha256").update(pcm).digest("hex");

/** Load a local JSON plan. Nothing in it is an executable, filter expression or URL. */
export function verifySyncFile(planPath: string, options: SyncFileOptions = {}): MediaSyncReport {
  const stats = lstatSync(planPath);
  if (!stats.isFile() || stats.size > 16 * 1024 * 1024)
    throw new Error("Choose a regular sync plan under 16 MiB.");
  const root = dirname(realpathSync(planPath));
  const raw = row(JSON.parse(readFileSync(planPath, "utf8")));
  const clock = row(raw.clock);
  const rate = (raw.sampleRate ?? clock.audio_hz ?? 48000) as number;
  if (raw.version !== 1) throw new Error("Expected sync plan version 1.");
  const base = raw.timeline
    ? syncPlanFromTimeline(
        readTimelineFile(local(root, raw.timeline)).ir,
        rate,
        raw.trackId as string | undefined,
      )
    : {
        version: 1 as const,
        sampleRate: rate,
        cuts: (Array.isArray(raw.cuts) ? raw.cuts : [raw]).map(normalizeCut),
      };
  const plan: SyncPlan = {
    ...base,
    dropFrame: (raw.dropFrame ?? clock.drop_frame ?? ("dropFrame" in base ? base.dropFrame : undefined)) as boolean | undefined,
    startTimecode: (raw.startTimecode ?? clock.start_timecode ?? ("startTimecode" in base ? base.startTimecode : undefined)) as string | undefined,
    searchSamples: raw.searchSamples as number | undefined,
    toleranceSamples: raw.toleranceSamples as number | undefined,
    videoFps: (raw.videoFps ??
      clock.video_fps ??
      ("videoFps" in base ? base.videoFps : undefined)) as SyncPlan["videoFps"],
  };
  validateSyncPlan(plan);
  const refs = { ...row(raw.tracks ?? raw.references), ...options.references };
  if (Object.keys(refs).length > 64) throw new Error("Choose up to 64 reference tracks.");
  const exported = local(root, options.exportPath ?? raw.export ?? raw.program ?? raw.exportPath);
  const program = audio(exported, rate, raw.channel as number | undefined);
  const tracks: Record<string, Int16Array> = Object.create(null);
  const unavailable: string[] = [];
  const cameras = new Map<string, Picture>();
  const cameraRefs = { ...row(raw.cameras) };
  for (const [name, data] of Object.entries(refs)) {
    const file = local(root, typeof data === "string" ? data : row(data).path);
    if (row(data).kind === "video") {
      cameraRefs[name] = data;
      continue;
    }
    try {
      tracks[name] = audio(file, rate, row(data).channel as number | undefined);
    } catch {
      unavailable.push(name);
    }
  }
  const report = verifySyncPcm(
    { ...plan, cuts: plan.cuts.map(({ picture: _picture, ...cut }) => cut) },
    tracks,
    program,
  );
  if (plan.cuts.some((cut) => cut.picture)) {
    for (const [name, data] of Object.entries(cameraRefs)) {
      const file = local(root, typeof data === "string" ? data : row(data).path);
      try {
        cameras.set(name, picture(file, rate));
      } catch {
        unavailable.push(name);
      }
    }
    let output: Picture | undefined;
    try {
      output = picture(exported, rate);
    } catch {
      unavailable.push("program-picture");
    }
    verifyPictures(plan, report, output, cameras);
  }
  if (unavailable.length) report.status = worstSyncStatus(report.status, "review");
  return {
    ...report,
    unavailable,
    audioSha256: hash(program),
    referenceSha256: Object.fromEntries(Object.entries(tracks).map(([id, data]) => [id, hash(data)])),
  };
}
