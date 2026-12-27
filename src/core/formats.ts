/**
 * Unified format auto-detection, file I/O, parsing, serialization, and conversion pipeline.
 */
import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { mkdir, open, readFile, rmdir, unlink } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { EncryptedCapCutDraftError, isEncryptedCapCutContent } from "../adapters/capcut.js";
import { decodeTimeline, encodeTimeline, type SerializedOutput } from "./codecs.js";
export type { SerializedOutput } from "./codecs.js";
import {
  type FidelityReport,
  applyDowngradeMarkers,
  auditConversionFidelity,
} from "./fidelity.js";
import {
  type TimelineFormat,
  type TimelineIR,
  ensureTimelineReelNames,
  normalizeTimelineIR,
} from "./ir.js";
import { type FrameRate } from "./rational.js";
import { type RelinkMap, type RelinkResult, applyTimecodeOffset, relinkTimelineMedia } from "./relink.js";

export type FormatAlias = TimelineFormat | "fcpxmld" | "jianying" | "premiere" | "resolve" | "fcp" | "fcp7" | "shot-manifest";

/** Resolve user-friendly format aliases into canonical `TimelineFormat`. */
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
      throw new Error(
        `Unknown timeline format "${input}". Supported: capcut (jianying), fcpxml (resolve/fcp), xmeml (premiere/fcp7), otio, edl, manifest (shot-manifest), srt, vtt, ass.`
      );
  }
}

/** Infer a target `TimelineFormat` from an output file path extension (returns undefined if ambiguous). */
export function inferFormatFromOutputPath(outPath?: string): TimelineFormat | undefined {
  if (!outPath || !outPath.trim()) return undefined;
  const lower = outPath.trim().toLowerCase();
  const base = basename(lower);
  const ext = extname(lower);
  if (ext === ".fcpxml" || ext === ".fcpxmld") return "fcpxml";
  if (ext === ".xml") return "xmeml";
  if (ext === ".otio") return "otio";
  if (ext === ".edl") return "edl";
  if (ext === ".srt") return "srt";
  if (ext === ".vtt") return "vtt";
  if (ext === ".ass" || ext === ".ssa") return "ass";
  if (base === "draft_content.json" || base === "template.json" || base === "draft_info.json") {
    return "capcut";
  }
  if (lower.endsWith(".shot-manifest.json") || (ext === ".json" && base.includes("manifest"))) {
    return "manifest";
  }
  if (ext === ".json" && base.includes("draft")) {
    return "capcut";
  }
  return undefined;
}

/** Detect timeline format from raw content and optional file path. */
export function detectFormat(content: string, filePath?: string): TimelineFormat {
  const trimmed = content.replace(/^\uFEFF/, "").trim();
  const ext = filePath ? extname(filePath).toLowerCase() : "";
  const base = filePath ? basename(filePath).toLowerCase() : "";

  if (ext === ".fcpxml" || ext === ".fcpxmld") return "fcpxml";
  if (ext === ".otio") return "otio";
  if (ext === ".edl") return "edl";
  if (ext === ".srt") return "srt";
  if (ext === ".vtt") return "vtt";
  if (ext === ".ass" || ext === ".ssa") return "ass";
  if (base === "draft_content.json" || base === "template.json" || base === "draft_info.json") {
    return "capcut";
  }

  // Content sniffing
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
    `Could not auto-detect timeline format${filePath ? ` for "${filePath}"` : ""}. Pass --from <format> explicitly.`
  );
}

/** Parse raw timeline text into canonical `TimelineIR`. */
export function parseTimelineString(
  content: string,
  opts?: {
    format?: FormatAlias;
    filePath?: string;
    metaInfo?: string;
    name?: string;
    fallbackName?: string;
    fps?: FrameRate;
  }
): TimelineIR {
  const format = opts?.format
    ? normalizeFormat(opts.format)
    : detectFormat(content, opts?.filePath);

  return normalizeTimelineIR(ensureTimelineReelNames(decodeTimeline(content, format, opts)));
}

function readBundle(abs: string, name?: string) {
  const file = join(abs, "Info.fcpxml");
  if (!lstatSync(abs).isDirectory() || !lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("Choose a Final Cut bundle containing a regular Info.fcpxml file: " + abs);
  }
  const ir = parseTimelineString(readFileSync(file, "utf8"), { format: "fcpxml", name });
  function resource(path: string): string {
    if (!path || isAbsolute(path) || /^[a-z][\w+.-]*:/i.test(path)) return path;
    const local = decodeURIComponent(path).replace(/\\/g, "/");
    if (isAbsolute(local) || local.includes("\0") || local.split("/").includes("..") || /^[a-z]:/i.test(local))
      throw new Error("Relative media must stay inside the Final Cut bundle.");
    let entry = abs;
    for (const part of local.split("/")) {
      entry = join(entry, part);
      if (lstatSync(entry, { throwIfNoEntry: false })?.isSymbolicLink())
        throw new Error("A relative media link leaves the Final Cut bundle.");
    }
    return entry;
  }
  for (const asset of ir.assets) asset.path = resource(asset.path);
  for (const track of ir.tracks) for (const clip of track.clips) {
    if (clip.sourcePath) clip.sourcePath = resource(clip.sourcePath);
  }
  return { ir, resolvedFilePath: file };
}

/** Read and parse a timeline file OR CapCut/Jianying draft directory from disk. */
export function readTimelineFile(
  inputPath: string,
  opts?: { format?: FormatAlias; fps?: FrameRate; name?: string }
): { ir: TimelineIR; resolvedFilePath: string } {
  const abs = resolve(inputPath);
  if (!existsSync(abs)) {
    throw new Error(`Input path does not exist: ${abs}`);
  }

  const st = statSync(abs);
  if (st.isDirectory() && (extname(abs).toLowerCase() === ".fcpxmld" || opts?.format === "fcpxmld")) return readBundle(abs, opts?.name);
  if (basename(abs).toLowerCase() === "info.fcpxml" && extname(dirname(abs)).toLowerCase() === ".fcpxmld")
    return readBundle(dirname(abs), opts?.name);
  if (st.isDirectory()) {
    // CapCut / Jianying draft folder: prefer draft_content.json, gracefully fall back to template.json / draft_content.json.bak
    const candidates = ["draft_content.json", "draft_info.json", "template.json", "draft_content.json.bak"];
    const metaPath = join(abs, "draft_meta_info.json");
    const metaInfo = existsSync(metaPath) ? readFileSync(metaPath, "utf8") : undefined;

    let encryptedPath: string | null = null;
    for (const file of candidates) {
      const full = join(abs, file);
      if (!existsSync(full)) continue;
      const raw = readFileSync(full, "utf8");
      if (isEncryptedCapCutContent(raw)) {
        encryptedPath = encryptedPath ?? full;
        continue;
      }
      const ir = parseTimelineString(raw, {
        format: "capcut",
        filePath: full,
        metaInfo,
        name: opts?.name,
        fallbackName: basename(abs),
        fps: opts?.fps,
      });
      return { ir, resolvedFilePath: full };
    }

    if (encryptedPath) {
      throw new EncryptedCapCutDraftError(encryptedPath);
    }
    throw new Error(
      `Directory "${abs}" does not contain a readable CapCut/Jianying draft_content.json (or template.json).`
    );
  }

  const raw = readFileSync(abs, "utf8");
  const siblingMeta = join(dirname(abs), "draft_meta_info.json");
  const metaInfo =
    basename(abs).toLowerCase() === "draft_content.json" && existsSync(siblingMeta)
      ? readFileSync(siblingMeta, "utf8")
      : undefined;

  const ir = parseTimelineString(raw, {
    format: opts?.format,
    filePath: abs,
    metaInfo,
    name: opts?.name,
    fps: opts?.fps,
  });

  return { ir, resolvedFilePath: abs };
}

/** Serialize canonical `TimelineIR` to any supported target format. */
export function serializeTimeline(
  ir: TimelineIR,
  targetFormat: FormatAlias,
  opts?: { sourceTool?: string }
): SerializedOutput {
  const output = encodeTimeline(ir, normalizeFormat(targetFormat), { ...opts, bundle: targetFormat.toLowerCase() === "fcpxmld" });
  if (targetFormat.toLowerCase() === "fcpxmld") output.defaultExtension = ".fcpxmld";
  return output;
}

export interface ConvertOptions {
  to: FormatAlias;
  injectDowngradeMarkers?: boolean;
  relinkDir?: string;
  relinkMap?: RelinkMap;
  tcOffset?: string;
  tcOffsetTarget?: "source" | "timeline";
  checkMediaExists?: boolean;
  sourceTool?: string;
}

export interface ConvertResult {
  ir: TimelineIR;
  report: FidelityReport;
  output: SerializedOutput;
  relink?: RelinkResult;
}

/** End-to-end pure conversion: optional relink → optional TC offset → serialize → read-back audit → optional review markers. */
export function convertTimeline(sourceIr: TimelineIR, opts: ConvertOptions): ConvertResult {
  const targetFormat = normalizeFormat(opts.to);
  let working = sourceIr;
  let relink: RelinkResult | undefined;

  if (opts.relinkDir) {
    relink = relinkTimelineMedia(working, opts.relinkDir, opts.relinkMap);
    working = relink.ir;
  }

  if (opts.tcOffset) {
    working = applyTimecodeOffset(working, opts.tcOffset, opts.tcOffsetTarget ?? "source");
  }

  let output = serializeTimeline(working, opts.to, { sourceTool: opts.sourceTool });
  let report = auditConversionFidelity(working, targetFormat, {
    serialized: output.content,
    injectDowngradeMarkers: opts.injectDowngradeMarkers,
    checkMediaExists: opts.checkMediaExists ?? Boolean(opts.relinkDir),
  });

  if (report.generatedMarkers.length) {
    working = applyDowngradeMarkers(working, report);
    output = serializeTimeline(working, opts.to, { sourceTool: opts.sourceTool });
    // Audit the final bytes too. A review marker can itself be moved, recolored
    // or dropped by the destination format.
    const generated = report.generatedMarkers;
    report = auditConversionFidelity(working, targetFormat, {
      serialized: output.content,
      injectDowngradeMarkers: false,
      checkMediaExists: opts.checkMediaExists ?? Boolean(opts.relinkDir),
    });
    report.generatedMarkers = generated;
    report.summary.downgradedMarkersCount = generated.length;
  }
  return { ir: working, report, output, relink };
}

/** Reserve every path exclusively. If validation fails only remove files created by this call. */
export async function writeSerializedOutput(
  output: SerializedOutput,
  outPath: string,
  sidecars: Array<{ path: string; data: unknown }> = []
): Promise<string[]> {
  const abs = resolve(outPath);
  const draft = output.format === "capcut" && output.capcutBundle;
  const bundle = output.format === "fcpxml" &&
    (extname(abs).toLowerCase() === ".fcpxmld" || output.defaultExtension === ".fcpxmld");
  const directory = bundle || (draft && extname(abs).toLowerCase() !== ".json");
  const parent = directory ? abs : dirname(abs);
  const file = bundle ? join(abs, "Info.fcpxml") : directory ? join(abs, "draft_content.json") : abs;
  const files = new Map([[file, output.content]]);
  if (draft) files.set(join(parent, "draft_meta_info.json"), JSON.stringify(draft.draftMetaInfo, null, 2) + "\n");
  if (draft && files.size !== 2) throw new Error("Choose a separate draft content and metadata path.");
  for (const sidecar of sidecars) {
    const location = resolve(sidecar.path);
    if (files.has(location) || location === abs) throw new Error("Use separate output paths for each sidecar.");
    files.set(location, JSON.stringify(sidecar.data, null, 2) + "\n");
  }
  for (const path of [abs, ...files.keys()]) {
    if (lstatSync(path, { throwIfNoEntry: false })) throw new Error("Output already exists: " + path);
  }
  const created: string[] = [];
  await mkdir(dirname(abs), { recursive: true });
  if (directory) await mkdir(abs);
  try {
    for (const [path, bytes] of files) {
      await mkdir(dirname(path), { recursive: true });
      const handle = await open(path, "wx");
      created.push(path);
      try { await handle.writeFile(bytes, "utf8"); }
      finally { await handle.close(); }
      if ((await readFile(path, "utf8")) !== bytes) throw new Error("Written bytes differ: " + path);
    }
    // Use the actual disk reader, including draft metadata and bundle dispatch.
    if (bundle) readBundle(abs);
    else readTimelineFile(directory ? abs : file, { format: output.format });
    return created;
  } catch (error) {
    for (const path of created) await unlink(path).catch(() => {});
    if (directory) await rmdir(abs).catch(() => {});
    throw error;
  }
}
