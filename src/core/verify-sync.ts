/** Audit exported content against a read-only edit decision list, on the program sample clock. */
import { correlation, findPeaks, silent, type Pcm, type Peak } from "./sync-correlation.js";
import type { TimelineIR } from "./ir.js";
import { toSeconds } from "./rational.js";
export type { Pcm } from "./sync-correlation.js";

export type SyncStatus = "pass" | "review" | "fail";
export type SampleRange = [number, number];
export interface SyncCut {
  id: string;
  programSamples: SampleRange;
  track: string;
  sourceSamples: SampleRange;
  audioLeadSamples?: number;
  lockedByEditor?: boolean;
  speed?: number;
  toleranceSamples?: number;
  picture?: { track: string; sourceFrames: SampleRange };
  unsupported?: string;
}
export interface SyncPlan {
  version: 1;
  sampleRate: number;
  cuts: SyncCut[];
  searchSamples?: number;
  toleranceSamples?: number;
  videoFps?: [number, number];
  dropFrame?: boolean;
  startTimecode?: string;
}
export type SyncProblem =
  | "offset"
  | "wrong-track"
  | "ambiguous"
  | "silence"
  | "uncovered"
  | "missing-track"
  | "unsupported"
  | "picture-offset"
  | "wrong-camera"
  | "ambiguous-picture";
export interface SyncFinding {
  code: SyncProblem;
  status: "review" | "fail";
  startSample: number;
  endSample: number;
  matchedTrack?: string;
  offsetSamples?: number;
  peak?: number;
  margin?: number;
}
export interface CutAudit {
  id: string;
  programSamples: SampleRange;
  track: string;
  sourceSamples: SampleRange;
  lockedByEditor: boolean;
  audioLeadSamples: number;
  status: SyncStatus;
  toleranceSamples?: number;
  windows: number;
  passWindows: number;
  reviewWindows: number;
  failedWindows: number;
  findings: SyncFinding[];
  audioStatus?: SyncStatus;
  audioOffsetSamples?: number | null;
  audioMinusPictureSamples?: number | null;
  picture?: { track: string; status: SyncStatus; frames: number; offsetSamples: number | null };
}
export interface SyncReport extends Pick<SyncPlan, "videoFps" | "dropFrame" | "startTimecode"> {
  schema: "cutbridge.verify-sync.v1";
  status: SyncStatus;
  sampleRate: number;
  windowMs: 10;
  toleranceSamples: number;
  searchSamples: number;
  cuts: CutAudit[];
  uncovered: SampleRange[];
}
const scoreFloor = 0.5,
  marginFloor = 0.1;
const rounded = (x: number) => Math.round(x * 10000) / 10000;
const integer = (x: number) => Number.isSafeInteger(x) && x >= 0;
export function validRange(value: SampleRange) {
  return Array.isArray(value) && value.length === 2 && value.every(integer) && value[0] < value[1];
}
export function validateSyncPlan(plan: SyncPlan) {
  const rate = plan.sampleRate;
  if (
    plan.version !== 1 ||
    !integer(rate) ||
    rate < 8000 ||
    rate > 192000 ||
    !Array.isArray(plan.cuts) ||
    !plan.cuts.length ||
    plan.cuts.length > 100000
  )
    throw new Error("Expected a version 1 plan with a sample rate and at least one cut.");
  const tolerance = plan.toleranceSamples ?? Math.round(rate * 0.02);
  const radius = plan.searchSamples ?? Math.round(rate * 0.12);
  if (!integer(tolerance) || !integer(radius) || tolerance > radius || radius < 1 || radius > rate)
    throw new Error("Use a search range of up to one second that covers the tolerance.");
  if (plan.dropFrame !== undefined && typeof plan.dropFrame !== "boolean")
    throw new Error("Expected a boolean dropFrame setting.");
  if (plan.startTimecode !== undefined && (typeof plan.startTimecode !== "string" || !/^\d\d:\d\d:\d\d[:;]\d\d$/.test(plan.startTimecode)))
    throw new Error("Expected a start timecode in HH:MM:SS:FF format.");
  if (plan.videoFps && (!Array.isArray(plan.videoFps) || plan.videoFps.length !== 2 ||
      !plan.videoFps.every((n) => integer(n) && n > 0) || plan.videoFps[0] / plan.videoFps[1] < 1 ||
      plan.videoFps[0] / plan.videoFps[1] > 240))
    throw new Error("Expected videoFps [numerator, denominator].");
  const ids = new Set<string>();
  let previous = 0;
  for (const c of plan.cuts) {
    if (
      !c ||
      typeof c.id !== "string" ||
      !c.id.trim() ||
      ids.has(c.id) ||
      typeof c.track !== "string" ||
      !c.track.trim() ||
      !validRange(c.programSamples) ||
      !validRange(c.sourceSamples) ||
      !Number.isSafeInteger(c.audioLeadSamples ?? 0) ||
      (c.lockedByEditor !== undefined && typeof c.lockedByEditor !== "boolean") ||
      !integer(c.toleranceSamples ?? tolerance) ||
      (c.toleranceSamples ?? tolerance) > radius ||
      (c.picture && (!c.picture.track || !validRange(c.picture.sourceFrames)))
    )
      throw new Error("Invalid cut. Use unique IDs and non-negative half-open sample ranges.");
    if (c.programSamples[0] < previous) throw new Error("Overlapping cuts need a separate check per stem.");
    ids.add(c.id);
    previous = c.programSamples[1];
  }
  return { rate, radius, tolerance };
}

export function worstSyncStatus(a: SyncStatus, b: SyncStatus): SyncStatus {
  return a === "fail" || b === "fail" ? "fail" : a === "review" || b === "review" ? "review" : "pass";
}

export function addFinding(audit: CutAudit, issue: SyncFinding) {
  audit.status = worstSyncStatus(audit.status, issue.status);
  const last = audit.findings.at(-1);
  if (
    last &&
    last.endSample === issue.startSample &&
    last.code === issue.code &&
    last.offsetSamples === issue.offsetSamples &&
    last.matchedTrack === issue.matchedTrack
  ) {
    last.endSample = issue.endSample;
    if (last.margin !== undefined && issue.margin !== undefined)
      last.margin = Math.min(last.margin, issue.margin);
    if (last.peak !== undefined && issue.peak !== undefined) last.peak = Math.min(last.peak, issue.peak);
  } else audit.findings.push(issue);
}

interface Match {
  track: string;
  score: number;
  lag: number;
  runnerUp: number;
  uncertain: boolean;
}
function match(
  program: Pcm,
  start: number,
  n: number,
  tracks: Map<string, Pcm>,
  source: number,
  peaks: Map<string, Peak>,
  rate: number,
): Match | undefined {
  let best: Match | undefined;
  let competing = -1;
  for (const [track, ref] of tracks) {
    const peak = peaks.get(track);
    const lag = peak && peak.score >= scoreFloor ? peak.lag : 0;
    const atPeak = correlation(program, start, ref, source - lag, n);
    const aligned = lag ? correlation(program, start, ref, source, n) : atPeak;
    const score = Math.max(aligned, atPeak);
    const delay = aligned > atPeak ? 0 : lag;
    if (score <= -1 || silent(ref, source - delay, n)) continue;
    if (best && score <= best.score) {
      competing = Math.max(competing, score);
      continue;
    }
    if (best) competing = Math.max(competing, best.score);
    const secondLag = Math.abs(lag) >= rate / 1000 ? Math.min(atPeak, aligned) : -1;
    const repeated = peak && peak.score >= scoreFloor && peak.score - peak.runnerUp < marginFloor;
    best = { track, lag: delay, score, runnerUp: secondLag, uncertain: Boolean(repeated) };
  }
  if (best) {
    best.runnerUp = Math.max(competing, best.runnerUp);
    // Two loud, coherent mics can both explain the delivery. Do not infer mic identity from gain.
    if (competing >= 0.82) best.uncertain = true;
  }
  return best;
}

/** Pure PCM checker. Positive lead means the audio starts earlier relative to the picture,
 * so the reference expected at program sample t is sourceIn + (t - programIn) + lead.
 * All offsets in the audit are residuals after this intentional shift. */
export function verifySyncPcm(plan: SyncPlan, references: Record<string, Pcm>, program: Pcm): SyncReport {
  const { rate, radius, tolerance } = validateSyncPlan(plan);
  const tracks = new Map(Object.entries(references));
  const report: SyncReport = {
    schema: "cutbridge.verify-sync.v1",
    status: "pass",
    sampleRate: rate,
    videoFps: plan.videoFps,
    startTimecode: plan.startTimecode,
    dropFrame: plan.dropFrame,
    windowMs: 10,
    toleranceSamples: tolerance,
    searchSamples: radius,
    cuts: [],
    uncovered: [],
  };
  let cursor = 0;
  for (const cut of plan.cuts) {
    const [first, end] = cut.programSamples;
    const [srcIn, srcOut] = cut.sourceSamples;
    const lead = cut.audioLeadSamples ?? 0;
    const allowance = cut.toleranceSamples ?? tolerance;
    if (first > cursor) report.uncovered.push([cursor, first]);
    cursor = end;
    const audit: CutAudit = {
      id: cut.id,
      programSamples: cut.programSamples,
      sourceSamples: cut.sourceSamples,
      track: cut.track,
      audioLeadSamples: lead,
      lockedByEditor: cut.lockedByEditor ?? false,
      status: "pass",
      toleranceSamples: allowance,
      windows: 0,
      passWindows: 0,
      reviewWindows: 0,
      failedWindows: 0,
      findings: [],
    };
    report.cuts.push(audit);
    const measuredOffsets = new Set<number>();
    const expected = tracks.get(cut.track);
    const unsupported = cut.unsupported || (cut.speed ?? 1) !== 1 || end - first !== srcOut - srcIn;
    if (
      !expected ||
      unsupported ||
      end > program.length ||
      srcIn + lead < 0 ||
      srcOut + lead > expected.length
    ) {
      addFinding(audit, {
        code: !expected ? "missing-track" : unsupported ? "unsupported" : "uncovered",
        status: "review",
        startSample: first,
        endSample: end,
      });
    } else {
      for (let block = first; block < end; block += rate) {
        const until = Math.min(end, block + rate);
        const probe = Math.min(Math.round(rate * 0.08), until - block);
        const middle = block + Math.floor((until - block - probe) / 2);
        const sourceAt = (t: number) => srcIn + lead + (t - first);
        const peaks = findPeaks(program, middle, probe, tracks, sourceAt(middle), radius, rate);
        let fallback: Map<string, Peak> | undefined;
        let nextProbe = block;
        for (let w = 0; ; w++) {
          const start = block + Math.round((w * rate) / 100);
          if (start >= until) break;
          const stop = Math.min(until, block + Math.round(((w + 1) * rate) / 100));
          const n = stop - start;
          const bounds = { startSample: start, endSample: stop };
          audit.windows++;
          let issue: SyncFinding | undefined;
          if (n < rate / 500 || silent(program, start, n)) {
            issue = { ...bounds, code: n < rate / 500 ? "uncovered" : "silence", status: "review" };
          } else {
            let hit = match(program, start, n, tracks, sourceAt(start), peaks, rate);
            // A shift can begin inside a segment while its central probe stays correct.
            if (!hit || hit.score < scoreFloor || !peaks.size) {
              if (start >= nextProbe) {
                const span = Math.min(until - start, Math.round(rate * 0.04));
                fallback = findPeaks(program, start, span, tracks, sourceAt(start), radius, rate);
                nextProbe = start + span;
              }
              if (fallback) hit = match(program, start, n, tracks, sourceAt(start), fallback, rate);
            }
            // An off-grid ten-millisecond substitution can straddle two adjacent windows.
            // Inspect a half-step seam as well. It can establish a fault, never clear a review.
            if (hit && hit.score < 0.75 && n >= rate * 0.009 && stop + Math.floor(n / 2) <= end) {
              const seam = start + Math.floor(n / 2);
              const other = match(program, seam, n, tracks, sourceAt(seam), peaks, rate);
              if (
                other &&
                other.track !== cut.track &&
                !other.uncertain &&
                other.score > Math.max(0.7, hit.score) &&
                other.score - other.runnerUp >= marginFloor
              ) {
                hit = other;
                bounds.startSample = seam;
                bounds.endSample = seam + n;
              }
            }
            if (!hit || hit.score < scoreFloor || hit.uncertain || hit.score - hit.runnerUp < marginFloor) {
              issue = {
                ...bounds,
                code: "ambiguous",
                status: "review",
                ...(hit ? { peak: rounded(hit.score), margin: rounded(hit.score - hit.runnerUp) } : {}),
              };
            } else if (hit.track !== cut.track || Math.abs(hit.lag) > allowance) {
              issue = {
                ...bounds,
                status: "fail",
                code: hit.track !== cut.track ? "wrong-track" : "offset",
                matchedTrack: hit.track,
                offsetSamples: hit.lag,
                peak: rounded(hit.score),
                margin: rounded(hit.score - hit.runnerUp),
              };
            }
            if (hit && hit.track === cut.track && issue?.status !== "review") measuredOffsets.add(hit.lag);
          }
          if (!issue) audit.passWindows++;
          else {
            if (issue.status === "fail") audit.failedWindows++;
            else audit.reviewWindows++;
            addFinding(audit, issue);
          }
        }
      }
    }
    audit.audioStatus = audit.status;
    audit.audioOffsetSamples =
      measuredOffsets.size === 1 &&
      !audit.reviewWindows &&
      !audit.findings.some((item) => item.code === "wrong-track")
        ? [...measuredOffsets][0]!
        : null;
    if (cut.picture) {
      // Callers that only supplied PCM cannot certify the requested picture.
      addFinding(audit, { code: "ambiguous-picture", status: "review", startSample: first, endSample: end });
    }
    report.status = worstSyncStatus(report.status, audit.status);
  }
  if (program.length > cursor) report.uncovered.push([cursor, program.length]);
  if (report.uncovered.length) report.status = worstSyncStatus(report.status, "review");
  return report;
}

/** Derive a constant-speed edit list from a chosen stem or the primary video track.
 * Source IDs refer to the IR asset table. Curves, transitions and fades are never certified. */
export function syncPlanFromTimeline(ir: TimelineIR, sampleRate = 48000, trackId?: string): SyncPlan {
  const audio = ir.tracks.filter((t) => ["audio", "voiceover", "bgm"].includes(t.kind));
  if (!trackId && audio.length > 1) throw new Error("Choose trackId explicitly for a multi-track timeline.");
  const track = trackId
    ? ir.tracks.find((t) => t.id === trackId)
    : (audio[0] ?? ir.tracks.find((t) => t.kind === "video"));
  if (!track) throw new Error("Choose an existing timeline track.");
  const sample = (seconds: number) => Math.round(seconds * sampleRate);
  return {
    version: 1,
    sampleRate,
    videoFps: [ir.fps.num, ir.fps.den],
    dropFrame: ir.fps.dropFrame,
    startTimecode: ir.startTimecode,
    cuts: track.clips.map((clip) => ({
      id: clip.id,
      track: clip.assetId || clip.sourcePath || clip.id,
      programSamples: [sample(toSeconds(clip.timelineIn)), sample(toSeconds(clip.timelineOut))],
      sourceSamples: [sample(toSeconds(clip.sourceIn)), sample(toSeconds(clip.sourceOut))],
      lockedByEditor: Boolean(track.locked),
      speed: clip.speed,
      ...(clip.speedPoints?.length ||
      clip.audioFade ||
      clip.transitionIn ||
      clip.transitionOut ||
      !clip.enabled ||
      track.muted
        ? { unsupported: "mixed or transformed clip" }
        : {}),
    })),
  };
}
