/** The file pipeline and in-memory fidelity audit must exercise the same adapters. */
import {
  type CapCutDraftBundle,
  parseCapCutDraft,
  serializeCapCutDraft,
} from "../adapters/capcut.js";
import { parseEdl, serializeEdl } from "../adapters/edl.js";
import { parseFcpxml, serializeFcpxml } from "../adapters/fcpxml.js";
import { parseShotManifest, serializeShotManifest } from "../adapters/manifest.js";
import { parseOtio, serializeOtio } from "../adapters/otio.js";
import { parseSubtitles, serializeAss, serializeSrt, serializeVtt } from "../adapters/subtitles.js";
import { parseXmeml, serializeXmeml } from "../adapters/xmeml.js";
import type { TimelineFormat, TimelineIR } from "./ir.js";
import type { FrameRate } from "./rational.js";

export function decodeTimeline(
  content: string,
  format: TimelineFormat,
  opts?: { filePath?: string; metaInfo?: string; name?: string; fallbackName?: string; fps?: FrameRate }
): TimelineIR {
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

  return ir;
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
export function encodeTimeline(
  ir: TimelineIR,
  fmt: TimelineFormat,
  opts?: { sourceTool?: string; bundle?: boolean }
): SerializedOutput {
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
      return { format: "fcpxml", content: serializeFcpxml(ir, { bundle: opts?.bundle }), defaultExtension: ".fcpxml" };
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
