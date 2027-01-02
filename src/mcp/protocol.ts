/**
 * Zero-dependency stdio MCP JSON-RPC 2.0 protocol layer (`cutbridge mcp`).
 *
 * Exposes 16 composable NLE timeline tools for AI video agents (Claude Code, Codex,
 * Cursor, OpenClaw, HotClip/ClipForge/Dramake/RevCut/NodeReel pipelines):
 * 1. `inspect_timeline`
 * 2. `convert_timeline`
 * 3. `diff_timelines`
 * 4. `extract_subtitles`
 * 5. `scan_local_drafts`
 * 6. `lint_timeline`
 * 7. `transform_timeline`
 * 8. `concat_timelines`
 * 9. `inject_subtitles`
 * 10. `conform_timeline`
 * 11. `ripple_timeline`
 * 12. `verify_sync`
 * 13. `repair_timeline`
 * 14. `preview_timeline_patch`
 * 15. `apply_timeline_patch`
 * 16. `verify_provenance`
 */
import { readFileSync } from "node:fs";
import { collectRelinkCandidatesFromDir, relinkSummary, type RelinkMap } from "../core/relink.js";
import { repairTimeline, type RelinkCandidateDescriptor } from "../core/repair.js";
import { applyTimelinePatch, previewTimelinePatch } from "../core/timeline-patch.js";
import { verifyProvenance } from "../core/provenance.js";
import { collectLocalMediaHashes } from "../core/provenance-fs.js";
import type { SyncReport } from "../core/verify-sync.js";
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { diagnoseMedia, inspectMediaFile } from "../core/media-diagnostics.js";
import {
  type SubtitleFormat,
  detectSubtitleFormat,
  injectSubtitles,
  serializeAss,
  serializeSrt,
  serializeVtt,
} from "../adapters/subtitles.js";
import { conformTimeline } from "../core/conform.js";
import { diffTimelines, renderDiffHtml } from "../core/diff.js";
import { auditConversionFidelity } from "../core/fidelity.js";
import {
  type FormatAlias,
  convertTimeline,
  inferFormatFromOutputPath,
  normalizeFormat,
  parseTimelineString,
  readTimelineFile,
  serializeTimeline,
  writeSerializedOutput,
} from "../core/formats.js";
import { type TrackKind, computeTimelineDuration, getSubtitleClips } from "../core/ir.js";
import { lintTimeline } from "../core/linter.js";
import { formatTimecode, frameRateToNumber, toSeconds } from "../core/rational.js";
import { type RippleSpanningMode, rippleTimeline } from "../core/ripple.js";
import { verifySyncFile } from "../core/sync-media.js";
import { scanLocalDrafts } from "../core/scanner.js";
import { type ReframeMode, concatTimelines, transformTimeline } from "../core/transform.js";

export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const MCP_SERVER_VERSION = "0.9.1";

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

export interface McpToolAnnotations {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  annotations: McpToolAnnotations;
  inputSchema: Record<string, unknown>;
}

export const CUTBRIDGE_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "inspect_timeline",
    description:
      "Inspect any NLE timeline file or CapCut/Jianying draft folder (CapCut, FCPXML v1.10, Premiere xmeml, OTIO, CMX3600 EDL, shot-manifest.json v1.0, SRT/VTT/ASS). Returns timeline fidelity and media diagnostics for VFR, mixed frame rates, color spaces and sample rates. A local media file can also be inspected with ffprobe.",
    annotations: {
      title: "Inspect Timeline",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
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
          description: "Optional explicit input format (capcut, fcpxml, xmeml, otio, edl, manifest, srt, vtt, ass).",
        },
        targetFormat: {
          type: "string",
          description: "Optional target format to audit conversion fidelity against (default: fcpxml).",
        },
        checkMediaExists: {
          type: "boolean",
          description: "Also probe trusted regular files outside the project directory. Inline content uses metadata only.",
        },
      },
    },
  },
  {
    name: "convert_timeline",
    description:
      "Convert a timeline bidirectionally between CapCut/Jianying, DaVinci Resolve/FCP FCPXML v1.10, Premiere Pro xmeml v4, OpenTimelineIO (.otio), CMX 3600 EDL, shot-manifest.json v1.0, and SRT/VTT/ASS. Preserves keyframes, crops, audio fades, and synthesized DaVinci Resolve Reel Names.",
    annotations: {
      title: "Convert Timeline",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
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
          enum: ["capcut", "jianying", "fcpxml", "xmeml", "premiere", "otio", "edl", "manifest", "srt", "vtt", "ass"],
          description: "Target NLE format.",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write converted file (or CapCut draft folder). When omitted, returns serialized content inline.",
        },
        relinkMap: { type: "object", description: "Map original paths to choices relative to relinkDir." },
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
      "Run a semantic git-style diff between ANY two timelines (even across different formats, e.g. CapCut draft vs edited DaVinci Resolve FCPXML, or Agent v1 vs v2 shot-manifest.json). Detects clip additions, removals, trim shifts, speed changes, keyframes, audio fades, track moves, and subtitle text edits.",
    annotations: {
      title: "Diff Timelines",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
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
      "Extract subtitle/caption tracks from any timeline (CapCut draft, FCPXML, Premiere XML, OTIO, shot-manifest.json) into clean SRT, WebVTT, or ASS (with basic styles).",
    annotations: {
      title: "Extract Subtitles",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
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
          enum: ["srt", "vtt", "ass"],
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
    annotations: {
      title: "Scan Local Drafts",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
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
  {
    name: "lint_timeline",
    description:
      "Run the deterministic NLE pre-delivery linter on any timeline: detects 1–3 frame flash gaps/black frames, same-track clip overlaps, out-of-bounds source trims, mixed frame-rate mismatches, muted master tracks, offline media paths, and subtitle CPS (>25 chars/sec) or flash captions (<0.6s).",
    annotations: {
      title: "Lint Timeline",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw timeline content string (alternative to inputPath).",
        },
        format: {
          type: "string",
          description: "Optional explicit input format.",
        },
        checkMediaExists: {
          type: "boolean",
          description: "Verify referenced local media paths exist on disk (default: false).",
        },
        maxSubtitleCps: {
          type: "number",
          description: "Maximum subtitle characters per second threshold (default: 25).",
        },
        minSubtitleDurationSec: {
          type: "number",
          description: "Minimum subtitle duration in seconds before flagging flash caption (default: 0.6).",
        },
        maxFlashGapFrames: {
          type: "number",
          description: "Maximum video gap length in frames considered a flash black frame (default: 3).",
        },
      },
    },
  },
  {
    name: "transform_timeline",
    description:
      "Programmatically transform any timeline: conform frame rate (e.g. 29.97 -> 30, 24 -> 30), reframe aspect ratio (e.g. 16:9 -> 9:16 fill or letterbox), auto-ripple-delete gaps, and isolate/strip tracks (onlyTracks / excludeTracks).",
    annotations: {
      title: "Transform Timeline",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw timeline content string (alternative to inputPath).",
        },
        targetFps: {
          type: "string",
          description: "Target frame rate to conform to (e.g. '30', '29.97', '24', '23.976', '60').",
        },
        aspectRatio: {
          type: "string",
          description: "Target aspect ratio or WxH (e.g. '9:16', '16:9', '1:1', '4:5', '1080x1920').",
        },
        reframeMode: {
          type: "string",
          enum: ["fill", "letterbox"],
          description: "Reframe scaling mode when aspectRatio changes (default: fill).",
        },
        rippleGaps: {
          type: "boolean",
          description: "Auto-ripple-delete gaps on the primary video spine and shift downstream tracks/markers.",
        },
        onlyTracks: {
          type: "array",
          items: { type: "string" },
          description: "Keep only matching track kinds (e.g. ['video', 'subtitle']).",
        },
        excludeTracks: {
          type: "array",
          items: { type: "string" },
          description: "Remove matching track kinds (e.g. ['bgm', 'overlay']).",
        },
        targetFormat: {
          type: "string",
          description: "Optional output format (defaults to input timeline's source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write transformed timeline. When omitted, returns serialized content inline.",
        },
      },
    },
  },
  {
    name: "concat_timelines",
    description:
      "Merge two or more NLE timelines end-to-end with exact rational timecode recalculation, automatic frame-rate conforming, track alignment, and optional chapter markers.",
    annotations: {
      title: "Concatenate Timelines",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["inputPaths"],
      properties: {
        inputPaths: {
          type: "array",
          items: { type: "string" },
          description: "Ordered array of timeline file paths or CapCut draft directories to concatenate.",
        },
        name: {
          type: "string",
          description: "Optional name for the concatenated timeline.",
        },
        targetFps: {
          type: "string",
          description: "Optional master frame rate to conform all segments to.",
        },
        gapSec: {
          type: "number",
          description: "Optional gap duration in seconds between concatenated segments (default: 0).",
        },
        addChapterMarkers: {
          type: "boolean",
          description: "Insert chapter markers at each segment boundary (default: true).",
        },
        targetFormat: {
          type: "string",
          description: "Optional output format (defaults to first input's source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional output path. When omitted, returns serialized content inline.",
        },
      },
    },
  },
  {
    name: "inject_subtitles",
    description:
      "Inject or append SRT, WebVTT, or ASS subtitles directly into any NLE timeline (CapCut/Jianying, FCPXML v1.10, Premiere xmeml, OTIO, shot-manifest.json).",
    annotations: {
      title: "Inject Subtitles",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["timelinePath"],
      properties: {
        timelinePath: {
          type: "string",
          description: "Path to the base timeline file or CapCut draft folder.",
        },
        subtitlePath: {
          type: "string",
          description: "Path to an .srt, .vtt, or .ass subtitle file.",
        },
        subtitleContent: {
          type: "string",
          description: "Optional raw subtitle text (alternative to subtitlePath).",
        },
        subtitleFormat: {
          type: "string",
          enum: ["srt", "vtt", "ass"],
          description: "Optional explicit subtitle format (auto-detected if omitted).",
        },
        mode: {
          type: "string",
          enum: ["replace", "append"],
          description: "Whether to replace existing subtitle tracks or append a new track (default: replace).",
        },
        targetFormat: {
          type: "string",
          description: "Optional target NLE format (defaults to base timeline's source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional output file/folder path. When omitted, returns serialized timeline inline.",
        },
      },
    },
  },
  {
    name: "conform_timeline",
    description:
      "Conform any NLE timeline's frame rate (23.976, 24, 25, 29.97, 30, 50, 59.94, 60, or rational FCPXML durations like '1001/24000s', '1001/30000s', '1001/60000s') with exact frame-grid quantization across clips, keyframes, transitions, markers and subtitles. Reports boundary shifts and drift between originally aligned events.",
    annotations: {
      title: "Conform Timeline Frame Rate",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["targetFps"],
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut/Jianying draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw timeline content string (alternative to inputPath).",
        },
        sourceFormat: {
          type: "string",
          description: "Optional explicit input format.",
        },
        targetFps: {
          type: "string",
          description: "Target frame rate (e.g. '24', '25', '29.97', '30', '50', '60', '23.976', '59.94', '1001/24000s').",
        },
        strict: {
          type: "boolean",
          description: "Refuse output for shifts over half a target frame or lost sync.",
        },
        dropFrame: {
          type: "boolean",
          description: "Optional SMPTE drop-frame override (valid for 29.97 and 59.94 fps).",
        },
        targetFormat: {
          type: "string",
          description: "Optional output format (auto-detected from outputPath extension if omitted, else source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write conformed timeline. When omitted, returns serialized content inline.",
        },
      },
    },
  },
  {
    name: "ripple_timeline",
    description:
      "Perform a frame-accurate timeline ripple edit across video, overlay, audio, voiceover, BGM, subtitle, and marker tracks. Positive deltaSec inserts a gap at atSec (cleanly splitting spanning clips by default); negative deltaSec ripple-deletes [atSec, atSec + |deltaSec|] (trimming/splitting spanning clips, dropping fully-covered clips, keeping tracks contiguous and >= 0).",
    annotations: {
      title: "Ripple Edit Timeline",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["atSec", "deltaSec"],
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut/Jianying draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw timeline content string (alternative to inputPath).",
        },
        sourceFormat: {
          type: "string",
          description: "Optional explicit input format.",
        },
        atSec: {
          type: "number",
          minimum: 0,
          description: "Ripple edit position in seconds (>= 0).",
        },
        deltaSec: {
          type: "number",
          description: "Signed ripple delta in seconds (> 0 inserts gap; < 0 ripple-deletes [atSec, atSec + |deltaSec|]).",
        },
        spanningMode: {
          type: "string",
          enum: ["split", "extend"],
          description: "How to handle clips spanning atSec when deltaSec > 0 (default: 'split').",
        },
        tracks: {
          type: "array",
          items: {
            type: "string",
            enum: ["video", "overlay", "audio", "voiceover", "bgm", "subtitle"],
          },
          description: "Optional subset of track kinds to ripple (defaults to all tracks).",
        },
        targetFormat: {
          type: "string",
          description: "Optional output format (auto-detected from outputPath extension if omitted, else source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write rippled timeline. When omitted, returns serialized content inline.",
        },
      },
    },
  },
  {
    name: "verify_sync",
    description: "Read a local sync plan and verify delivered audio sources, delays and optional picture. Never edits the timeline.",
    annotations: {
      title: "Verify Audio/Video Sync",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object", required: ["planPath"], additionalProperties: false,
      properties: {
        planPath: { type: "string", description: "Path to a version 1 JSON plan." },
        exportPath: { type: "string", description: "Optional media path inside the plan folder." },
      },
    },
  },
  {
    name: "repair_timeline",
    description:
      "Explicit opt-in timeline repair pipeline (leaves default convert untouched): flatten FCP7 XML nested sequences with exact parent/child TC math and audit markers, split overlapping bilingual/multi-speaker captions into conflict-free S1/S2/Sn lanes, fix A/V sync offsets (±80ms) and generate wrong-mic swap plans, and score multi-card or proxy-vs-master relink candidates with a manual confirmation checklist.",
    annotations: {
      title: "Repair Timeline",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut/Jianying draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw input timeline content (alternative to inputPath).",
        },
        sourceFormat: {
          type: "string",
          description: "Optional explicit input format.",
        },
        targetFormat: {
          type: "string",
          description: "Optional output format (defaults to outputPath extension or source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write repaired timeline. When omitted, returns serialized content inline.",
        },
        flattenNests: {
          type: "boolean",
          description: "Flatten FCP7 XML nested <sequence> elements and emit compound audit markers.",
        },
        splitCaptionLanes: {
          type: "boolean",
          description: "Split overlapping captions into conflict-free S1/S2/Sn tracks with zero timing loss.",
        },
        fixSync: {
          type: "boolean",
          description: "Deterministically fix A/V sync offsets and emit wrong-mic swap repair plans.",
        },
        disambiguateRelink: {
          type: "boolean",
          description: "Score multi-card / proxy-vs-master relink candidates and emit preferred map + confirmation checklist.",
        },
        allSafe: {
          type: "boolean",
          description: "Enable all four safe deterministic repair passes.",
        },
        syncReport: {
          type: "object",
          description: "Optional SyncReport JSON object produced by verify_sync.",
        },
        syncOffsetMs: {
          type: "number",
          description: "Optional explicit audio sync offset override in milliseconds.",
        },
        applyMicSwap: {
          type: "boolean",
          description: "If true, apply wrong-mic clip source swap directly (default: false, plan + marker only).",
        },
        forceLocked: {
          type: "boolean",
          description: "If true, allow adjusting editor-locked sync cuts (default: false).",
        },
        relinkDir: {
          type: "string",
          description: "Optional local media directory to scan and score candidates for disambiguateRelink.",
        },
        relinkCandidates: {
          type: "array",
          items: { type: "object" },
          description: "Optional explicit candidate metadata descriptors for disambiguateRelink.",
        },
        applyRecommendedRelink: {
          type: "boolean",
          description: "If true, apply top-ranked candidate even when tie requires confirmation (default: false).",
        },
      },
    },
  },
  {
    name: "preview_timeline_patch",
    description:
      "Read-only dry-run preview of a cutbridge.timeline-patch.v1 non-destructive edit patch (ripple_delete, split_at, replace_shot, attach_dub_track, apply_qc_fix). Returns exact before/after frame metrics, diff changes, and an auto-generated reversible inversePatch without writing to disk.",
    annotations: {
      title: "Preview Timeline Patch",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut/Jianying draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw input timeline content (alternative to inputPath).",
        },
        sourceFormat: {
          type: "string",
          description: "Optional explicit input format.",
        },
        patchPath: {
          type: "string",
          description: "Path to a cutbridge.timeline-patch.v1 JSON file.",
        },
        patch: {
          type: "object",
          description: "Inline cutbridge.timeline-patch.v1 JSON object (alternative to patchPath).",
        },
        targetFormat: {
          type: "string",
          enum: ["otio", "fcpxml", "xmeml", "capcut", "manifest", "edl"],
          description: "Optional target serialization format for preview (defaults to source format).",
        },
      },
    },
  },
  {
    name: "apply_timeline_patch",
    description:
      "Apply a non-destructive cutbridge.timeline-patch.v1 edit patch (ripple_delete, split_at, replace_shot, attach_dub_track, apply_qc_fix) with exact rational-frame arithmetic (0 frame drift), returning patched timeline output and a frame-exact reversible inversePatch for 1-click Undo.",
    annotations: {
      title: "Apply Timeline Patch",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        inputPath: {
          type: "string",
          description: "Path to input timeline file or CapCut/Jianying draft folder.",
        },
        content: {
          type: "string",
          description: "Optional raw input timeline content (alternative to inputPath).",
        },
        sourceFormat: {
          type: "string",
          description: "Optional explicit input format.",
        },
        patchPath: {
          type: "string",
          description: "Path to a cutbridge.timeline-patch.v1 JSON file.",
        },
        patch: {
          type: "object",
          description: "Inline cutbridge.timeline-patch.v1 JSON object (alternative to patchPath).",
        },
        targetFormat: {
          type: "string",
          enum: ["otio", "fcpxml", "xmeml", "capcut", "manifest", "edl"],
          description: "Optional output format (auto-detected from outputPath extension or defaults to source format).",
        },
        outputPath: {
          type: "string",
          description: "Optional path to write the patched timeline. When omitted, returns serialized content inline.",
        },
        inverseOutputPath: {
          type: "string",
          description: "Optional path to write the reversible inversePatch JSON file.",
        },
      },
    },
  },
  {
    name: "verify_provenance",
    description:
      "Cross-verify timeline clips against a clipforge.provenance.v1, nodereel.provenance.v1, or C2PA-style provenance JSON manifest. Audits clip coverage, model license tiers (commercial-api / open-weights-apache2 / open-weights-community / local-original / unknown), SHA-256 digest integrity, and platform AI disclosure compliance with a red/yellow/green verdict.",
    annotations: {
      title: "Verify Timeline Provenance",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        timelinePath: {
          type: "string",
          description: "Path to timeline file or CapCut/Jianying draft folder.",
        },
        timelineContent: {
          type: "string",
          description: "Optional raw timeline content string (alternative to timelinePath).",
        },
        timelineFormat: {
          type: "string",
          description: "Optional explicit timeline format.",
        },
        provenancePath: {
          type: "string",
          description: "Path to provenance JSON file.",
        },
        provenanceContent: {
          type: "string",
          description: "Optional raw provenance JSON string.",
        },
        provenance: {
          type: "object",
          description: "Optional inline provenance JSON object.",
        },
        checkFiles: {
          type: "boolean",
          description: "When true with timelinePath, compute local media file SHA-256 digests and verify against provenance records (default: false).",
        },
        includeAudioTracks: {
          type: "boolean",
          description: "Include audio/voiceover/bgm clips in provenance coverage check (default: true).",
        },
        platforms: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of platforms for AI disclosure checks (e.g. ['youtube', 'tiktok', 'douyin', 'bilibili', 'xiaohongshu']).",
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
    case "verify_sync": {
      if (typeof args.planPath !== "string" || !args.planPath.trim()) throw new Error("Pass planPath.");
      return JSON.stringify(verifySyncFile(args.planPath, { exportPath: typeof args.exportPath === "string" ? args.exportPath : undefined }));
    }
    case "inspect_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const format = typeof args.format === "string" ? (args.format as FormatAlias) : undefined;
      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string" ? args.targetFormat : "fcpxml"
      );
      const checkMediaExists = Boolean(args.checkMediaExists);

      const media = inputPath && !format && inspectMediaFile(inputPath);
      if (media) return JSON.stringify(media);
      const loaded = inputPath ? readTimelineFile(inputPath, { format }) : undefined;
      const ir = loaded ? loaded.ir : content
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
          mediaDiagnostics: diagnoseMedia(ir, { root: loaded && dirname(loaded.resolvedFilePath), external: checkMediaExists }),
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
        relinkMap: args.relinkMap as RelinkMap | undefined,
        relinkDir: typeof args.relinkDir === "string" ? args.relinkDir : undefined,
        tcOffset: typeof args.tcOffset === "string" ? args.tcOffset : undefined,
        injectDowngradeMarkers:
          typeof args.injectDowngradeMarkers === "boolean" ? args.injectDowngradeMarkers : true,
      });

      if (result.relink?.ambiguous.length) {
        return JSON.stringify({ status: "ambiguous", relink: relinkSummary(result.relink), writtenFiles: [], fidelityReport: result.report });
      }
      let writtenFiles: string[] | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenFiles = await writeSerializedOutput(result.output, args.outputPath);
      }

      return JSON.stringify(
        {
          sourceFormat: sourceIr.sourceFormat,
          targetFormat: result.output.format,
          writtenFiles,
          relink: result.relink && relinkSummary(result.relink),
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
        await writeFile(htmlWrittenPath, renderDiffHtml(diff), { flag: "wx" });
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
      const rawFmt = typeof args.format === "string" ? args.format.toLowerCase() : "srt";
      const format: SubtitleFormat = rawFmt === "vtt" ? "vtt" : rawFmt === "ass" ? "ass" : "srt";
      const ir = readTimelineFile(inputPath).ir;
      const text =
        format === "ass" ? serializeAss(ir) : format === "vtt" ? serializeVtt(ir) : serializeSrt(ir);
      const count = getSubtitleClips(ir).length;

      let writtenPath: string | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenPath = resolve(args.outputPath);
        await writeFile(writtenPath, text, { flag: "wx" });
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

    case "lint_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const format = typeof args.format === "string" ? (args.format as FormatAlias) : undefined;
      const ir = inputPath
        ? readTimelineFile(inputPath, { format }).ir
        : content
          ? parseTimelineString(content, { format })
          : (() => {
              throw new Error("lint_timeline requires either inputPath or content");
            })();

      const report = lintTimeline(ir, {
        checkMediaExists: Boolean(args.checkMediaExists),
        maxSubtitleCps: typeof args.maxSubtitleCps === "number" ? args.maxSubtitleCps : undefined,
        minSubtitleDurationSec:
          typeof args.minSubtitleDurationSec === "number" ? args.minSubtitleDurationSec : undefined,
        maxFlashGapFrames:
          typeof args.maxFlashGapFrames === "number" ? args.maxFlashGapFrames : undefined,
      });

      return JSON.stringify(report, null, 2);
    }

    case "transform_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const sourceIr = inputPath
        ? readTimelineFile(inputPath).ir
        : content
          ? parseTimelineString(content)
          : (() => {
              throw new Error("transform_timeline requires either inputPath or content");
            })();

      const transformed = transformTimeline(sourceIr, {
        targetFps: typeof args.targetFps === "string" ? args.targetFps : undefined,
        aspectRatio: typeof args.aspectRatio === "string" ? args.aspectRatio : undefined,
        reframeMode: args.reframeMode === "letterbox" ? "letterbox" : ("fill" as ReframeMode),
        rippleGaps: Boolean(args.rippleGaps),
        onlyTracks: Array.isArray(args.onlyTracks)
          ? args.onlyTracks.filter((x): x is string => typeof x === "string")
          : undefined,
        excludeTracks: Array.isArray(args.excludeTracks)
          ? args.excludeTracks.filter((x): x is string => typeof x === "string")
          : undefined,
      });

      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string" ? args.targetFormat : sourceIr.sourceFormat
      );
      const output = serializeTimeline(transformed.ir, targetFormat);

      let writtenFiles: string[] | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenFiles = await writeSerializedOutput(output, args.outputPath);
      }

      return JSON.stringify(
        {
          targetFormat,
          changes: transformed.changes,
          stats: transformed.stats,
          writtenFiles,
          ...(writtenFiles ? {} : { content: output.content }),
        },
        null,
        2
      );
    }

    case "concat_timelines": {
      const inputPaths = Array.isArray(args.inputPaths)
        ? args.inputPaths.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        : [];
      if (inputPaths.length < 2) {
        throw new Error("concat_timelines requires inputPaths with at least 2 timeline paths");
      }
      const timelines = inputPaths.map((p) => readTimelineFile(p).ir);
      const merged = concatTimelines(timelines, {
        name: typeof args.name === "string" ? args.name : undefined,
        targetFps: typeof args.targetFps === "string" ? args.targetFps : undefined,
        gapSec: typeof args.gapSec === "number" ? args.gapSec : 0,
        addChapterMarkers:
          typeof args.addChapterMarkers === "boolean" ? args.addChapterMarkers : true,
      });

      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string" ? args.targetFormat : timelines[0]!.sourceFormat
      );
      const output = serializeTimeline(merged.ir, targetFormat);

      let writtenFiles: string[] | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenFiles = await writeSerializedOutput(output, args.outputPath);
      }

      const dur = computeTimelineDuration(merged.ir);
      return JSON.stringify(
        {
          name: merged.ir.name,
          targetFormat,
          totalDurationSec: Math.round(toSeconds(dur) * 1000) / 1000,
          totalTimecode: formatTimecode(dur, merged.ir.fps),
          segmentOffsets: merged.segmentOffsets,
          writtenFiles,
          ...(writtenFiles ? {} : { content: output.content }),
        },
        null,
        2
      );
    }

    case "inject_subtitles": {
      const timelinePath = typeof args.timelinePath === "string" ? args.timelinePath : "";
      if (!timelinePath) throw new Error("inject_subtitles requires timelinePath");
      const subtitlePath = typeof args.subtitlePath === "string" ? args.subtitlePath : undefined;
      const subtitleContent = subtitlePath
        ? readFileSync(resolve(subtitlePath), "utf8")
        : typeof args.subtitleContent === "string"
          ? args.subtitleContent
          : "";
      if (!subtitleContent.trim()) {
        throw new Error("inject_subtitles requires either subtitlePath or subtitleContent");
      }

      const baseIr = readTimelineFile(timelinePath).ir;
      const subFmt: SubtitleFormat =
        args.subtitleFormat === "ass" || args.subtitleFormat === "vtt" || args.subtitleFormat === "srt"
          ? args.subtitleFormat
          : detectSubtitleFormat(subtitleContent, subtitlePath);
      const mode = args.mode === "append" ? "append" : "replace";
      const updatedIr = injectSubtitles(baseIr, subtitleContent, subFmt, mode);

      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string" ? args.targetFormat : baseIr.sourceFormat
      );
      const output = serializeTimeline(updatedIr, targetFormat);

      let writtenFiles: string[] | undefined;
      if (typeof args.outputPath === "string" && args.outputPath.trim()) {
        writtenFiles = await writeSerializedOutput(output, args.outputPath);
      }

      return JSON.stringify(
        {
          subtitleFormat: subFmt,
          mode,
          injectedCueCount: getSubtitleClips(updatedIr).length,
          targetFormat,
          writtenFiles,
          ...(writtenFiles ? {} : { content: output.content }),
        },
        null,
        2
      );
    }

    case "conform_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const sourceFormat =
        typeof args.sourceFormat === "string" ? (args.sourceFormat as FormatAlias) : undefined;
      const rawTargetFps =
        typeof args.targetFps === "string"
          ? args.targetFps.trim()
          : typeof args.targetFps === "number" && Number.isFinite(args.targetFps)
            ? String(args.targetFps)
            : "";
      if (!rawTargetFps) {
        throw new Error("conform_timeline requires targetFps (e.g. '24', '25', '29.97', '30', '50', '60', '1001/24000s')");
      }

      const sourceIr = inputPath
        ? readTimelineFile(inputPath, { format: sourceFormat }).ir
        : content
          ? parseTimelineString(content, { format: sourceFormat })
          : (() => {
              throw new Error("conform_timeline requires either inputPath or content");
            })();

      const dropFrame = typeof args.dropFrame === "boolean" ? args.dropFrame : undefined;
      const conformed = conformTimeline(sourceIr, { targetFps: rawTargetFps, dropFrame, strict: args.strict === true });

      const outPath = typeof args.outputPath === "string" && args.outputPath.trim() ? args.outputPath : undefined;
      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string"
          ? args.targetFormat
          : inferFormatFromOutputPath(outPath) ?? sourceIr.sourceFormat
      );
      const output = serializeTimeline(conformed.ir, targetFormat);

      let writtenFiles: string[] | undefined;
      if (outPath) {
        writtenFiles = await writeSerializedOutput(output, outPath);
      }

      return JSON.stringify(
        {
          sourceFormat: sourceIr.sourceFormat,
          targetFormat,
          sourceFps: {
            num: conformed.sourceFps.num,
            den: conformed.sourceFps.den,
            decimal: Math.round(frameRateToNumber(conformed.sourceFps) * 1000) / 1000,
            frameDuration: conformed.sourceFrameDuration,
            dropFrame: Boolean(conformed.sourceFps.dropFrame),
          },
          targetFps: {
            num: conformed.targetFps.num,
            den: conformed.targetFps.den,
            decimal: Math.round(frameRateToNumber(conformed.targetFps) * 1000) / 1000,
            frameDuration: conformed.targetFrameDuration,
            dropFrame: Boolean(conformed.targetFps.dropFrame),
          },
          diagnostics: conformed.diagnostics,
          writtenFiles,
          ...(writtenFiles ? {} : { content: output.content }),
        },
        null,
        2
      );
    }

    case "ripple_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const sourceFormat =
        typeof args.sourceFormat === "string" ? (args.sourceFormat as FormatAlias) : undefined;

      const atSec = typeof args.atSec === "number" ? args.atSec : Number.NaN;
      const deltaSec = typeof args.deltaSec === "number" ? args.deltaSec : Number.NaN;
      if (!Number.isFinite(atSec) || atSec < 0) {
        throw new Error("ripple_timeline requires finite numeric atSec >= 0");
      }
      if (!Number.isFinite(deltaSec)) {
        throw new Error("ripple_timeline requires finite numeric deltaSec");
      }

      const spanningMode: RippleSpanningMode =
        args.spanningMode === undefined || args.spanningMode === "split"
          ? "split"
          : args.spanningMode === "extend"
            ? "extend"
            : (() => {
                throw new Error(`Invalid spanningMode "${String(args.spanningMode)}". Expected "split" or "extend".`);
              })();

      const allowedKinds = new Set<TrackKind>(["video", "overlay", "audio", "voiceover", "bgm", "subtitle"]);
      let tracks: TrackKind[] | undefined;
      if (args.tracks !== undefined) {
        if (!Array.isArray(args.tracks)) {
          throw new Error("ripple_timeline tracks must be an array of track kinds");
        }
        const parsedTracks: TrackKind[] = [];
        for (const item of args.tracks) {
          if (typeof item !== "string" || !allowedKinds.has(item as TrackKind)) {
            throw new Error(`Invalid track kind "${String(item)}". Expected one of: video, overlay, audio, voiceover, bgm, subtitle.`);
          }
          parsedTracks.push(item as TrackKind);
        }
        tracks = parsedTracks;
      }

      const sourceIr = inputPath
        ? readTimelineFile(inputPath, { format: sourceFormat }).ir
        : content
          ? parseTimelineString(content, { format: sourceFormat })
          : (() => {
              throw new Error("ripple_timeline requires either inputPath or content");
            })();

      const rippled = rippleTimeline(sourceIr, {
        atSec,
        deltaSec,
        spanningMode,
        tracks,
      });

      const outPath = typeof args.outputPath === "string" && args.outputPath.trim() ? args.outputPath : undefined;
      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string"
          ? args.targetFormat
          : inferFormatFromOutputPath(outPath) ?? sourceIr.sourceFormat
      );
      const output = serializeTimeline(rippled.ir, targetFormat);

      let writtenFiles: string[] | undefined;
      if (outPath) {
        writtenFiles = await writeSerializedOutput(output, outPath);
      }

      return JSON.stringify(
        {
          sourceFormat: sourceIr.sourceFormat,
          targetFormat,
          stats: rippled.stats,
          writtenFiles,
          ...(writtenFiles ? {} : { content: output.content }),
        },
        null,
        2
      );
    }

    case "repair_timeline": {
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const sourceFormat =
        typeof args.sourceFormat === "string" ? (args.sourceFormat as FormatAlias) : undefined;
      const loaded = inputPath ? readTimelineFile(inputPath, { format: sourceFormat }) : undefined;
      const rawContent = loaded ? readFileSync(loaded.resolvedFilePath, "utf8") : content;
      const sourceIr = loaded
        ? loaded.ir
        : content
          ? parseTimelineString(content, { format: sourceFormat })
          : (() => {
              throw new Error("repair_timeline requires either inputPath or content");
            })();

      const outPath = typeof args.outputPath === "string" && args.outputPath.trim() ? args.outputPath : undefined;
      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string"
          ? args.targetFormat
          : inferFormatFromOutputPath(outPath) ?? sourceIr.sourceFormat
      );

      let relinkCandidatesByPath: Record<string, RelinkCandidateDescriptor[]> | undefined;
      if (typeof args.relinkDir === "string" && args.relinkDir.trim()) {
        relinkCandidatesByPath = collectRelinkCandidatesFromDir(sourceIr, args.relinkDir);
      }

      const result = repairTimeline(sourceIr, {
        targetFormat,
        rawContent,
        flattenNests: Boolean(args.flattenNests),
        splitCaptionLanes: Boolean(args.splitCaptionLanes),
        fixSync: Boolean(args.fixSync),
        disambiguateRelink: Boolean(args.disambiguateRelink),
        allSafe: Boolean(args.allSafe),
        syncReport:
          args.syncReport && typeof args.syncReport === "object"
            ? (args.syncReport as SyncReport)
            : undefined,
        syncOffsetMs: typeof args.syncOffsetMs === "number" ? args.syncOffsetMs : undefined,
        applyMicSwap: Boolean(args.applyMicSwap),
        forceLocked: Boolean(args.forceLocked),
        relinkCandidatesByPath,
        relinkCandidates: Array.isArray(args.relinkCandidates)
          ? (args.relinkCandidates as RelinkCandidateDescriptor[])
          : undefined,
        applyRecommendedRelink: Boolean(args.applyRecommendedRelink),
        mediaRoot: loaded ? dirname(loaded.resolvedFilePath) : undefined,
      });

      let writtenFiles: string[] | undefined;
      if (outPath) {
        writtenFiles = await writeSerializedOutput(result.output, outPath);
      }

      return JSON.stringify(
        {
          schema: result.schema,
          sourceFormat: result.sourceFormat,
          targetFormat: result.targetFormat,
          enabledPasses: result.enabledPasses,
          changed: result.changed,
          before: result.before,
          after: result.after,
          actions: result.actions,
          syncAdjustments: result.syncAdjustments,
          micSwapPlan: result.micSwapPlan,
          relinkPlan: result.relinkPlan,
          diffStats: result.diff.stats,
          diffChanges: result.diff.changes,
          writtenFiles,
          ...(writtenFiles ? {} : { content: result.output.content }),
        },
        null,
        2
      );
    }

    case "preview_timeline_patch":
    case "apply_timeline_patch": {
      const isDryRun = name === "preview_timeline_patch";
      const inputPath = typeof args.inputPath === "string" ? args.inputPath : undefined;
      const content = typeof args.content === "string" ? args.content : undefined;
      const sourceFormat =
        typeof args.sourceFormat === "string" ? (args.sourceFormat as FormatAlias) : undefined;
      const sourceIr = inputPath
        ? readTimelineFile(inputPath, { format: sourceFormat }).ir
        : content
          ? parseTimelineString(content, { format: sourceFormat })
          : (() => {
              throw new Error(`${name} requires either inputPath or content`);
            })();

      const patchPayload =
        typeof args.patchPath === "string" && args.patchPath.trim()
          ? (JSON.parse(readFileSync(resolve(args.patchPath), "utf8")) as unknown)
          : args.patch !== undefined
            ? args.patch
            : (() => {
                throw new Error(`${name} requires either patchPath or patch`);
              })();

      const outPath =
        !isDryRun && typeof args.outputPath === "string" && args.outputPath.trim()
          ? args.outputPath
          : undefined;
      const targetFormat = normalizeFormat(
        typeof args.targetFormat === "string"
          ? args.targetFormat
          : inferFormatFromOutputPath(outPath) ?? sourceIr.sourceFormat
      );

      const res = isDryRun
        ? previewTimelinePatch(sourceIr, patchPayload, { targetFormat })
        : applyTimelinePatch(sourceIr, patchPayload, { targetFormat });

      let writtenFiles: string[] | undefined;
      let inversePatchPath: string | undefined;
      if (!isDryRun && outPath) {
        writtenFiles = await writeSerializedOutput(res.output, outPath);
      }
      if (
        !isDryRun &&
        typeof args.inverseOutputPath === "string" &&
        args.inverseOutputPath.trim()
      ) {
        inversePatchPath = resolve(args.inverseOutputPath);
        await writeFile(inversePatchPath, `${JSON.stringify(res.inversePatch, null, 2)}\n`, {
          flag: "wx",
        });
      }

      return JSON.stringify(
        {
          schema: res.schema,
          patchSchema: res.patchSchema,
          patchId: res.patchId,
          dryRun: res.dryRun,
          sourceFormat: res.sourceFormat,
          targetFormat: res.targetFormat,
          before: res.before,
          after: res.after,
          frameDelta: res.frameDelta,
          operations: res.operations,
          diffStats: res.diff.stats,
          diffChanges: res.diff.changes,
          inversePatch: res.inversePatch,
          ...(writtenFiles ? { writtenFiles } : isDryRun ? {} : { content: res.output.content }),
          ...(inversePatchPath ? { inversePatchPath } : {}),
        },
        null,
        2
      );
    }

    case "verify_provenance": {
      const timelinePath =
        typeof args.timelinePath === "string"
          ? args.timelinePath
          : typeof args.inputPath === "string"
            ? args.inputPath
            : undefined;
      const timelineContent =
        typeof args.timelineContent === "string"
          ? args.timelineContent
          : typeof args.content === "string"
            ? args.content
            : undefined;
      const timelineFormat =
        typeof args.timelineFormat === "string"
          ? (args.timelineFormat as FormatAlias)
          : undefined;

      const loaded = timelinePath
        ? readTimelineFile(timelinePath, { format: timelineFormat })
        : undefined;
      const ir = loaded
        ? loaded.ir
        : timelineContent
          ? parseTimelineString(timelineContent, { format: timelineFormat })
          : (() => {
              throw new Error("verify_provenance requires timelinePath or timelineContent");
            })();
      const rawTimelineContent = loaded
        ? readFileSync(loaded.resolvedFilePath, "utf8")
        : timelineContent;

      const provenanceInput: string | Record<string, unknown> =
        typeof args.provenancePath === "string" && args.provenancePath.trim()
          ? readFileSync(resolve(args.provenancePath), "utf8")
          : typeof args.provenanceContent === "string" && args.provenanceContent.trim()
            ? args.provenanceContent
            : args.provenance && typeof args.provenance === "object"
              ? (args.provenance as Record<string, unknown>)
              : (() => {
                  throw new Error(
                    "verify_provenance requires provenancePath, provenanceContent, or provenance"
                  );
                })();

      const fileHashes =
        args.checkFiles === true && loaded
          ? collectLocalMediaHashes(ir, dirname(loaded.resolvedFilePath))
          : undefined;
      const platforms = Array.isArray(args.platforms)
        ? args.platforms.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
        : undefined;

      const report = verifyProvenance(ir, provenanceInput, {
        fileHashes,
        rawTimelineContent,
        platforms,
        includeAudioTracks: args.includeAudioTracks !== false,
      });

      return JSON.stringify(report, null, 2);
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
