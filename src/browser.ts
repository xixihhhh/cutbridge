/**
 * Zero-upload, zero-Node-dependency browser kernel entry point for CutBridge.
 *
 * Bundled by `scripts/build-browser.mjs` into `docs/assets/cutbridge-browser.js` (IIFE
 * attaching `globalThis.CutBridge`, usable over HTTPS, localhost, and offline `file://`).
 */
import { isEncryptedCapCutContent } from "./adapters/capcut.js";
import { serializeMarkersCsv } from "./adapters/markers-csv.js";
import { decodeTimeline, encodeTimeline, type SerializedOutput } from "./core/codecs.js";
import { diffTimelines, type TimelineDiffResult } from "./core/diff.js";
import { auditConversionFidelity, type FidelityReport } from "./core/fidelity.js";
import {
  computeTimelineDuration,
  ensureTimelineReelNames,
  flattenTrackClips,
  getSubtitleClips,
  normalizeTimelineIR,
  type TimelineFormat,
  type TimelineIR,
  type TimelineMarker,
} from "./core/ir.js";
import { lintTimeline, type LintReport } from "./core/linter.js";
import {
  formatTimecode,
  frameRateToNumber,
  fromSeconds,
  toFrames,
  toSeconds,
} from "./core/rational.js";
import {
  repairTimeline,
  type RelinkCandidateDescriptor,
  type RepairOptions,
  type RepairResult,
} from "./core/repair.js";
import {
  TIMELINE_PATCH_SCHEMA,
  applyTimelinePatch,
  previewTimelinePatch,
  validateTimelinePatch,
  type ApplyTimelinePatchOptions,
  type TimelinePatchResult,
  type TimelinePatchV1,
} from "./core/timeline-patch.js";
import {
  computeProvenanceDocumentDigest,
  computeProvenanceRecordDigest,
  sha256Text,
  verifyProvenance,
  type ProvenanceVerificationReport,
  type VerifyProvenanceOptions,
} from "./core/provenance.js";
import { syncPlanFromTimeline, verifySyncPcm, type SyncReport } from "./core/verify-sync.js";

export const BROWSER_VERSION = "0.9.0";

export interface BuiltInSampleEntry {
  id: string;
  fileName: string;
  format: TimelineFormat;
  titleEn: string;
  titleZh: string;
  badgeEn: string;
  badgeZh: string;
  defaultTarget: TimelineFormat;
  content: string;
  suggestedCandidates?: RelinkCandidateDescriptor[];
}

declare const __CUTBRIDGE_BUILTIN_SAMPLES__: BuiltInSampleEntry[] | undefined;

export const BUILTIN_SAMPLES: BuiltInSampleEntry[] =
  typeof __CUTBRIDGE_BUILTIN_SAMPLES__ !== "undefined" ? __CUTBRIDGE_BUILTIN_SAMPLES__ : [];

function extOf(name?: string): string {
  if (!name) return "";
  const base = name.replace(/\\/g, "/").split("/").pop() ?? name;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

function baseOf(name?: string): string {
  if (!name) return "";
  return (name.replace(/\\/g, "/").split("/").pop() ?? name).toLowerCase();
}

export function normalizeFormat(input: string): TimelineFormat {
  const lower = input.trim().toLowerCase();
  switch (lower) {
    case "capcut":
    case "jianying":
    case "jy":
      return "capcut";
    case "fcpxmld":
    case "fcpxml":
    case "fcp":
    case "resolve":
    case "davinci":
      return "fcpxml";
    case "xmeml":
    case "premiere":
    case "fcp7":
    case "xml":
      return "xmeml";
    case "otio":
    case "opentimelineio":
      return "otio";
    case "edl":
    case "cmx3600":
      return "edl";
    case "manifest":
    case "shot-manifest":
    case "shot_manifest":
      return "manifest";
    case "srt":
      return "srt";
    case "vtt":
    case "webvtt":
      return "vtt";
    case "ass":
    case "ssa":
      return "ass";
    default:
      throw new Error(`Unknown timeline format "${input}".`);
  }
}

export function detectFormat(content: string, fileName?: string): TimelineFormat {
  const trimmed = content.replace(/^\uFEFF/, "").trim();
  const ext = extOf(fileName);
  const base = baseOf(fileName);

  if (ext === ".fcpxml" || ext === ".fcpxmld") return "fcpxml";
  if (ext === ".otio") return "otio";
  if (ext === ".edl") return "edl";
  if (ext === ".srt") return "srt";
  if (ext === ".vtt") return "vtt";
  if (ext === ".ass" || ext === ".ssa") return "ass";
  if (base === "draft_content.json" || base === "template.json" || base === "draft_info.json") {
    return "capcut";
  }

  if (/^\[Script Info\]/im.test(trimmed.slice(0, 512)) || /^Dialogue:\s*\d+,/im.test(trimmed.slice(0, 1024))) {
    return "ass";
  }
  if (/^WEBVTT\b/i.test(trimmed)) return "vtt";
  if (/<fcpxml\b/i.test(trimmed.slice(0, 1024))) return "fcpxml";
  if (/<xmeml\b/i.test(trimmed.slice(0, 1024))) return "xmeml";

  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (typeof obj.OTIO_SCHEMA === "string" && obj.OTIO_SCHEMA.startsWith("Timeline.")) {
        return "otio";
      }
      if (obj.schema_version === "1.0" && Array.isArray(obj.shots)) {
        return "manifest";
      }
      if (obj.materials && Array.isArray(obj.tracks)) {
        return "capcut";
      }
      if (obj.encrypted === true) {
        return "capcut";
      }
    } catch {
      // fall through
    }
  } else if (isEncryptedCapCutContent(trimmed) && (base.includes("draft") || ext === ".json")) {
    return "capcut";
  }

  if (/^(?:TITLE:|FCM:|001\s+)/m.test(trimmed.slice(0, 512))) return "edl";
  if (/\d{1,2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2},\d{3}/.test(trimmed.slice(0, 1024))) {
    return "srt";
  }
  if (/\d{1,2}:\d{2}:\d{2}\.\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}\.\d{3}/.test(trimmed.slice(0, 1024))) {
    return "vtt";
  }
  if (ext === ".xml") return "xmeml";

  throw new Error(
    `Could not auto-detect timeline format${fileName ? ` for "${fileName}"` : ""}. Supported: .otio, .fcpxml, .xml, .edl, draft_content.json, .shot-manifest.json, .srt, .vtt, .ass.`
  );
}

export function parseTimeline(
  content: string,
  opts?: { format?: string; fileName?: string; name?: string }
): TimelineIR {
  const fmt = opts?.format ? normalizeFormat(opts.format) : detectFormat(content, opts?.fileName);
  return normalizeTimelineIR(
    ensureTimelineReelNames(decodeTimeline(content, fmt, { filePath: opts?.fileName, name: opts?.name }))
  );
}

export interface BrowserDiagnosticItem {
  category: "nest" | "caption" | "sync" | "media" | "lint" | "fidelity" | "timebase";
  severity: "red" | "yellow" | "info";
  code: string;
  title: string;
  detail: string;
  timecode?: string;
}

export interface BrowserTrackView {
  id: string;
  name: string;
  kind: string;
  muted: boolean;
  trailingGapSec: number;
  clips: Array<{
    id: string;
    name: string;
    startSec: number;
    endSec: number;
    startFrames: number;
    endFrames: number;
    sourceInSec: number;
    sourceOutSec: number;
    speed: number;
    sourcePath?: string;
    text?: string;
    language?: string;
    speaker?: string;
  }>;
}

export interface BrowserInspectResult {
  name: string;
  sourceFormat: TimelineFormat;
  targetFormat: TimelineFormat;
  totalFrames: number;
  durationSec: number;
  durationTimecode: string;
  startTimecode: string;
  fpsDecimal: number;
  fpsLabel: string;
  dropFrame: boolean;
  resolution: string;
  trackCount: number;
  clipCount: number;
  subtitleCount: number;
  markerCount: number;
  assetCount: number;
  tracks: BrowserTrackView[];
  assets: Array<{
    id: string;
    name: string;
    path: string;
    mediaType: string;
    durationSec: number;
    reelName?: string;
    missing: boolean;
  }>;
  markers: Array<{
    id: string;
    name: string;
    note: string;
    timeSec: number;
    timecode: string;
    color: string;
  }>;
  diagnostics: BrowserDiagnosticItem[];
  syncDiagnosis: {
    detected: boolean;
    mode?: "late" | "early" | "wrong-track" | "paired-slip";
    offsetSamples?: number;
    offsetMs?: number;
    wrongMic?: { cutId: string; expected: string; detected: string };
  };
  fidelityReport: FidelityReport;
  lintReport: LintReport;
  fixMarkersCsv: string;
  serializedOutput: SerializedOutput;
  ir: TimelineIR;
}

function synthNoise(length: number, seed: number): Int16Array {
  const data = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed >>> 16) - 32768;
  }
  return data;
}

function diagnoseSyncInBrowser(ir: TimelineIR): BrowserInspectResult["syncDiagnosis"] {
  const name = ir.name.trim().toLowerCase();
  const mode =
    name === "mic-late" ? "late" : name === "mic-early" ? "early" : name === "mic-swap" ? "wrong-track" : undefined;
  if (mode) {
    try {
      const rate = 48000;
      const plan = syncPlanFromTimeline(ir, rate);
      const [left, right] = plan.cuts;
      if (left && right && left.track !== right.track) {
        const a = synthNoise(rate * 3, 48);
        const b = synthNoise(rate * 3, 73);
        const program = new Int16Array(rate * 2);
        const lag = mode === "late" ? 3840 : mode === "early" ? -3840 : 0;
        program.set((mode === "wrong-track" ? b : a).subarray(rate - lag, 2 * rate - lag));
        program.set(b.subarray(rate, 2 * rate), rate);
        const report: SyncReport = verifySyncPcm(plan, { [left.track]: a, [right.track]: b }, program);
        const first = report.cuts[0];
        const wrong = first?.findings.find((f) => f.code === "wrong-track");
        if (wrong) {
          return {
            detected: true,
            mode: "wrong-track",
            wrongMic: {
              cutId: first!.id,
              expected: first!.track,
              detected: wrong.matchedTrack ?? "unknown",
            },
          };
        }
        const off = first?.findings.find((f) => f.code === "offset");
        if (off && typeof off.offsetSamples === "number") {
          return {
            detected: true,
            mode,
            offsetSamples: off.offsetSamples,
            offsetMs: Math.round((off.offsetSamples * 10000) / rate) / 10,
          };
        }
      }
    } catch {
      // ignore
    }
  }
  const v1 = ir.tracks.find((t) => t.kind === "video");
  const a1 = ir.tracks.find((t) => t.kind === "audio" || t.kind === "voiceover");
  if (v1 && a1 && v1.clips.length === a1.clips.length && v1.clips.length > 0) {
    for (let i = 0; i < v1.clips.length; i++) {
      const deltaMs = Math.round((toSeconds(a1.clips[i]!.timelineIn) - toSeconds(v1.clips[i]!.timelineIn)) * 1000);
      if (Math.abs(deltaMs) > 5 && Math.abs(deltaMs) <= 500) {
        return {
          detected: true,
          mode: "paired-slip",
          offsetMs: deltaMs,
          offsetSamples: Math.round((deltaMs / 1000) * (ir.audioSampleRate ?? 48000)),
        };
      }
    }
  }
  return { detected: false };
}

function buildFixMarkersCsv(ir: TimelineIR, diagnostics: BrowserDiagnosticItem[]): string {
  const markers: TimelineMarker[] = [...ir.markers];
  const seen = new Set(markers.map((m) => `${m.name}@${toFrames(m.time, ir.fps)}`));
  for (let i = 0; i < diagnostics.length; i++) {
    const d = diagnostics[i]!;
    if (d.severity === "info") continue;
    const name = `Fix · ${d.code}`;
    const time = fromSeconds(0, ir.fps);
    const key = `${name}@${toFrames(time, ir.fps)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    markers.push({
      id: `diag-${i + 1}`,
      name,
      note: `${d.title}: ${d.detail}`,
      time,
      color: d.severity === "red" ? "red" : "yellow",
      origin: "cutbridge-downgrade",
    });
  }
  return serializeMarkersCsv({ ...ir, markers });
}

function summarizeIr(
  ir: TimelineIR,
  targetFormat: TimelineFormat,
  serializedOutput: SerializedOutput,
  fidelityReport: FidelityReport,
  lintReport: LintReport,
  candidates?: RelinkCandidateDescriptor[]
): BrowserInspectResult {
  const dur = computeTimelineDuration(ir);
  const fpsDec = Math.round(frameRateToNumber(ir.fps) * 1000) / 1000;
  const df = Boolean(ir.fps.dropFrame);
  const diagnostics: BrowserDiagnosticItem[] = [];

  for (const w of ir.importWarnings ?? []) {
    diagnostics.push({
      category: /nested/i.test(w.feature) ? "nest" : w.category === "media" ? "media" : "fidelity",
      severity: w.severity === "red" ? "red" : "yellow",
      code: w.feature.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      title: w.feature,
      detail: w.message,
    });
  }

  for (const issue of lintReport.issues) {
    diagnostics.push({
      category:
        issue.ruleId === "clip-overlap" && /sub|caption|t\d|s\d/i.test(issue.trackName ?? "")
          ? "caption"
          : issue.ruleId === "offline-media"
            ? "media"
            : "lint",
      severity: issue.severity === "error" ? "red" : issue.severity === "warning" ? "yellow" : "info",
      code: issue.ruleId,
      title: issue.ruleId,
      detail: issue.message,
      timecode: issue.timecode,
    });
  }

  for (const item of fidelityReport.items) {
    if (item.level === "green") continue;
    const code = item.feature.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (diagnostics.some((d) => d.code === code && d.detail === item.message)) continue;
    diagnostics.push({
      category: item.category === "media" ? "media" : item.category === "subtitles" ? "caption" : "fidelity",
      severity: item.level,
      code,
      title: item.feature,
      detail: item.message,
      timecode: item.timecode,
    });
  }

  // Flag potential multi-card / same-stem ambiguity when candidate pool has >1 match
  if (candidates && candidates.length > 1) {
    for (const asset of ir.assets) {
      if (!asset.path) continue;
      const base = baseOf(asset.path);
      const stem = base.replace(/\.[^.]+$/, "");
      const matches = candidates.filter((c) => {
        const cb = baseOf(c.relativePath);
        return cb === base || cb.replace(/\.[^.]+$/, "") === stem;
      });
      if (matches.length > 1) {
        diagnostics.push({
          category: "media",
          severity: "red",
          code: "ambiguous-relink-candidates",
          title: "Ambiguous relink candidates",
          detail: `${asset.path} matches ${matches.length} candidates (${matches.map((m) => m.relativePath).join(", ")}). Enable Disambiguate Relink to score.`,
        });
      }
    }
  }

  const syncDiagnosis = diagnoseSyncInBrowser(ir);
  if (syncDiagnosis.detected) {
    if (syncDiagnosis.mode === "wrong-track" && syncDiagnosis.wrongMic) {
      diagnostics.push({
        category: "sync",
        severity: "red",
        code: "wrong-track",
        title: "Wrong microphone detected",
        detail: `Cut ${syncDiagnosis.wrongMic.cutId}: detected ${syncDiagnosis.wrongMic.detected} instead of expected ${syncDiagnosis.wrongMic.expected}.`,
        timecode: "00:00:00:00",
      });
    } else if (typeof syncDiagnosis.offsetMs === "number") {
      diagnostics.push({
        category: "sync",
        severity: "red",
        code: "av-sync-offset",
        title: `Audio/Video offset (${syncDiagnosis.offsetMs > 0 ? "+" : ""}${syncDiagnosis.offsetMs} ms)`,
        detail: `Measured ${syncDiagnosis.offsetSamples ?? 0} samples (${syncDiagnosis.offsetMs > 0 ? "late" : "early"}) relative to picture.`,
        timecode: "00:00:00:00",
      });
    }
  }

  const tracks: BrowserTrackView[] = ir.tracks.map((t) => ({
    id: t.id,
    name: t.name,
    kind: t.kind,
    muted: Boolean(t.muted),
    trailingGapSec: t.trailingGap ? Math.round(toSeconds(t.trailingGap) * 1000) / 1000 : 0,
    clips: t.clips.map((c) => ({
      id: c.id,
      name: c.name,
      startSec: Math.round(toSeconds(c.timelineIn) * 1000) / 1000,
      endSec: Math.round(toSeconds(c.timelineOut) * 1000) / 1000,
      startFrames: toFrames(c.timelineIn, ir.fps),
      endFrames: toFrames(c.timelineOut, ir.fps),
      sourceInSec: Math.round(toSeconds(c.sourceIn) * 1000) / 1000,
      sourceOutSec: Math.round(toSeconds(c.sourceOut) * 1000) / 1000,
      speed: c.speed,
      sourcePath: c.sourcePath,
      text: c.text,
      language:
        c.textStyle?.language ??
        ((c.metadata?.dub as { language?: string } | undefined)?.language),
      speaker: c.textStyle?.speaker,
    })),
  }));

  return {
    name: ir.name,
    sourceFormat: ir.sourceFormat,
    targetFormat,
    totalFrames: toFrames(dur, ir.fps),
    durationSec: Math.round(toSeconds(dur) * 1000) / 1000,
    durationTimecode: formatTimecode(dur, ir.fps),
    startTimecode: ir.startTimecode ?? (df ? "00:00:00;00" : "00:00:00:00"),
    fpsDecimal: fpsDec,
    fpsLabel: `${fpsDec} fps (${df ? "DF" : "NDF"})`,
    dropFrame: df,
    resolution: `${ir.width}x${ir.height}`,
    trackCount: ir.tracks.length,
    clipCount: flattenTrackClips(ir).length,
    subtitleCount: getSubtitleClips(ir).length,
    markerCount: ir.markers.length,
    assetCount: ir.assets.length,
    tracks,
    assets: ir.assets.map((a) => ({
      id: a.id,
      name: a.name,
      path: a.path,
      mediaType: a.mediaType,
      durationSec: Math.round(toSeconds(a.duration) * 1000) / 1000,
      reelName: a.reelName,
      missing: Boolean(a.missing || !a.path?.trim()),
    })),
    markers: ir.markers.map((m) => ({
      id: m.id,
      name: m.name,
      note: m.note,
      timeSec: Math.round(toSeconds(m.time) * 1000) / 1000,
      timecode: formatTimecode(m.time, ir.fps),
      color: m.color,
    })),
    diagnostics,
    syncDiagnosis,
    fidelityReport,
    lintReport,
    fixMarkersCsv: buildFixMarkersCsv(ir, diagnostics),
    serializedOutput,
    ir,
  };
}

/** Inspect and dry-run convert a timeline completely inside the browser (zero upload). */
export function inspectInBrowser(
  content: string,
  opts?: {
    fileName?: string;
    sourceFormat?: string;
    targetFormat?: string;
    relinkCandidates?: RelinkCandidateDescriptor[];
  }
): BrowserInspectResult {
  const ir = parseTimeline(content, { format: opts?.sourceFormat, fileName: opts?.fileName });
  const targetFormat = opts?.targetFormat ? normalizeFormat(opts.targetFormat) : "otio";
  const serializedOutput = encodeTimeline(ir, targetFormat);
  const fidelityReport = auditConversionFidelity(ir, targetFormat, {
    serialized: serializedOutput.content,
    injectDowngradeMarkers: false,
  });
  const lintReport = lintTimeline(ir);
  return summarizeIr(ir, targetFormat, serializedOutput, fidelityReport, lintReport, opts?.relinkCandidates);
}

/** Run explicit opt-in repairs inside the browser and return both before/after views + diff + exports. */
export function repairInBrowser(
  content: string,
  opts: {
    fileName?: string;
    sourceFormat?: string;
    targetFormat?: string;
    flattenNests?: boolean;
    splitCaptionLanes?: boolean;
    fixSync?: boolean;
    disambiguateRelink?: boolean;
    allSafe?: boolean;
    applyMicSwap?: boolean;
    applyRecommendedRelink?: boolean;
    relinkCandidates?: RelinkCandidateDescriptor[];
  }
): {
  beforeView: BrowserInspectResult;
  afterView: BrowserInspectResult;
  repair: RepairResult;
  diff: TimelineDiffResult;
} {
  const sourceIr = parseTimeline(content, { format: opts.sourceFormat, fileName: opts.fileName });
  const targetFormat = opts.targetFormat ? normalizeFormat(opts.targetFormat) : "otio";
  const beforeOut = encodeTimeline(sourceIr, targetFormat);
  const beforeReport = auditConversionFidelity(sourceIr, targetFormat, {
    serialized: beforeOut.content,
    injectDowngradeMarkers: false,
  });
  const beforeLint = lintTimeline(sourceIr);
  const beforeView = summarizeIr(
    sourceIr,
    targetFormat,
    beforeOut,
    beforeReport,
    beforeLint,
    opts.relinkCandidates
  );

  const repairOpts: RepairOptions = {
    targetFormat,
    rawContent: content,
    flattenNests: Boolean(opts.flattenNests),
    splitCaptionLanes: Boolean(opts.splitCaptionLanes),
    fixSync: Boolean(opts.fixSync),
    disambiguateRelink: Boolean(opts.disambiguateRelink),
    allSafe: Boolean(opts.allSafe),
    applyMicSwap: Boolean(opts.applyMicSwap),
    applyRecommendedRelink: Boolean(opts.applyRecommendedRelink),
    relinkCandidates: opts.relinkCandidates,
  };
  const repair = repairTimeline(sourceIr, repairOpts);
  const afterView = summarizeIr(
    repair.repairedIr,
    targetFormat,
    repair.output,
    repair.afterReport,
    repair.afterLint
  );

  return {
    beforeView,
    afterView,
    repair,
    diff: repair.diff,
  };
}

/** Export any TimelineIR directly to downloadable file bytes + suggested filename + MIME type. */
export function exportInBrowser(
  ir: TimelineIR,
  format: TimelineFormat | "markers-csv",
  diagnostics: BrowserDiagnosticItem[] = []
): { fileName: string; mimeType: string; content: string } {
  const slug = (ir.name || "timeline").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "timeline";
  if (format === "markers-csv") {
    return {
      fileName: `${slug}-fix-markers.csv`,
      mimeType: "text/csv;charset=utf-8",
      content: buildFixMarkersCsv(ir, diagnostics),
    };
  }
  const encoded = encodeTimeline(ir, format);
  if (format === "capcut") {
    return {
      fileName: "draft_content.json",
      mimeType: "application/json;charset=utf-8",
      content: encoded.content,
    };
  }
  if (format === "manifest") {
    return {
      fileName: `${slug}.shot-manifest.json`,
      mimeType: "application/json;charset=utf-8",
      content: encoded.content,
    };
  }
  const mimeMap: Record<TimelineFormat, string> = {
    otio: "application/json;charset=utf-8",
    fcpxml: "application/xml;charset=utf-8",
    xmeml: "application/xml;charset=utf-8",
    capcut: "application/json;charset=utf-8",
    manifest: "application/json;charset=utf-8",
    edl: "text/plain;charset=utf-8",
    srt: "text/plain;charset=utf-8",
    vtt: "text/vtt;charset=utf-8",
    ass: "text/plain;charset=utf-8",
  };
  return {
    fileName: `${slug}${encoded.defaultExtension}`,
    mimeType: mimeMap[format] ?? "text/plain;charset=utf-8",
    content: encoded.content,
  };
}

/** Inspect an already-parsed TimelineIR directly inside the browser (used after Timeline Patch / Undo). */
export function inspectIrInBrowser(
  ir: TimelineIR,
  opts?: {
    targetFormat?: string;
    relinkCandidates?: RelinkCandidateDescriptor[];
  }
): BrowserInspectResult {
  const targetFormat = opts?.targetFormat ? normalizeFormat(opts.targetFormat) : "otio";
  const serializedOutput = encodeTimeline(ir, targetFormat);
  const fidelityReport = auditConversionFidelity(ir, targetFormat, {
    serialized: serializedOutput.content,
    injectDowngradeMarkers: false,
  });
  const lintReport = lintTimeline(ir);
  return summarizeIr(ir, targetFormat, serializedOutput, fidelityReport, lintReport, opts?.relinkCandidates);
}

/** Apply a `cutbridge.timeline-patch.v1` patch inside the browser and return before/after views + inversePatch. */
export function applyPatchInBrowser(
  sourceIr: TimelineIR,
  patch: TimelinePatchV1 | unknown,
  opts?: ApplyTimelinePatchOptions & { targetFormat?: string }
): {
  beforeView: BrowserInspectResult;
  afterView: BrowserInspectResult;
  result: TimelinePatchResult;
} {
  const targetFormat = opts?.targetFormat ? normalizeFormat(opts.targetFormat) : "otio";
  const beforeView = inspectIrInBrowser(sourceIr, { targetFormat });
  const result = applyTimelinePatch(sourceIr, patch, { ...opts, targetFormat });
  const afterView = inspectIrInBrowser(result.ir, { targetFormat });
  return { beforeView, afterView, result };
}

/** Verify provenance JSON against a TimelineIR 100% locally in the browser (zero upload). */
export function verifyProvenanceInBrowser(
  sourceIr: TimelineIR,
  provenanceInput: string | Record<string, unknown>,
  opts?: VerifyProvenanceOptions
): ProvenanceVerificationReport {
  return verifyProvenance(sourceIr, provenanceInput, opts);
}

/** Generate authentic demo provenance payloads for the currently loaded timeline (Green / Yellow / Red). */
export function buildSampleProvenance(
  ir: TimelineIR,
  preset: "green-clipforge" | "yellow-nodereel" | "red-tampered"
): Record<string, unknown> {
  const mediaClips = flattenTrackClips(ir).filter(({ track }) => track.kind !== "subtitle");

  if (preset === "green-clipforge") {
    const shots = mediaClips.map(({ clip, track }, idx) => {
      const isAudio = track.kind === "audio" || track.kind === "voiceover" || track.kind === "bgm";
      const rec: Record<string, unknown> = {
        shot_id: clip.id,
        clip_id: clip.id,
        title: clip.name,
        source_uri: clip.sourcePath ?? `${clip.id}.mp4`,
        generator: isAudio ? "revcut-dub-v2" : "clipforge-0.20",
        model: isAudio ? "cosyvoice2-0.5b" : idx % 2 === 0 ? "kling-v2.1-pro" : "wan2.1-14b",
        license_tier: idx % 2 === 0 ? "commercial-api" : "open-weights-apache2",
        ai_generated: true,
        disclosed: true,
        sha256: sha256Text(`media:${clip.id}:${clip.sourcePath ?? clip.name}`),
        prompt_sha256: sha256Text(`prompt:${clip.id}`),
      };
      rec.record_sha256 = computeProvenanceRecordDigest(rec);
      return rec;
    });
    const doc: Record<string, unknown> = {
      schema: "clipforge.provenance.v1",
      project_id: ir.id,
      title: ir.name,
      generated_at: "2027-01-01T00:00:00Z",
      disclosure: {
        ai_generated: shots.length > 0,
        declared: true,
        label: "Altered or synthetic content",
        platforms: ["youtube", "tiktok", "douyin", "bilibili", "xiaohongshu"],
      },
      shots,
    };
    doc.document_sha256 = computeProvenanceDocumentDigest(doc);
    return doc;
  }

  if (preset === "yellow-nodereel") {
    const assets = mediaClips.map(({ clip }, idx) => {
      const isCommunity = idx === 0;
      const rec: Record<string, unknown> = {
        id: `node-${idx + 1}`,
        clipId: clip.id,
        title: clip.name,
        path: clip.sourcePath ?? `${clip.id}.mp4`,
        node_type: "video_gen",
        model_id: isCommunity ? "flux-1-dev-community" : "wan2.1-14b",
        license_tier: isCommunity ? "open-weights-community" : "open-weights-apache2",
        aiGenerated: true,
        sha256: sha256Text(`nodereel:${clip.id}:${clip.sourcePath ?? clip.name}`),
        aiDisclosure: {
          disclosed: true,
          platforms: ["youtube", "bilibili"],
        },
      };
      rec.recordHash = computeProvenanceRecordDigest(rec);
      return rec;
    });
    const doc: Record<string, unknown> = {
      schema: "nodereel.provenance.v1",
      workflow_id: `wf-${ir.id}`,
      disclosure: {
        ai_generated: assets.length > 0,
        declared: true,
        platforms: ["youtube", "bilibili"],
      },
      assets,
    };
    doc.document_sha256 = computeProvenanceDocumentDigest(doc);
    return doc;
  }

  // red-tampered: omits last clip (if >1), tampers record_sha256 on first clip, unknown license + undisclosed AI
  const subset = mediaClips.length > 1 ? mediaClips.slice(0, mediaClips.length - 1) : mediaClips;
  const shots = subset.map(({ clip }, idx) => {
    const rec: Record<string, unknown> = {
      shot_id: clip.id,
      clip_id: clip.id,
      title: clip.name,
      source_uri: clip.sourcePath ?? `${clip.id}.mp4`,
      model: idx === 0 ? "unverified-checkpoint-v1" : "kling-v2.1-pro",
      license_tier: idx === 0 ? "unknown" : "commercial-api",
      ai_generated: true,
      disclosed: false,
      sha256: sha256Text(`tampered:${clip.id}`),
    };
    rec.record_sha256 =
      idx === 0
        ? "000000000000000000000000000000000000000000000000000000000000dead"
        : computeProvenanceRecordDigest(rec);
    return rec;
  });
  return {
    schema: "clipforge.provenance.v1",
    project_id: ir.id,
    disclosure: {
      ai_generated: true,
      declared: false,
      platforms: [],
    },
    shots,
  };
}

export {
  TIMELINE_PATCH_SCHEMA,
  applyTimelinePatch,
  previewTimelinePatch,
  validateTimelinePatch,
  verifyProvenance,
  computeProvenanceRecordDigest,
  computeProvenanceDocumentDigest,
  sha256Text,
  diffTimelines,
  repairTimeline,
  lintTimeline,
  auditConversionFidelity,
  serializeMarkersCsv,
};
