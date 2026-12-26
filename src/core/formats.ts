/**
 * Unified format auto-detection, file I/O, parsing, serialization, and conversion pipeline.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import {
  type CapCutDraftBundle,
  EncryptedCapCutDraftError,
  isEncryptedCapCutContent,
  parseCapCutDraft,
  serializeCapCutDraft,
} from "../adapters/capcut.js";
import { parseEdl, serializeEdl } from "../adapters/edl.js";
import { parseFcpxml, serializeFcpxml } from "../adapters/fcpxml.js";
import { parseShotManifest, serializeShotManifest } from "../adapters/manifest.js";
import { parseOtio, serializeOtio } from "../adapters/otio.js";
import { parseSubtitles, serializeAss, serializeSrt, serializeVtt } from "../adapters/subtitles.js";
import { parseXmeml, serializeXmeml } from "../adapters/xmeml.js";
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
import { type RelinkResult, applyTimecodeOffset, relinkTimelineMedia } from "./relink.js";

export type FormatAlias = TimelineFormat | "jianying" | "premiere" | "resolve" | "fcp" | "fcp7" | "shot-manifest";

/** Resolve user-friendly format aliases into canonical `TimelineFormat`. */
export function normalizeFormat(input: string): TimelineFormat {
  const lower = input.trim().toLowerCase();
  switch (lower) {
    case "capcut":
    case "jianying":
    case "jy":
      return "capcut";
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
  if (ext === ".fcpxml") return "fcpxml";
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

  if (ext === ".fcpxml") return "fcpxml";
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

  let ir: TimelineIR;
  switch (format) {
    case "capcut":
      ir = parseCapCutDraft(content, {
        metaInfo: opts?.metaInfo,
        name: opts?.name,
        fallbackName: opts?.fallbackName,
        filePath: opts?.filePath,
      });
      break;
    case "fcpxml":
      ir = parseFcpxml(content, { name: opts?.name });
      break;
    case "xmeml":
      ir = parseXmeml(content, { name: opts?.name });
      break;
    case "otio":
      ir = parseOtio(content, { name: opts?.name });
      break;
    case "edl":
      ir = parseEdl(content, { fps: opts?.fps, name: opts?.name });
      break;
    case "manifest":
      ir = parseShotManifest(content, { name: opts?.name });
      break;
    case "srt":
    case "vtt":
    case "ass":
      ir = parseSubtitles(content, format, { name: opts?.name, fps: opts?.fps });
      break;
  }

  return normalizeTimelineIR(ensureTimelineReelNames(ir));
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

export interface SerializedOutput {
  format: TimelineFormat;
  /** Primary serialized file content (for CapCut, this is `draft_content.json`). */
  content: string;
  /** Optional CapCut bundle containing both `draft_content.json` and `draft_meta_info.json`. */
  capcutBundle?: CapCutDraftBundle;
  /** Suggested default file extension. */
  defaultExtension: string;
}

/** Serialize canonical `TimelineIR` to any supported target format. */
export function serializeTimeline(
  ir: TimelineIR,
  targetFormat: FormatAlias,
  opts?: { sourceTool?: string }
): SerializedOutput {
  const fmt = normalizeFormat(targetFormat);
  switch (fmt) {
    case "capcut": {
      const bundle = serializeCapCutDraft(ir);
      return {
        format: "capcut",
        content: `${JSON.stringify(bundle.draftContent, null, 2)}\n`,
        capcutBundle: bundle,
        defaultExtension: ".json",
      };
    }
    case "fcpxml":
      return { format: "fcpxml", content: serializeFcpxml(ir), defaultExtension: ".fcpxml" };
    case "xmeml":
      return { format: "xmeml", content: serializeXmeml(ir), defaultExtension: ".xml" };
    case "otio":
      return { format: "otio", content: serializeOtio(ir), defaultExtension: ".otio" };
    case "edl":
      return { format: "edl", content: serializeEdl(ir), defaultExtension: ".edl" };
    case "manifest":
      return {
        format: "manifest",
        content: serializeShotManifest(ir, { sourceTool: opts?.sourceTool }),
        defaultExtension: ".json",
      };
    case "srt":
      return { format: "srt", content: serializeSrt(ir), defaultExtension: ".srt" };
    case "vtt":
      return { format: "vtt", content: serializeVtt(ir), defaultExtension: ".vtt" };
    case "ass":
      return { format: "ass", content: serializeAss(ir), defaultExtension: ".ass" };
  }
}

export interface ConvertOptions {
  to: FormatAlias;
  injectDowngradeMarkers?: boolean;
  relinkDir?: string;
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

/** End-to-end pure conversion: optional relink → optional TC offset → Fidelity audit → downgrade markers → serialize. */
export function convertTimeline(sourceIr: TimelineIR, opts: ConvertOptions): ConvertResult {
  const targetFormat = normalizeFormat(opts.to);
  let working = sourceIr;
  let relink: RelinkResult | undefined;

  if (opts.relinkDir) {
    relink = relinkTimelineMedia(working, opts.relinkDir);
    working = relink.ir;
  }

  if (opts.tcOffset) {
    working = applyTimecodeOffset(working, opts.tcOffset, opts.tcOffsetTarget ?? "source");
  }

  const report = auditConversionFidelity(working, targetFormat, {
    checkMediaExists: opts.checkMediaExists ?? Boolean(opts.relinkDir),
  });

  if (opts.injectDowngradeMarkers !== false) {
    working = applyDowngradeMarkers(working, report);
  }

  const output = serializeTimeline(working, targetFormat, { sourceTool: opts.sourceTool });
  return { ir: working, report, output, relink };
}

/** Write serialized timeline output to disk (creates a full CapCut draft folder when target is `capcut` without `.json` suffix). */
export async function writeSerializedOutput(
  output: SerializedOutput,
  outPath: string
): Promise<string[]> {
  const abs = resolve(outPath);
  if (output.format === "capcut" && output.capcutBundle) {
    const isJsonFile = extname(abs).toLowerCase() === ".json";
    const draftDir = isJsonFile ? dirname(abs) : abs;
    const contentFile = isJsonFile ? abs : join(draftDir, "draft_content.json");
    const metaFile = join(draftDir, "draft_meta_info.json");
    await mkdir(draftDir, { recursive: true });
    await writeFile(contentFile, `${JSON.stringify(output.capcutBundle.draftContent, null, 2)}\n`, "utf8");
    await writeFile(metaFile, `${JSON.stringify(output.capcutBundle.draftMetaInfo, null, 2)}\n`, "utf8");
    return [contentFile, metaFile];
  }

  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, output.content, "utf8");
  return [abs];
}
