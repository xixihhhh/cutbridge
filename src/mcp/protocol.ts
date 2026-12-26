/**
 * Zero-dependency stdio MCP JSON-RPC 2.0 protocol layer (`cutbridge mcp`).
 *
 * Exposes 5 composable NLE timeline tools for AI video agents (Claude Code, Codex,
 * Cursor, OpenClaw, HotClip/ClipForge/Dramake pipelines):
 * 1. `inspect_timeline`
 * 2. `convert_timeline`
 * 3. `diff_timelines`
 * 4. `extract_subtitles`
 * 5. `scan_local_drafts`
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { serializeSrt, serializeVtt } from "../adapters/subtitles.js";
import { diffTimelines, renderDiffHtml } from "../core/diff.js";
import { auditConversionFidelity } from "../core/fidelity.js";
import {
  type FormatAlias,
  convertTimeline,
  normalizeFormat,
  parseTimelineString,
  readTimelineFile,
  writeSerializedOutput,
} from "../core/formats.js";
import { computeTimelineDuration, getSubtitleClips } from "../core/ir.js";
import { formatTimecode, frameRateToNumber, toSeconds } from "../core/rational.js";
import { scanLocalDrafts } from "../core/scanner.js";

export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const MCP_SERVER_VERSION = "0.1.0";

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const CUTBRIDGE_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "inspect_timeline",
    description:
      "Inspect any NLE timeline file or CapCut/Jianying draft folder (CapCut, FCPXML v1.10, Premiere xmeml, OTIO, CMX3600 EDL, shot-manifest.json v1.0, SRT/VTT). Returns tracks, clips, exact rational fps, markers, and optional Conversion Fidelity Health Report.",
    inputSchema: {
      type: "object",
      properties: {
        inputPath: {
          type: "string",
          description: "Path to a timeline file or CapCut/Jianying draft directory.",
        },
        content: {
          type: "string",
          description: "Optional raw timeline content string (alternative to inputPath).",
        },
        format: {
          type: "string",
          description: "Optional explicit input format (capcut, fcpxml, xmeml, otio, edl, manifest, srt, vtt).",
        },
        targetFormat: {
          type: "string",
          description: "Optional target format to audit conversion fidelity against (default: fcpxml).",
        },
        checkMediaExists: {
          type: "boolean",
          description: "Whether to verify referenced local media files exist on disk.",
        },
      },
    },
  },
  {
    name: "convert_timeline",
    description:
      "Convert a timeline bidirectionally between CapCut/Jianying, DaVinci Resolve/FCP FCPXML v1.10, Premiere Pro xmeml v4, OpenTimelineIO (.otio), CMX 3600 EDL, shot-manifest.json v1.0, and SRT/VTT. Runs Fidelity Doctor, injects [CutBridge] downgrade markers for proprietary effects, and supports media relinking & timecode offset fixes.",
    inputSchema: {
      type: "object",
      required: ["targetFormat"],
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut/Jianying draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw input timeline text (alternative to inputPath).",
        },
        sourceFormat: {
          type: "string",
          description: "Optional explicit input format.",
        },
        targetFormat: {
          type: "string",
          enum: ["capcut", "jianying", "fcpxml", "xmeml", "premiere", "otio", "edl", "manifest", "srt", "vtt"],
          description: "Target NLE format.",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write converted file (or CapCut draft folder). When omitted, returns serialized content inline.",
        },
        relinkDir: {
          type: "string",
          description: "Optional local directory to scan recursively and relink broken media paths by filename.",
        },
        tcOffset: {
          type: "string",
          description: "Optional timecode offset (e.g. +01:00:00:00 or -2.5s) applied to clip source ranges.",
        },
        injectDowngradeMarkers: {
          type: "boolean",
          description: "Inject named timecoded [CutBridge] downgrade markers for proprietary effects (default: true).",
        },
      },
    },
  },
  {
    name: "diff_timelines",
    description:
      "Run a semantic git-style diff between ANY two timelines (even across different formats, e.g. CapCut draft vs edited DaVinci Resolve FCPXML, or Agent v1 vs v2 shot-manifest.json). Detects clip additions, removals, trim shifts, speed changes, track moves, and subtitle text edits.",
    inputSchema: {
      type: "object",
      required: ["oldPath", "newPath"],
      properties: {
        oldPath: {
          type: "string",
          description: "Path to the base/old timeline file or CapCut draft directory.",
        },
        newPath: {
          type: "string",
          description: "Path to the revised/new timeline file or CapCut draft directory.",
        },
        htmlOutputPath: {
          type: "string",
          description: "Optional path to save a self-contained visual HTML Timeline Diff report.",
        },
      },
    },
  },
  {
    name: "extract_subtitles",
    description:
      "Extract subtitle/caption tracks from any timeline (CapCut draft, FCPXML, Premiere XML, OTIO, shot-manifest.json) into clean SRT or WebVTT format.",
    inputSchema: {
      type: "object",
      required: ["inputPath"],
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut draft folder.",
        },
        format: {
          type: "string",
          enum: ["srt", "vtt"],
          description: "Subtitle output format (default: srt).",
        },
        outputPath: {
          type: "string",
          description: "Optional output file path. When omitted, returns subtitle text inline.",
        },
      },
    },
  },
  {
    name: "scan_local_drafts",
    description:
      "Auto-discover local macOS/Windows CapCut and Jianying (剪映) Desktop draft folders, inspect their duration/fps/tracks, and detect whether draft_content.json is plaintext or encrypted (with template.json fallback detection).",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: {
          type: "string",
          description: "Optional custom directory to scan instead of default OS CapCut/Jianying draft locations.",
        },
      },
    },
  },
];

export async function executeCutBridgeTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case "inspect_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const format = typeof args.format === "string" ? (args.format as FormatAlias) : undefined;
      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string" ? args.targetFormat : "fcpxml"
      );
      const checkMediaExists = Boolean(args.checkMediaExists);

      const ir = inputPath
        ? readTimelineFile(inputPath, { format }).ir
        : content
          ? parseTimelineString(content, { format })
          : (() => {
              throw new Error("inspect_timeline requires either inputPath or content");
            })();

      const duration = computeTimelineDuration(ir);
      const report = auditConversionFidelity(ir, targetFormat, { checkMediaExists });

      return JSON.stringify(
        {
          name: ir.name,
          sourceFormat: ir.sourceFormat,
          fps: {
            num: ir.fps.num,
            den: ir.fps.den,
            decimal: Math.round(frameRateToNumber(ir.fps) * 1000) / 1000,
            dropFrame: Boolean(ir.fps.dropFrame),
          },
          resolution: `${ir.width}x${ir.height}`,
          durationSec: Math.round(toSeconds(duration) * 1000) / 1000,
          durationTimecode: formatTimecode(duration, ir.fps),
          assetCount: ir.assets.length,
          tracks: ir.tracks.map((t) => ({
            id: t.id,
            name: t.name,
            kind: t.kind,
            clipCount: t.clips.length,
          })),
          subtitleCount: getSubtitleClips(ir).length,
          markerCount: ir.markers.length,
          fidelityAudit: report,
        },
        null,
        2
      );
    }

    case "convert_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const sourceFormat =
        typeof args.sourceFormat === "string" ? (args.sourceFormat as FormatAlias) : undefined;
      const targetFormat =
        typeof args.targetFormat === "string" ? (args.targetFormat as FormatAlias) : undefined;
      if (!targetFormat) throw new Error("convert_timeline requires targetFormat");

      const sourceIr = inputPath
        ? readTimelineFile(inputPath, { format: sourceFormat }).ir
        : content
          ? parseTimelineString(content, { format: sourceFormat })
          : (() => {
              throw new Error("convert_timeline requires either inputPath or content");
            })();

      const result = convertTimeline(sourceIr, {
        to: targetFormat,
        relinkDir: typeof args.relinkDir === "string" ? args.relinkDir : undefined,
        tcOffset: typeof args.tcOffset === "string" ? args.tcOffset : undefined,
        injectDowngradeMarkers:
          typeof args.injectDowngradeMarkers === "boolean" ? args.injectDowngradeMarkers : true,
      });

      let writtenFiles: string[] | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenFiles = await writeSerializedOutput(result.output, args.outputPath);
      }

      return JSON.stringify(
        {
          sourceFormat: sourceIr.sourceFormat,
          targetFormat: result.output.format,
          writtenFiles,
          relink: result.relink
            ? {
                relinkedCount: result.relink.relinkedCount,
                unresolvedPaths: result.relink.unresolvedPaths,
              }
            : undefined,
          fidelityReport: result.report,
          ...(writtenFiles ? {} : { content: result.output.content }),
        },
        null,
        2
      );
    }

    case "diff_timelines": {
      const oldPath = typeof args.oldPath === "string" ? args.oldPath : "";
      const newPath = typeof args.newPath === "string" ? args.newPath : "";
      if (!oldPath || !newPath) {
        throw new Error("diff_timelines requires both oldPath and newPath");
      }
      const oldIr = readTimelineFile(oldPath).ir;
      const newIr = readTimelineFile(newPath).ir;
      const diff = diffTimelines(oldIr, newIr);

      let htmlWrittenPath: string | undefined;
      if (typeof args.htmlOutputPath === "string" && args.htmlOutputPath.trim()) {
        htmlWrittenPath = resolve(args.htmlOutputPath);
        await writeFile(htmlWrittenPath, renderDiffHtml(diff), "utf8");
      }

      return JSON.stringify(
        {
          oldSummary: diff.oldSummary,
          newSummary: diff.newSummary,
          durationDeltaSec: diff.durationDeltaSec,
          stats: diff.stats,
          changes: diff.changes,
          markerChanges: diff.markerChanges,
          ...(htmlWrittenPath ? { htmlOutputPath: htmlWrittenPath } : {}),
        },
        null,
        2
      );
    }

    case "extract_subtitles": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : "";
      if (!inputPath) throw new Error("extract_subtitles requires inputPath");
      const format = args.format === "vtt" ? "vtt" : "srt";
      const ir = readTimelineFile(inputPath).ir;
      const text = format === "vtt" ? serializeVtt(ir) : serializeSrt(ir);
      const count = getSubtitleClips(ir).length;

      let writtenPath: string | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenPath = resolve(args.outputPath);
        await writeFile(writtenPath, text, "utf8");
      }

      return JSON.stringify(
        {
          format,
          cueCount: count,
          ...(writtenPath ? { outputPath: writtenPath } : { content: text }),
        },
        null,
        2
      );
    }

    case "scan_local_drafts": {
      const rootDir = typeof args.rootDir === "string" && args.rootDir.trim() ? args.rootDir : undefined;
      const scan = scanLocalDrafts(rootDir);
      return JSON.stringify(scan, null, 2);
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

/** Pure MCP JSON-RPC 2.0 request dispatcher (returns null for notifications). */
export async function handleMcpMessage(
  msg: JsonRpcRequest,
  executor: (name: string, args: Record<string, unknown>) => Promise<string> = executeCutBridgeTool
): Promise<JsonRpcResponse | null> {
  const id = msg.id ?? null;
  const method = msg.method ?? "";

  // Notifications have no id and expect no response
  if (method.startsWith("notifications/") && msg.id === undefined) {
    return null;
  }

  switch (method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: {
            name: "cutbridge",
            version: MCP_SERVER_VERSION,
          },
        },
      };

    case "ping":
      return { jsonrpc: "2.0", id, result: {} };

    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: CUTBRIDGE_MCP_TOOLS },
      };

    case "tools/call": {
      const params = msg.params ?? {};
      const toolName = typeof params.name === "string" ? params.name : "";
      const toolArgs =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const text = await executor(toolName, toolArgs);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
            isError: false,
          },
        };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: `Error: ${err instanceof Error ? err.message : String(err)}`,
              },
            ],
            isError: true,
          },
        };
      }
    }

    default:
      if (msg.id === undefined) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
  }
}
