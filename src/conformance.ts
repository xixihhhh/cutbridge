/** Offline, release-pinned interchange corpus. Only the bundled inputs are ever read. */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMarkersCsv, serializeMarkersCsv } from "./adapters/markers-csv.js";
import { probeInput, type Finding, type Probe } from "./conformance-probes.js";
import { convertTimeline, parseTimelineString, writeSerializedOutput } from "./core/formats.js";
import {
  computeTimelineDuration, flattenTrackClips, getSubtitleClips, type TimelineIR, type TimelineMarker,
} from "./core/ir.js";
import {
  fromSeconds, parseFrameRateString, toFrames, toSeconds, type FrameRate,
} from "./core/rational.js";

const targets = ["otio", "fcpxml", "xmeml", "capcut", "manifest"] as const;
type Target = typeof targets[number];
const outputNames = {
  otio: "target.otio", fcpxml: "target.fcpxml", xmeml: "target.xml",
  capcut: "draft", manifest: "target.shot-manifest.json",
};
const root = fileURLToPath(new URL("../conformance/", import.meta.url));
const unverified = "Unverified in Commercial NLE";
const statuses = {
  pass: "Pass", degraded: "Degraded (Fix Markers)", rejected: "Rejected (Input Boundary)", fail: "Fail",
} as const;
type Status = keyof typeof statuses;
type Counts = Record<Status | "total", number>;
const counts = (): Counts => ({ total: 0, pass: 0, degraded: 0, rejected: 0, fail: 0 });
function add(count: Counts, status: Status) {
  count.total++;
  count[status]++;
}

const boundaries = {
  "invalid-json": [/^SyntaxError$/, "JSON requires finite numbers.", "JSON 数值必须是有限数。"],
  "unsafe-time": [/^Unsafe time value/, "Time exceeds safe integer precision.", "时间值超出安全整数精度。"],
  "invalid-time": [/^Cannot parse FCPXML time/, "A rational time needs a nonzero denominator.", "时间分母不能为零。"],
  "invalid-timecode": [/^Invalid SMPTE timecode/, "Timecode fields exceed the sequence clock.", "时码超出序列时基范围。"],
  "encrypted-draft": [/^Encrypted CapCut/, "Only plaintext drafts are readable.", "请提供明文草稿。"],
  "negative-time": [/^Negative shot time/, "An in-point precedes zero.", "入点早于零。"],
  "duplicate-id": [/^Duplicate shot ID/, "Shot IDs must be unique.", "每个镜头需要唯一编号。"],
  "missing-spine": [/^FCPXML <sequence> does not contain a <spine>/, "Sequence has no spine.", "序列缺少主故事线。"],
} as const;

interface Spec extends Probe {
  id: string;
  file: string;
  category: string;
  source: Target;
  title: { en: string; zh: string };
  rate: string;
  frames?: number;
  clips?: number;
  start?: string;
  reject?: keyof typeof boundaries;
}

interface Cell {
  target: Target;
  status: Status;
  readbackFrames: number | null;
  frameDelta: number | null;
  maxCutDelta: number | null;
  clips: number | null;
  startTimecode: string | null;
  warningCodes: string[];
  redCodes: string[];
  fixMarkers: number;
  embeddedMarkers: number;
  commercialNle: string;
  error?: string;
}

interface CaseResult extends Spec {
  sha256: string;
  command: string;
  status: Status;
  inputFrames: number | null;
  inputClips: number | null;
  inputBoundary?: { code: string; en: string; zh: string };
  candidates?: string[];
  sync?: ReturnType<typeof probeInput>["sync"];
  results: Cell[];
}

function emptyCell(target: Target, status: Status, code: string, error?: string): Cell {
  return { target, status, readbackFrames: null, frameDelta: null, maxCutDelta: null, clips: null,
    startTimecode: null, warningCodes: [code], redCodes: status === "fail" ? [code] : [],
    fixMarkers: 0, embeddedMarkers: 0, commercialNle: unverified, error };
}

function clockMismatch(a: FrameRate, b: FrameRate) {
  return a.num * b.den !== b.num * a.den || !!a.dropFrame !== !!b.dropFrame;
}

function snapshot(ir: TimelineIR, fps: FrameRate) {
  const cuts = flattenTrackClips(ir).map(({ track, clip }) => ({
    domain: ["voiceover", "bgm"].includes(track.kind) ? "audio" : track.kind,
    start: toFrames(clip.timelineIn, fps), end: toFrames(clip.timelineOut, fps),
  })).sort((a, b) => a.domain < b.domain ? -1 : a.domain > b.domain ? 1 : a.start - b.start || a.end - b.end);
  return { frames: toFrames(computeTimelineDuration(ir), fps), clips: cuts.length, cuts };
}

type Snapshot = ReturnType<typeof snapshot>;

/** Compare ordered intervals by domain. If the populations differ, there is no honest one-to-one delta. */
function cutDrift(a: Snapshot, b: Snapshot) {
  if (a.clips === 0 || a.clips !== b.clips || a.cuts.some((cut, i) => cut.domain !== b.cuts[i]!.domain)) return null;
  return a.cuts.reduce((max, cut, i) => {
    const out = b.cuts[i]!;
    return Math.max(max, Math.abs(cut.start - out.start), Math.abs(cut.end - out.end));
  }, 0);
}

function checkCaptions(input: TimelineIR, back: TimelineIR, findings: Finding[]) {
  const before = getSubtitleClips(input), after = getSubtitleClips(back);
  for (const [i, caption] of before.entries()) {
    const out = after[i];
    const seconds = toSeconds(caption.timelineIn);
    if (!out || caption.text !== out.text) {
      findings.push({ code: "caption-text-loss", red: true, seconds, note: "Check the full cue text and reading order." });
    } else if (caption.textStyle && Object.entries(caption.textStyle).some(([key, value]) =>
      value !== undefined && out.textStyle?.[key as keyof typeof out.textStyle] !== value)) {
      findings.push({ code: "caption-style-loss", seconds, note: "Restore language, speaker or styling at this cue." });
    }
  }
}

function checkStems(input: TimelineIR, back: TimelineIR, findings: Finding[]) {
  const stems = (ir: TimelineIR) => ir.tracks.filter(track =>
    ["audio", "bgm", "voiceover"].includes(track.kind) && track.clips.length);
  const before = stems(input), remaining = stems(back);
  if (before.length < 2) return;
  const sources = (track: typeof before[number]) => JSON.stringify(track.clips.map(c => c.sourcePath));
  for (const stem of before) {
    const index = remaining.findIndex(t => sources(t) === sources(stem));
    const out = index < 0 ? undefined : remaining.splice(index, 1)[0];
    if (!out) findings.push({ code: "stem-missing", red: true, note: "Restore isolated stem " + stem.name + "." });
    else if (out.kind !== stem.kind || out.name !== stem.name) {
      findings.push({ code: "stem-label-changed", note: "Verify channel names and roles against the original stems." });
    }
  }
}

function fixList(ir: TimelineIR, findings: Finding[]) {
  const markers = new Map<string, TimelineMarker>();
  for (const f of findings) {
    const time = fromSeconds(f.seconds ?? 0, ir.fps);
    const id = f.code + "-" + toFrames(time, ir.fps);
    if (markers.has(id) && !f.red) continue;
    markers.set(id, {
      id, time, name: "Fix · " + f.code, note: f.note, color: f.red ? "red" : "yellow",
      ...(f.end !== undefined && f.end > (f.seconds ?? 0)
        ? { duration: fromSeconds(f.end - (f.seconds ?? 0), ir.fps) } : {}),
    });
  }
  const csv = serializeMarkersCsv({ ...ir, markers: [...markers.values()] });
  const parsed = parseMarkersCsv(csv, ir.fps);
  if (parsed.length !== markers.size) throw new Error("Marker CSV did not survive read-back.");
  return { csv, count: parsed.length };
}

function readTarget(spec: Spec, input: TimelineIR, source: Snapshot, target: Target, initial: Finding[]) {
  const findings = [...initial];
  const { output, report } = convertTimeline(input, { to: target });
  const back = parseTimelineString(output.content, { format: target,
    metaInfo: output.capcutBundle && JSON.stringify(output.capcutBundle.draftMetaInfo) });
  const fps = parseFrameRateString(spec.rate);
  const actual = snapshot(back, fps);
  const frameDelta = actual.frames - spec.frames!;
  const maxCutDelta = cutDrift(source, actual);
  if (frameDelta) findings.push({ code: "duration-drift", red: true, note: "Check the final edit and trailing gaps." });
  if (maxCutDelta === null && source.clips > 0) findings.push({ code: "clip-layout-changed", red: true, note: "Check missing or reassigned clips." });
  else if (maxCutDelta) findings.push({ code: "cut-drift", red: true, note: "Compare edit points in source frames." });
  if (clockMismatch(back.fps, fps)) findings.push({ code: "timebase-changed", red: true, note: "Restore the source rate and DF setting." });
  checkCaptions(input, back, findings);
  checkStems(input, back, findings);
  for (const item of report.items) {
    if (item.level === "green") continue;
    const code = item.feature.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
    const clip = item.clipIds && flattenTrackClips(input).find(e => e.clip.id === item.clipIds![0])?.clip;
    findings.push({ code, red: item.level === "red", seconds: clip && toSeconds(clip.timelineIn),
      note: item.action || item.message });
  }
  for (const w of back.importWarnings ?? []) {
    if (w.preservedIn !== target) findings.push({ code: "readback-" + w.feature.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      red: w.severity === "red", note: w.message });
  }
  const fixes = fixList(input, findings);
  const codes = (items: Finding[]) => [...new Set(items.map(f => f.code))].sort();
  const redCodes = codes(findings.filter(f => f.red));
  const embeddedMarkers = back.markers.filter(m => report.generatedMarkers.some(g => g.name === m.name &&
    toFrames(g.time, fps) === toFrames(m.time, fps))).length;
  const cell: Cell = {
    target, status: redCodes.length ? "fail" : findings.length ? "degraded" : "pass",
    readbackFrames: actual.frames, frameDelta, maxCutDelta, clips: actual.clips,
    startTimecode: back.startTimecode ?? null, warningCodes: codes(findings), redCodes,
    fixMarkers: fixes.count, embeddedMarkers, commercialNle: unverified,
  };
  return { cell, output, csv: fixes.csv };
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const writeNew = (file: string, content: string) => writeFileSync(file, content, { flag: "wx" });

async function replay(spec: Spec, formats: Target[], directory?: string): Promise<CaseResult> {
  const raw = readFileSync(join(root, "corpus", spec.file), "utf8");
  const dir = directory && join(directory, spec.id);
  if (dir) {
    mkdirSync(dir);
    writeNew(join(dir, spec.file), raw);
  }
  const meta = {
    ...spec, sha256: createHash("sha256").update(raw).digest("hex"),
    command: "cutbridge conformance run --case " + spec.id + " --json",
  };
  let input: TimelineIR;
  try {
    input = parseTimelineString(raw, { format: spec.source });
  } catch (error) {
    const reason = spec.reject && boundaries[spec.reject];
    if (reason && spec.reject && reason[0].test(error instanceof SyntaxError ? error.name : message(error))) {
      return { ...meta, status: "rejected" as const, inputFrames: null, inputClips: null,
        inputBoundary: { code: spec.reject, en: reason[1], zh: reason[2] },
        results: formats.map(target => emptyCell(target, "rejected", spec.reject!)) };
    }
    return { ...meta, status: "fail" as const, inputFrames: null, inputClips: null,
      results: formats.map(target => emptyCell(target, "fail", "unexpected-rejection", message(error))) };
  }
  if (spec.reject) return { ...meta, status: "fail" as const, inputFrames: null, inputClips: null,
    results: formats.map(t => emptyCell(t, "fail", "unexpected-acceptance", "Unsafe or invalid input was accepted.")) };

  const fps = parseFrameRateString(spec.rate);
  const source = snapshot(input, fps);
  const { findings, candidates, sync } = probeInput(input, spec);
  if (source.frames !== spec.frames) findings.push({ code: "input-duration-drift", red: true,
    note: "Duration changed on import. Inspect transitions, nested edits and gaps." });
  if (source.clips !== spec.clips) findings.push({ code: "input-clip-count", red: true,
    note: "Compare imported clips to the original source." });
  if (clockMismatch(input.fps, fps) || (spec.start && input.startTimecode !== spec.start)) {
    findings.push({ code: "input-clock-changed", red: true, note: "Confirm source fps, clock and drop-frame mode." });
  }
  const results: Cell[] = [];
  for (const target of formats) {
    let measured;
    try {
      measured = readTarget(spec, input, source, target, findings);
    } catch (error) {
      results.push(emptyCell(target, "fail", "conversion-error", message(error)));
      continue;
    }
    if (dir) {
      await writeSerializedOutput(measured.output, join(dir, outputNames[target]));
      writeNew(join(dir, target + ".fixes.csv"), measured.csv);
    }
    results.push(measured.cell);
  }
  const status: Status = results.some(r => r.status === "fail") ? "fail" :
    results.some(r => r.status === "degraded") ? "degraded" : "pass";
  return { ...meta, status, inputFrames: source.frames, inputClips: source.clips, candidates, sync, results };
}

export async function runConformance(version: string, options: { id?: string; target?: string; output?: string } = {}) {
  const specs = JSON.parse(readFileSync(join(root, "index.json"), "utf8")) as Spec[];
  const seen = new Set<string>();
  for (const spec of specs) {
    if (!/^[a-z0-9][a-z0-9-]+$/.test(spec.id) || seen.has(spec.id) ||
        !/^[a-z0-9.-]+$/.test(spec.file) || !spec.file.startsWith(spec.id + ".") ||
        !targets.includes(spec.source) || (spec.reject ? !Object.hasOwn(boundaries, spec.reject) :
          !Number.isSafeInteger(spec.frames) || !Number.isSafeInteger(spec.clips))) {
      throw new Error("Invalid corpus entry " + spec.id);
    }
    seen.add(spec.id);
  }
  const selected = specs.filter(spec => options.id === undefined || spec.id === options.id);
  if (!selected.length) throw new Error("Unknown corpus case. Run without --case to list the samples.");
  const formats = targets.filter(target => options.target === undefined || target === options.target);
  if (!formats.length) throw new Error("Choose --to otio, fcpxml, xmeml, capcut or manifest.");
  const directory = options.output && resolve(options.output);
  if (directory) {
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
    if (!lstatSync(directory).isDirectory() || readdirSync(directory).length)
      throw new Error("Choose a new or empty output directory. Existing files are preserved.");
  }
  const summary = counts(), byCategory: Record<string, Counts> = {}, byTarget: Record<string, Counts> = {};
  const cases = [];
  let errors = 0;
  for (const spec of selected) {
    const row = await replay(spec, formats, directory);
    add(summary, row.status);
    add(byCategory[spec.category] ??= counts(), row.status);
    for (const cell of row.results) {
      add(byTarget[cell.target] ??= counts(), cell.status);
      if (cell.error) errors++;
    }
    cases.push(row);
  }
  const report = {
    schema: "cutbridge.conformance.v1", version, reader: "CutBridge", commercialNle: {
      "Premiere Pro": unverified, "DaVinci Resolve": unverified, "Final Cut Pro": unverified,
    },
    statuses, summary, byCategory, byTarget, errors, cases,
  };
  if (directory) writeNew(join(directory, "conformance-matrix.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

export function formatConformance(report: Awaited<ReturnType<typeof runConformance>>) {
  const line = (label: string, c: Counts) =>
    label.padEnd(16) + [c.total, c.pass, c.degraded, c.rejected, c.fail].map(n => String(n).padStart(9)).join("");
  return [
    "CutBridge " + report.version + " · offline read-back · " + unverified,
    Object.values(statuses).join(" / "),
    ...report.cases.map(row => [row.id, statuses[row.status], ...row.results.map(cell =>
      cell.target + "=" + cell.status + (cell.frameDelta === null ? "" : " Δ" + cell.frameDelta + "f") +
      (cell.fixMarkers ? " " + cell.fixMarkers + " fixes" : "") +
      (cell.warningCodes.length ? " [" + cell.warningCodes.join(",") + "]" : "") +
      (cell.error ? " " + cell.error : ""))].join("  ")),
    "\nCategory            Total     Pass Degraded Rejected     Fail",
    ...Object.entries(report.byCategory).map(([category, c]) => line(category, c)),
    line("Worst per case", report.summary),
    "\nTarget              Total     Pass Degraded Rejected     Fail",
    ...Object.entries(report.byTarget).map(([target, c]) => line(target, c)),
    "Run errors: " + report.errors + ". Use --strict to also exit 1 on measured failures.",
  ].join("\n") + "\n";
}
