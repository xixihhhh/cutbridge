/**
 * CutBridge CLI (`cutbridge`).
 *
 * Commands:
 *   cutbridge conformance run [--json] [--output <dir>] [--case <id>] [--to <target>] [--strict]
 *   cutbridge inspect <input> [--to <fmt>] [--check-media] [--fail-on-red] [--json]
 *   cutbridge convert <input> --to <fmt> -o <output> [--relink <dir>] [--tc-offset <tc>] [--no-markers] [--json]
 *   cutbridge repair <input> [--to <fmt>] [--out <file>] [--flatten-nests] [--split-caption-lanes] [--fix-sync] [--disambiguate-relink] [--all-safe]
 *   cutbridge patch <input> --patch <patch.json> [--to otio|fcpxml|xmeml|capcut|manifest] [--out <file>] [--inverse-out <undo.json>] [--dry-run] [--json]
 *   cutbridge verify-provenance <timeline> --provenance <provenance.json> [--check-files] [--platforms ...] [--fail-on-red] [--strict] [--json]
 *   cutbridge conform <input> --fps <rate> [-o <out>] [--to <fmt>] [--drop-frame|--ndf] [--strict] [--json]
 *   cutbridge ripple <input> --at <sec> --delta <+sec|-sec> [-o <out>] [--to <fmt>] [--spanning split|extend] [--json]
 *   cutbridge diff <old> <new> [--html <out.html>] [--json] [--no-color]
 *   cutbridge lint <input> [--check-media] [--max-cps 25] [--min-sub-dur 0.6] [--strict] [--json]
 *   cutbridge transform <input> [--fps 30] [--aspect 9:16] [--reframe fill|letterbox] [--ripple-gaps] [--only video,subtitle] [--exclude bgm] [--to <fmt>] -o <out>
 *   cutbridge concat <t1> <t2> [...] [--gap 0] [--fps 30] [--no-chapters] [--to <fmt>] -o <out>
 *   cutbridge batch <inputDir> --to <fmt> --out-dir <dir> [--relink <dir>] [--fps 30] [--aspect 9:16] [--ripple-gaps] [--lint] [--json]
 *   cutbridge subtitles <input> [--format srt|vtt|ass] [-o <out>]
 *   cutbridge inject-subs <timeline> <subs-file> [--mode replace|append] [--to <fmt>] [-o <out>]
 *   cutbridge markers export|import|list <input> [markers.csv] [-o <out>] [--to <fmt>] [--mode merge|replace]
 *   cutbridge scan [rootDir] [--json]
 *   cutbridge ui [--port 7878] [--host 127.0.0.1] [--load <path>]
 *   cutbridge mcp
 */
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { formatConformance, runConformance } from "./conformance.js";
import { diagnoseMedia, inspectMediaFile } from "./core/media-diagnostics.js";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { importMarkersCsv, serializeMarkersCsv } from "./adapters/markers-csv.js";
import {
  type SubtitleFormat,
  detectSubtitleFormat,
  injectSubtitles,
  serializeAss,
  serializeSrt,
  serializeVtt,
} from "./adapters/subtitles.js";
import { exportChapters, type ChapterFormat } from "./core/chapters.js";
import { ConformDriftError, conformTimeline, formatConformTerminal } from "./core/conform.js";
import { diffTimelines, formatDiffTerminal, renderDiffHtml } from "./core/diff.js";
import { auditConversionFidelity, conversionLoss, type FidelityReport } from "./core/fidelity.js";
import {
  type FormatAlias,
  convertTimeline,
  inferFormatFromOutputPath,
  normalizeFormat,
  readTimelineFile,
  serializeTimeline,
  writeSerializedOutput,
} from "./core/formats.js";
import { type TrackKind, computeTimelineDuration, getSubtitleClips } from "./core/ir.js";
import { formatLintTerminal, lintTimeline } from "./core/linter.js";
import { formatTimecode, frameRateToNumber, parseFrameRateString, toSeconds } from "./core/rational.js";
import {
  type RippleSpanningMode,
  formatRippleTerminal,
  rippleTimeline,
} from "./core/ripple.js";
import {
  type RelinkCandidateDescriptor,
  formatRepairTerminal,
  repairTimeline,
} from "./core/repair.js";
import {
  applyTimelinePatch,
  formatPatchTerminal,
  previewTimelinePatch,
} from "./core/timeline-patch.js";
import {
  formatProvenanceTerminal,
  verifyProvenance,
} from "./core/provenance.js";
import { collectLocalMediaHashes } from "./core/provenance-fs.js";
import { type RelinkMap, collectRelinkCandidatesFromDir, relinkSummary } from "./core/relink.js";
import { verifySyncFile } from "./core/sync-media.js";
import type { SyncReport } from "./core/verify-sync.js";
import { renderSyncHtml } from "./core/sync-report.js";
import { fixFormat, serializeFixMarkers, writeSyncOutputs, type FixClock } from "./core/sync-fixes.js";
import { scanLocalDrafts } from "./core/scanner.js";
import {
  type ReframeMode,
  batchConvertDirectory,
  doctorDirectory,
  freshOutputDirectory,
  concatTimelines,
  transformTimeline,
} from "./core/transform.js";
import { startMcpStdioServer } from "./mcp/server.js";
import { startUiServer } from "./ui/server.js";

const VERSION = "0.9.1";

const HELP_TEXT = `
cutbridge v${VERSION} — Pandoc + git diff + Timeline Patch v1 + Provenance Verification + Repair for Video Timelines

Usage:
  cutbridge conformance run [--json] [--output <dir>]  Replay the offline NLE corpus across five targets
    [--case <id>] [--to <format>] [--strict]           Limit the run or exit 1 on any measured failure
  cutbridge inspect <input> [--to <fmt>] [--json]        Structural check only by default
    [--check-media] [--fail-on-red]                     Check local media paths and exit 1 on red (--strict alias)
  Use --example hotclip|capcut|fcpxml instead of <input> with inspect, convert or lint.
  cutbridge convert <input> --to <fmt> -o <out>          Convert timelines [--relink <dir> --relink-map <json>]
    [--loss loss.json] [--dialogues dialogues.v1.json]    Save structural losses or the complete dialogue table
  cutbridge patch <input> --patch <patch.json> [opts]    Apply non-destructive cutbridge.timeline-patch.v1 edits
    [--to otio|fcpxml|xmeml|capcut|manifest] [--out <f>] [--inverse-out <undo.json>] [--dry-run] [--json]
  cutbridge verify-provenance <input> --provenance <p>   Verify clipforge/nodereel/C2PA provenance & AI disclosure
    [--check-files] [--platforms youtube,tiktok,...] [--video-only] [--fail-on-red] [--strict] [--json]
  cutbridge repair <input> --to <fmt> --out <file>       Explicit opt-in repair pipeline with before/after audit
    [--flatten-nests] [--split-caption-lanes] [--fix-sync] [--disambiguate-relink] [--all-safe] [--report-json [file]]
  cutbridge conform <input> --fps <rate> -o <out>        Measure drift, refuse excessive shift with --strict
  cutbridge ripple <input> --at <s> --delta <±s> -o <o>  Frame-accurate ripple gap insert (+s) or delete (-s)
  cutbridge diff <old> <new> [options]                   Visual & terminal git diff across ANY two timelines
  cutbridge lint <input> [options]                       Pre-delivery NLE linter (flash gaps, overlaps, CPS, offline media)
  cutbridge transform <input> [options]                  Conform FPS, reframe aspect (fill/letterbox), ripple gaps, filter tracks
  cutbridge concat <a..> -o <out> [options]              Merge multiple timelines end-to-end with exact timecode math
  cutbridge verify-sync <plan.json> [--export <media>] [--references <tracks.json>] [--json]
    [--html report.html] [--markers-out fixes.edl|fixes.fcpxml|fixes.json] [--fps 25] [--start-tc 01:00:00:00]
  cutbridge doctor <dir> --plan [--to otio] [--relink <dir>] [--json]   Preview media, losses and collisions
  cutbridge batch <dir> --to <fmt> [--out-dir <d>] [--strict]         Batch-convert a directory of drafts/timelines with report
  cutbridge chapters <input> [--format youtube|bilibili|json] [--from-clips] [--strict] [-o <out>]
  cutbridge subtitles <input> [--format srt|vtt|ass] [-o <out>]
  cutbridge inject-subs <timeline> <subs> [-o <out>] [--to <fmt>] [--mode replace|append]
  cutbridge markers export|import|list <input> [csv] [-o <out>] [--mode merge|replace]
  cutbridge scan [dir] [--json]                          Auto-detect local CapCut / Jianying Desktop drafts
  cutbridge ui [--port 7878] [--load <file>]             Launch local Cinema Grading Suite Timeline Studio
  cutbridge mcp                                          Start built-in stdio MCP server (16 agent tools)

Supported Formats (--from / --to):
  capcut (jianying)   CapCut / Jianying Desktop draft folder (draft_content.json + draft_meta_info.json)
  fcpxml (resolve)    DaVinci Resolve & Final Cut Pro FCPXML v1.10 (.fcpxml or .fcpxmld bundle)
  xmeml  (premiere)   Adobe Premiere Pro & DaVinci Resolve FCP7 XML (.xml)
  otio                OpenTimelineIO JSON (.otio)
  edl                 CMX 3600 EDL (.edl)
  manifest            Cross-repo shot-manifest.json v1.0 (ClipForge / HotClip / Dramake)
  srt / vtt / ass     SubRip, WebVTT & Advanced SubStation Alpha subtitle tracks

Examples:
  cutbridge inspect --example hotclip --to manifest --json
  cutbridge inspect ./edit.otio --to fcpxml --check-media --fail-on-red
  cutbridge convert --example capcut --to fcpxml -o ./sample.fcpxml
  cutbridge convert ./my-capcut-draft --to fcpxml -o ./resolve.fcpxml
  cutbridge conform ./resolve.fcpxml --fps 24 -o ./resolve-24p.fcpxml --json
  cutbridge ripple ./resolve.fcpxml --at 5.0 --delta -2.5 -o ./trimmed.fcpxml
  cutbridge lint ./resolve.fcpxml --check-media --strict
  cutbridge transform ./resolve.fcpxml --fps 30 --aspect 9:16 --reframe fill --ripple-gaps -o ./vertical.fcpxml
  cutbridge concat ./part1.fcpxml ./part2.fcpxml -o ./merged.fcpxml
  cutbridge inject-subs ./resolve.fcpxml ./captions.ass -o ./subtitled.fcpxml
  cutbridge markers export ./resolve.fcpxml -o ./markers.csv
  cutbridge ui
`;

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseArgv(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const booleanFlags = new Set([
    "json",
    "help",
    "h",
    "version",
    "v",
    "no-markers",
    "no-chapters",
    "no-color",
    "check-media",
    "fail-on-red",
    "strict",
    "plan",
    "from-clips",
    "ripple-gaps",
    "lint",
    "no-recursive",
    "drop-frame",
    "ndf",
    "flatten-nests",
    "split-caption-lanes",
    "fix-sync",
    "disambiguate-relink",
    "all-safe",
    "apply-mic-swap",
    "force-locked",
    "apply-recommended-relink",
    "dry-run",
    "check-files",
    "video-only",
  ]);
  const isNegativeNumericValue = (tok: string | undefined): boolean =>
    Boolean(tok && /^-(?:\d|\.\d)/.test(tok));

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        if (booleanFlags.has(key)) {
          flags[key] = true;
        } else {
          const next = argv[i + 1];
          if (next && (!next.startsWith("-") || isNegativeNumericValue(next))) {
            flags[key] = next;
            i++;
          } else {
            flags[key] = true;
          }
        }
      }
    } else if (token.startsWith("-") && token.length === 2) {
      const short = token.slice(1);
      const map: Record<string, string> = {
        o: "out",
        t: "to",
        f: "from",
        p: "port",
        h: "help",
        v: "version",
      };
      const key = map[short] ?? short;
      if (booleanFlags.has(key)) {
        flags[key] = true;
      } else {
        const next = argv[i + 1];
        if (next && (!next.startsWith("-") || isNegativeNumericValue(next))) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }

  return { positional, flags };
}

function formatFidelityTerminal(report: FidelityReport, useColor: boolean): string {
  const c = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const badge = (lvl: FidelityReport["grade"]) =>
    lvl === "green"
      ? c("32", "GREEN")
      : lvl === "yellow"
        ? c("33", "YELLOW")
        : c("31", "RED");

  const lines: string[] = [
    `Fidelity Doctor (${report.sourceFormat} → ${report.targetFormat}): ${badge(report.grade)} ${report.score}/100`,
  ];
  for (const item of report.items) {
    const icon =
      item.level === "green"
        ? c("32", "●")
        : item.level === "yellow"
          ? c("33", "▲")
          : c("31", "✖");
    lines.push(`  ${icon} ${item.feature}: ${item.message}`);
    if (item.action) {
      lines.push(`      ↳ ${c("2", item.action)}`);
    }
  }
  return lines.join("\n");
}

function inferDefaultOutputPath(inputPath: string, targetFormat: FormatAlias, suffix = ""): string {
  const fmt = normalizeFormat(targetFormat);
  const base = basename(inputPath, extname(inputPath)) || "timeline";
  const dir = freshOutputDirectory(process.cwd());
  if (targetFormat.toLowerCase() === "fcpxmld") return join(dir, base + suffix + ".fcpxmld");
  if (fmt === "capcut") return join(dir, `${base}${suffix}-capcut-draft`);
  const extMap: Record<string, string> = {
    fcpxml: ".fcpxml",
    xmeml: ".xml",
    otio: ".otio",
    edl: ".edl",
    manifest: ".shot-manifest.json",
    srt: ".srt",
    vtt: ".vtt",
    ass: ".ass",
  };
  return join(dir, `${base}${suffix}${extMap[fmt] ?? ".out"}`);
}

function splitCsvFlag(val: string | boolean | undefined): string[] | undefined {
  if (typeof val !== "string" || !val.trim()) return undefined;
  return val
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseSecondsFlag(raw: string | boolean | undefined, flagName: string): number {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error(`Missing required numeric flag --${flagName}`);
  }
  const cleaned = raw.trim().replace(/s$/i, "");
  const val = Number(cleaned);
  if (!Number.isFinite(val)) {
    throw new Error(`Invalid numeric value for --${flagName}: "${raw}"`);
  }
  return val;
}

function expandRippleTrackFilter(tokens: string[] | undefined): TrackKind[] | undefined {
  if (!tokens || tokens.length === 0) return undefined;
  const out = new Set<TrackKind>();
  for (const raw of tokens) {
    const t = raw.trim().toLowerCase();
    if (t === "video") out.add("video");
    else if (t === "overlay" || t === "overlays") out.add("overlay");
    else if (t === "audio") {
      out.add("audio");
      out.add("voiceover");
      out.add("bgm");
    } else if (t === "voiceover" || t === "vo") out.add("voiceover");
    else if (t === "bgm" || t === "music") out.add("bgm");
    else if (t === "subtitle" || t === "subtitles" || t === "captions") out.add("subtitle");
    else {
      throw new Error(
        `Unknown track kind "${raw}". Supported: video, overlay, audio, voiceover, bgm, subtitle.`
      );
    }
  }
  return Array.from(out);
}

function relinkOptions(flags: ParsedArgs["flags"]) {
  const map = flags["relink-map"] ?? flags.map;
  if ((map || flags.relink) && typeof flags.relink !== "string")
    throw new Error("Pass --relink <media directory> with your mapping file.");
  if (map && typeof map !== "string") throw new Error("Pass --relink-map <file.json>.");
  return {
    relinkDir: typeof flags.relink === "string" ? flags.relink : undefined,
    relinkMap: typeof map === "string" ? JSON.parse(readFileSync(map, "utf8")) as RelinkMap : undefined,
  };
}

export async function runCli(argv: string[]): Promise<number> {
  const { positional, flags } = parseArgv(argv);
  const cmd = positional[0];
  const useColor = !flags["no-color"] && process.stdout.isTTY !== false;

  if (flags.version || cmd === "version") {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  if (!cmd || flags.help || cmd === "help") {
    process.stdout.write(`${HELP_TEXT.trimStart()}\n`);
    return 0;
  }

  try {
    if (flags.example !== undefined) {
      const examples = new Map([
        ["hotclip", "hotclip.shot-manifest.json"],
        ["capcut", "sample-capcut-draft"],
        ["fcpxml", "sample-edited.fcpxml"],
      ]);
      const sample = typeof flags.example === "string" && examples.get(flags.example);
      if (!sample || !["inspect", "lint", "convert"].includes(cmd))
        throw new Error("Use --example hotclip, capcut or fcpxml with inspect, lint or convert.");
      if (positional.length !== 1) throw new Error("Choose a file or --example, not both.");
      positional.push(fileURLToPath(new URL("../examples/" + sample, import.meta.url)));
    }
    switch (cmd) {
      case "conformance": {
        const usage = "Usage: cutbridge conformance run [--json] [--output <dir>] [--case <id>] [--to <format>] [--strict]";
        if (positional.length !== 2 || positional[1] !== "run") throw new Error(usage);
        for (const [key, value] of Object.entries(flags)) {
          if (["json", "strict", "no-color"].includes(key) ? value !== true :
            !["case", "to", "output", "out"].includes(key) || typeof value !== "string" || !value.trim())
            throw new Error(usage);
        }
        if (flags.output && flags.out) throw new Error(usage);
        const report = await runConformance(VERSION, {
          id: flags.case as string | undefined,
          target: typeof flags.to === "string" ? normalizeFormat(flags.to) : undefined,
          output: (flags.output ?? flags.out) as string | undefined,
        });
        process.stdout.write(flags.json ? JSON.stringify(report, null, 2) + "\n" : formatConformance(report));
        return report.errors || (flags.strict && report.summary.fail) ? 1 : 0;
      }
      case "inspect": {
        const input = positional[1];
        if (!input) throw new Error("Usage: cutbridge inspect <input> [--to <fmt>] [--check-media] [--fail-on-red] [--json]");
        for (const flag of ["check-media", "fail-on-red", "strict"]) {
          if (typeof flags[flag] === "string") throw new Error(`Use --${flag} without a value.`);
        }
        const media = !flags.from && inspectMediaFile(input);
        if (media) {
          const data = media.mediaDiagnostics;
          process.stdout.write((flags.json ? JSON.stringify({ ...media, mediaChecked: true }, null, 2) :
            [media.name, "mediaChecked: true", JSON.stringify(data.assets[0]), ...data.warnings.map(w => w.message)].join("\n")) + "\n");
          return 0;
        }
        const { ir, resolvedFilePath } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const mediaChecked = Boolean(flags["check-media"]);
        const mediaCheckNote = mediaChecked ? "local file references only" :
          "structural check only; pass --check-media to verify media files";
        const mediaRoot = dirname(resolvedFilePath);
        const checks = { checkMediaExists: mediaChecked, mediaRoot };
        const mediaDiagnostics = diagnoseMedia(ir, mediaChecked ? { root: mediaRoot, external: true } : {});
        const targetFmt = normalizeFormat(typeof flags.to === "string" ? flags.to : "fcpxml");
        const report = auditConversionFidelity(ir, targetFmt, checks);
        const lintReport = lintTimeline(ir, checks);
        const offline = mediaChecked && lintReport.issues.some(issue => issue.ruleId === "offline-media");
        const exitCode = (flags["fail-on-red"] || flags.strict) && (report.grade === "red" || offline) ? 1 : 0;
        const duration = computeTimelineDuration(ir);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                file: resolvedFilePath,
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
                tracks: ir.tracks.map((t) => ({
                  id: t.id,
                  name: t.name,
                  kind: t.kind,
                  clips: t.clips.length,
                })),
                markers: ir.markers.length,
                mediaChecked,
                mediaCheckNote,
                mediaDiagnostics,
                fidelityReport: report,
                lintReport,
              },
              null,
              2
            )}\n`
          );
          return exitCode;
        }

        const lines = [
          `Timeline: ${ir.name} (${ir.sourceFormat})`,
          `Source:   ${resolvedFilePath}`,
          `mediaChecked: ${mediaChecked} — ${mediaCheckNote}`,
          `Specs:    ${ir.width}x${ir.height} · ${Math.round(frameRateToNumber(ir.fps) * 1000) / 1000} fps (${ir.fps.num}/${ir.fps.den}) · Duration ${formatTimecode(duration, ir.fps)} (${toSeconds(duration).toFixed(2)}s)`,
          `Tracks:   ${ir.tracks.map((t) => `${t.name}[${t.kind}:${t.clips.length}]`).join(", ")}`,
          `Assets:   ${ir.assets.length} · Markers: ${ir.markers.length} · Subtitles: ${getSubtitleClips(ir).length} · Lint: ${lintReport.errorCount} err / ${lintReport.warningCount} warn`,
          "",
          ...mediaDiagnostics.warnings.map(w => w.code + " · " + w.message + " (" + w.assetIds.join(", ") + ")"),
          formatFidelityTerminal(report, useColor),
        ];
        process.stdout.write(`${lines.join("\n")}\n`);
        return exitCode;
      }

      case "convert": {
        const input = positional[1];
        const toFlag = typeof flags.to === "string" ? flags.to :
          inferFormatFromOutputPath(typeof flags.out === "string" ? flags.out : undefined);
        if (!input || !toFlag) {
          throw new Error(
            "Usage: cutbridge convert <input> --to <capcut|fcpxml|xmeml|otio|edl|manifest|srt|vtt|ass> [-o <output>]"
          );
        }
        const { ir: sourceIr } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const result = convertTimeline(sourceIr, {
          to: typeof flags.out === "string" && flags.out.toLowerCase().endsWith(".fcpxmld") && normalizeFormat(toFlag) === "fcpxml" ? "fcpxmld" : toFlag as FormatAlias,
          injectDowngradeMarkers: !flags["no-markers"],
          ...relinkOptions(flags),
          tcOffset: typeof flags["tc-offset"] === "string" ? flags["tc-offset"] : undefined,
          checkMediaExists: Boolean(flags["check-media"] || flags.relink),
          sourceTool: typeof flags["source-tool"] === "string" ? flags["source-tool"] : undefined,
        });

        const outPath =
          typeof flags.out === "string"
            ? flags.out
            : inferDefaultOutputPath(input, toFlag as FormatAlias);
        const blocked = Boolean(result.relink?.ambiguous.length);
        const sidecars = [];
        if (typeof flags.loss === "string") sidecars.push({ path: flags.loss, data: conversionLoss(result.report) });
        if (typeof flags.dialogues === "string") {
          const visual = result.output.format === "manifest" ? result.output : serializeTimeline(result.ir, "manifest");
          sidecars.push({ path: flags.dialogues, data: JSON.parse(visual.content).dialogues });
        }
        const written = blocked ? [] : await writeSerializedOutput(result.output, outPath, sidecars);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                sourceFormat: sourceIr.sourceFormat,
                targetFormat: result.output.format,
                writtenFiles: written,
                relink: result.relink && relinkSummary(result.relink),
                fidelityReport: result.report,
              },
              null,
              2
            )}\n`
          );
          return blocked ? 1 : 0;
        }
        if (blocked) {
          process.stderr.write("Ambiguous media. Choose a candidate with --relink-map. No output written.\n" +
            JSON.stringify(result.relink!.ambiguous, null, 2) + "\n");
          return 1;
        }

        process.stdout.write(
          [
            `✓ Converted ${sourceIr.sourceFormat} → ${result.output.format}`,
            ...written.map((f) => `  Output: ${f}`),
            ...(result.relink
              ? [
                  `  Relink: ${result.relink.relinkedCount} relinked, ${result.relink.unresolvedPaths.length} unresolved`,
                ]
              : []),
            "",
            formatFidelityTerminal(result.report, useColor),
          ].join("\n") + "\n"
        );
        return 0;
      }

      case "patch": {
        const input = positional[1];
        const patchFile =
          typeof flags.patch === "string"
            ? flags.patch
            : positional[2];
        if (!input || !patchFile) {
          throw new Error(
            "Usage: cutbridge patch <input> --patch <patch.json> [--to otio|fcpxml|xmeml|capcut|manifest] [--out <file>] [--inverse-out <undo.json>] [--dry-run] [--json]"
          );
        }
        const { ir: sourceIr, resolvedFilePath } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const patchAbs = resolve(patchFile);
        const patchObj = JSON.parse(readFileSync(patchAbs, "utf8")) as unknown;
        const outFlag = typeof flags.out === "string" ? flags.out : undefined;
        const toFlag =
          typeof flags.to === "string"
            ? flags.to
            : inferFormatFromOutputPath(outFlag) ?? sourceIr.sourceFormat;
        const targetFmt = normalizeFormat(toFlag);

        const dryRun = Boolean(flags["dry-run"]);
        const res = dryRun
          ? previewTimelinePatch(sourceIr, patchObj, {
              targetFormat: targetFmt,
              sourceTool: typeof flags["source-tool"] === "string" ? flags["source-tool"] : undefined,
            })
          : applyTimelinePatch(sourceIr, patchObj, {
              targetFormat: targetFmt,
              sourceTool: typeof flags["source-tool"] === "string" ? flags["source-tool"] : undefined,
            });

        let written: string[] = [];
        let inverseWrittenPath: string | undefined;

        if (!dryRun) {
          const outPath = outFlag ?? inferDefaultOutputPath(input, toFlag as FormatAlias, "-patched");
          written = await writeSerializedOutput(res.output, outPath);
          if (typeof flags["inverse-out"] === "string" && flags["inverse-out"].trim()) {
            inverseWrittenPath = resolve(flags["inverse-out"]);
            await writeFile(
              inverseWrittenPath,
              `${JSON.stringify(res.inversePatch, null, 2)}\n`,
              { flag: "wx" }
            );
          }
        }

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                schema: res.schema,
                patchSchema: res.patchSchema,
                patchId: res.patchId,
                dryRun: res.dryRun,
                sourceFile: resolvedFilePath,
                patchFile: patchAbs,
                sourceFormat: res.sourceFormat,
                targetFormat: res.targetFormat,
                before: res.before,
                after: res.after,
                frameDelta: res.frameDelta,
                operations: res.operations,
                diffStats: res.diff.stats,
                diffChanges: res.diff.changes,
                inversePatch: res.inversePatch,
                writtenFiles: written,
                ...(inverseWrittenPath ? { inversePatchPath: inverseWrittenPath } : {}),
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        process.stdout.write(`${formatPatchTerminal(res, written, inverseWrittenPath, useColor)}\n`);
        return 0;
      }

      case "verify-provenance": {
        const input = positional[1];
        const provFile =
          typeof flags.provenance === "string"
            ? flags.provenance
            : positional[2];
        if (!input || !provFile) {
          throw new Error(
            "Usage: cutbridge verify-provenance <timeline> --provenance <provenance.json> [--check-files] [--platforms youtube,tiktok,douyin,bilibili,xiaohongshu] [--video-only] [--fail-on-red] [--strict] [--json]"
          );
        }
        const { ir, resolvedFilePath } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const rawTimelineContent = readFileSync(resolvedFilePath, "utf8");
        const provAbs = resolve(provFile);
        const provText = readFileSync(provAbs, "utf8");
        const fileHashes = flags["check-files"]
          ? collectLocalMediaHashes(ir, dirname(resolvedFilePath))
          : undefined;
        const platforms = splitCsvFlag(flags.platforms);

        const report = verifyProvenance(ir, provText, {
          fileHashes,
          rawTimelineContent,
          platforms,
          includeAudioTracks: !flags["video-only"],
        });

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                timelineFile: resolvedFilePath,
                provenanceFile: provAbs,
                filesChecked: Boolean(flags["check-files"]),
                ...report,
              },
              null,
              2
            )}\n`
          );
        } else {
          process.stdout.write(`${formatProvenanceTerminal(report, useColor)}\n`);
        }

        const shouldFail =
          (Boolean(flags["fail-on-red"]) && report.grade === "red") ||
          (Boolean(flags.strict) && report.grade !== "green");
        return shouldFail ? 1 : 0;
      }

      case "repair": {
        const input = positional[1];
        if (!input) {
          throw new Error(
            "Usage: cutbridge repair <input> [--to <fmt>] [--out <file>] [--flatten-nests] [--split-caption-lanes] [--fix-sync] [--disambiguate-relink] [--all-safe] [--relink <dir>] [--candidates <json>] [--sync-report <json>] [--sync-offset <ms>] [--report-json [file]]"
          );
        }
        const { ir: sourceIr, resolvedFilePath } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const rawContent = readFileSync(resolvedFilePath, "utf8");
        const outFlag = typeof flags.out === "string" ? flags.out : undefined;
        const toFlag =
          typeof flags.to === "string"
            ? flags.to
            : inferFormatFromOutputPath(outFlag) ?? sourceIr.sourceFormat;
        const targetFmt = normalizeFormat(toFlag);

        let syncReport: SyncReport | undefined;
        if (typeof flags["sync-report"] === "string") {
          syncReport = JSON.parse(readFileSync(resolve(flags["sync-report"]), "utf8")) as SyncReport;
        }
        let syncOffsetMs: number | undefined;
        if (typeof flags["sync-offset"] === "string") {
          const parsed = Number(flags["sync-offset"].trim().replace(/ms$/i, ""));
          if (!Number.isFinite(parsed)) {
            throw new Error(`Invalid --sync-offset value "${flags["sync-offset"]}". Expected milliseconds (e.g. +80 or -80).`);
          }
          syncOffsetMs = parsed;
        }

        let relinkCandidatesByPath: Record<string, RelinkCandidateDescriptor[]> | undefined;
        let relinkCandidates: RelinkCandidateDescriptor[] | undefined;
        if (typeof flags.relink === "string") {
          relinkCandidatesByPath = collectRelinkCandidatesFromDir(sourceIr, flags.relink);
        }
        if (typeof flags.candidates === "string") {
          const loaded = JSON.parse(readFileSync(resolve(flags.candidates), "utf8")) as unknown;
          if (Array.isArray(loaded)) {
            relinkCandidates = loaded as RelinkCandidateDescriptor[];
          } else if (loaded && typeof loaded === "object") {
            relinkCandidatesByPath = {
              ...(relinkCandidatesByPath ?? {}),
              ...(loaded as Record<string, RelinkCandidateDescriptor[]>),
            };
          } else {
            throw new Error("Expected --candidates JSON to be an array or path-keyed object.");
          }
        }

        const result = repairTimeline(sourceIr, {
          targetFormat: targetFmt,
          rawContent,
          flattenNests: Boolean(flags["flatten-nests"]),
          splitCaptionLanes: Boolean(flags["split-caption-lanes"]),
          fixSync: Boolean(flags["fix-sync"]),
          disambiguateRelink: Boolean(flags["disambiguate-relink"]),
          allSafe: Boolean(flags["all-safe"]),
          syncReport,
          syncOffsetMs,
          applyMicSwap: Boolean(flags["apply-mic-swap"]),
          forceLocked: Boolean(flags["force-locked"]),
          relinkCandidatesByPath,
          relinkCandidates,
          applyRecommendedRelink: Boolean(flags["apply-recommended-relink"]),
          checkMediaExists: Boolean(flags["check-media"]),
          mediaRoot: dirname(resolvedFilePath),
          sourceTool: typeof flags["source-tool"] === "string" ? flags["source-tool"] : undefined,
        });

        let written: string[] = [];
        if (!flags["dry-run"]) {
          const outPath =
            outFlag ?? inferDefaultOutputPath(input, toFlag as FormatAlias, "-repaired");
          written = await writeSerializedOutput(result.output, outPath);
        }

        const reportPayload = {
          schema: result.schema,
          sourceFile: resolvedFilePath,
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
          writtenFiles: written,
        };

        if (typeof flags["report-json"] === "string") {
          const reportOut = resolve(flags["report-json"]);
          await writeFile(reportOut, JSON.stringify(reportPayload, null, 2) + "\n", { flag: "wx" });
          written = [...written, reportOut];
        }

        if (flags.json || flags["report-json"] === true) {
          process.stdout.write(`${JSON.stringify(reportPayload, null, 2)}\n`);
        } else {
          process.stdout.write(`${formatRepairTerminal(result, written, useColor)}\n`);
        }
        return 0;
      }

      case "conform": {
        const input = positional[1];
        const fpsFlag = typeof flags.fps === "string" ? flags.fps : undefined;
        if (!input || !fpsFlag) {
          throw new Error(
            "Usage: cutbridge conform <input> --fps <24|25|29.97|30|50|60|23.976|59.94|1001/24000s> [-o <out>] [--to <fmt>] [--drop-frame|--ndf] [--strict] [--json]"
          );
        }
        const { ir: sourceIr } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const dropFrameOverride = flags["drop-frame"]
          ? true
          : flags.ndf
            ? false
            : undefined;
        const conformed = conformTimeline(sourceIr, {
          targetFps: fpsFlag,
          dropFrame: dropFrameOverride,
          strict: Boolean(flags.strict),
        });

        const outFlag = typeof flags.out === "string" ? flags.out : undefined;
        const targetFmt = normalizeFormat(
          typeof flags.to === "string"
            ? flags.to
            : inferFormatFromOutputPath(outFlag) ?? sourceIr.sourceFormat
        );
        const output = serializeTimeline(conformed.ir, targetFmt);
        const fpsSlug = fpsFlag.replace(/[^0-9a-zA-Z.]+/g, "-");
        const outPath = outFlag ?? inferDefaultOutputPath(input, targetFmt, `-${fpsSlug}fps`);
        const written = await writeSerializedOutput(output, outPath);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                sourceFormat: sourceIr.sourceFormat,
                targetFormat: targetFmt,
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
                writtenFiles: written,
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        process.stdout.write(`${formatConformTerminal(conformed, targetFmt, written)}\n`);
        return 0;
      }

      case "ripple": {
        const input = positional[1];
        if (!input || flags.at === undefined || flags.delta === undefined) {
          throw new Error(
            "Usage: cutbridge ripple <input> --at <sec> --delta <+sec|-sec> [-o <out>] [--to <fmt>] [--spanning split|extend] [--tracks video,audio,subtitle] [--json]"
          );
        }
        const atSec = parseSecondsFlag(flags.at, "at");
        const deltaSec = parseSecondsFlag(flags.delta, "delta");
        const spanningMode: RippleSpanningMode =
          flags.spanning === "extend"
            ? "extend"
            : flags.spanning === undefined || flags.spanning === "split"
              ? "split"
              : (() => {
                  throw new Error(`Invalid --spanning value "${String(flags.spanning)}". Expected "split" or "extend".`);
                })();
        const tracks = expandRippleTrackFilter(splitCsvFlag(flags.tracks));

        const { ir: sourceIr } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const rippled = rippleTimeline(sourceIr, {
          atSec,
          deltaSec,
          spanningMode,
          tracks,
        });

        const outFlag = typeof flags.out === "string" ? flags.out : undefined;
        const targetFmt = normalizeFormat(
          typeof flags.to === "string"
            ? flags.to
            : inferFormatFromOutputPath(outFlag) ?? sourceIr.sourceFormat
        );
        const output = serializeTimeline(rippled.ir, targetFmt);
        const outPath = outFlag ?? inferDefaultOutputPath(input, targetFmt, "-rippled");
        const written = await writeSerializedOutput(output, outPath);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                sourceFormat: sourceIr.sourceFormat,
                targetFormat: targetFmt,
                stats: rippled.stats,
                writtenFiles: written,
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        process.stdout.write(`${formatRippleTerminal(rippled, targetFmt, written)}\n`);
        return 0;
      }

      case "diff": {
        const oldPath = positional[1];
        const newPath = positional[2];
        if (!oldPath || !newPath) {
          throw new Error("Usage: cutbridge diff <old-timeline> <new-timeline> [--html <diff.html>] [--json]");
        }
        const oldIr = readTimelineFile(oldPath).ir;
        const newIr = readTimelineFile(newPath).ir;
        const diff = diffTimelines(oldIr, newIr);

        if (typeof flags.html === "string") {
          const htmlOut = resolve(flags.html);
          await writeFile(htmlOut, renderDiffHtml(diff), { flag: "wx" });
          if (!flags.json) {
            process.stdout.write(`✓ Wrote visual HTML diff: ${htmlOut}\n\n`);
          }
        }

        if (flags.json) {
          process.stdout.write(`${JSON.stringify(diff, null, 2)}\n`);
        } else {
          process.stdout.write(`${formatDiffTerminal(diff, useColor)}\n`);
        }
        return 0;
      }

      case "lint": {
        const input = positional[1];
        if (!input) {
          throw new Error(
            "Usage: cutbridge lint <input> [--check-media] [--max-cps 25] [--min-sub-dur 0.6] [--strict] [--json]"
          );
        }
        const { ir, resolvedFilePath } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const report = lintTimeline(ir, {
          checkMediaExists: Boolean(flags["check-media"]),
          mediaRoot: dirname(resolvedFilePath),
          maxSubtitleCps: typeof flags["max-cps"] === "string" ? Number(flags["max-cps"]) : undefined,
          minSubtitleDurationSec:
            typeof flags["min-sub-dur"] === "string" ? Number(flags["min-sub-dur"]) : undefined,
          maxFlashGapFrames:
            typeof flags["max-flash-gap"] === "string" ? Number(flags["max-flash-gap"]) : undefined,
        });

        if (flags.json) {
          process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
        } else {
          process.stdout.write(`${formatLintTerminal(report, useColor)}\n`);
        }

        const failed = report.errorCount > 0 || (Boolean(flags.strict) && report.warningCount > 0);
        return failed ? 1 : 0;
      }

      case "transform": {
        const input = positional[1];
        if (!input) {
          throw new Error(
            "Usage: cutbridge transform <input> [--fps 30] [--aspect 9:16] [--reframe fill|letterbox] [--ripple-gaps] [--only video,subtitle] [--exclude bgm] [--to <fmt>] -o <out>"
          );
        }
        const { ir: sourceIr } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const res = transformTimeline(sourceIr, {
          targetFps: typeof flags.fps === "string" ? flags.fps : undefined,
          aspectRatio: typeof flags.aspect === "string" ? flags.aspect : undefined,
          reframeMode: flags.reframe === "letterbox" ? "letterbox" : ("fill" as ReframeMode),
          rippleGaps: Boolean(flags["ripple-gaps"]),
          onlyTracks: splitCsvFlag(flags.only),
          excludeTracks: splitCsvFlag(flags.exclude),
        });

        const targetFmt = normalizeFormat(
          typeof flags.to === "string" ? flags.to : sourceIr.sourceFormat
        );
        const output = serializeTimeline(res.ir, targetFmt);
        const outPath =
          typeof flags.out === "string"
            ? flags.out
            : inferDefaultOutputPath(input, targetFmt, "-transformed");
        const written = await writeSerializedOutput(output, outPath);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                targetFormat: targetFmt,
                writtenFiles: written,
                changes: res.changes,
                stats: res.stats,
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        process.stdout.write(
          [
            `✓ Transformed timeline → ${targetFmt}`,
            ...written.map((f) => `  Output: ${f}`),
            ...(res.changes.length > 0 ? res.changes.map((c) => `  • ${c}`) : ["  • No changes required"]),
          ].join("\n") + "\n"
        );
        return 0;
      }

      case "concat": {
        const inputs = positional.slice(1);
        if (inputs.length < 2) {
          throw new Error(
            "Usage: cutbridge concat <timeline1> <timeline2> [...] [--gap 0] [--fps 30] [--no-chapters] [--to <fmt>] -o <out>"
          );
        }
        const timelines = inputs.map((p) => readTimelineFile(p).ir);
        const merged = concatTimelines(timelines, {
          name: typeof flags.name === "string" ? flags.name : undefined,
          targetFps: typeof flags.fps === "string" ? flags.fps : undefined,
          gapSec: typeof flags.gap === "string" ? Number(flags.gap) || 0 : 0,
          addChapterMarkers: !flags["no-chapters"],
        });

        const targetFmt = normalizeFormat(
          typeof flags.to === "string" ? flags.to : timelines[0]!.sourceFormat
        );
        const output = serializeTimeline(merged.ir, targetFmt);
        const outPath =
          typeof flags.out === "string"
            ? flags.out
            : inferDefaultOutputPath(inputs[0]!, targetFmt, "-concat");
        const written = await writeSerializedOutput(output, outPath);
        const dur = computeTimelineDuration(merged.ir);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                name: merged.ir.name,
                targetFormat: targetFmt,
                totalDurationSec: Math.round(toSeconds(dur) * 1000) / 1000,
                totalTimecode: formatTimecode(dur, merged.ir.fps),
                segmentOffsets: merged.segmentOffsets,
                writtenFiles: written,
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        process.stdout.write(
          [
            `✓ Concatenated ${timelines.length} timelines (${formatTimecode(dur, merged.ir.fps)} · ${toSeconds(dur).toFixed(2)}s)`,
            ...merged.segmentOffsets.map((s, i) => `  ${i + 1}. ${s.timecode}  ${s.name} (${s.startSec.toFixed(2)}s–${s.endSec.toFixed(2)}s)`),
            ...written.map((f) => `  Output: ${f}`),
          ].join("\n") + "\n"
        );
        return 0;
      }

      case "verify-sync": {
        const plan = positional[1] ?? (typeof flags.plan === "string" ? flags.plan : undefined);
        if (!plan) throw new Error("Usage: cutbridge verify-sync <plan.json> [--export <media>] [--json]");
        const report = verifySyncFile(plan, {
          exportPath: typeof flags.export === "string" ? flags.export : positional[2],
          references: typeof flags.references === "string" ? JSON.parse(readFileSync(flags.references, "utf8")) : undefined,
        });
        for (const flag of ["html", "markers-out", "fps", "start-tc"]) {
          if (flags[flag] !== undefined && (typeof flags[flag] !== "string" || !flags[flag].trim()))
            throw new Error("Pass a value for --" + flag + ".");
        }
        const clock: FixClock = {
          fps: typeof flags.fps === "string" ? parseFrameRateString(flags.fps) : undefined,
          startTimecode: typeof flags["start-tc"] === "string" ? flags["start-tc"] : undefined,
        };
        const outputs: { path: string; content: string }[] = [];
        if (typeof flags.html === "string")
          outputs.push({ path: flags.html, content: renderSyncHtml(report, clock) });
        const markers = flags["markers-out"];
        if (typeof markers === "string")
          outputs.push({ path: markers, content: serializeFixMarkers(report, fixFormat(markers), clock) });
        await writeSyncOutputs(outputs);
        if (!flags.json) for (const { path } of outputs) process.stdout.write("Saved " + path + "\n");
        if (flags.json) process.stdout.write(JSON.stringify(report, null, 2) + "\n");
        else {
          process.stdout.write("Sync " + report.status + " · " + report.sampleRate + " Hz · " + report.cuts.length + " cuts\n");
          for (const c of report.cuts) {
            process.stdout.write(c.id + " · " + c.track + " · " + c.status + (c.lockedByEditor ? " · locked" : "") + "\n");
            for (const f of c.findings) process.stdout.write("  [" + f.startSample + ", " + f.endSample + ") " +
              f.code + (f.matchedTrack ? " " + f.matchedTrack : "") +
              (f.offsetSamples !== undefined ? " " + f.offsetSamples + " samples (" + (f.offsetSamples * 1000 / report.sampleRate).toFixed(3) + " ms)" : "") + "\n");
          }
          for (const id of report.unavailable) process.stdout.write("Unavailable: " + id + "\n");
          for (const range of report.uncovered) process.stdout.write("Unchecked samples: " + range.join("–") + "\n");
        }
        return report.status === "pass" ? 0 : report.status === "review" ? 2 : 1;
      }

      case "doctor":
      case "batch": {
        const inputDir = positional[1];
        const toFlag = typeof flags.to === "string" ? flags.to : undefined;
        const outDir =
          typeof flags["out-dir"] === "string"
            ? flags["out-dir"]
            : typeof flags.out === "string"
              ? flags.out
              : undefined;
        if (cmd === "doctor") {
          if (!inputDir || !flags.plan) throw new Error("Usage: cutbridge doctor <dir> --plan [--to otio] [--json]");
          const plan = await doctorDirectory(inputDir, { to: toFlag ?? "otio", outDir,
            recursive: !flags["no-recursive"], ...relinkOptions(flags) });
          if (flags.json) process.stdout.write(JSON.stringify(plan, null, 2) + "\n");
          else {
            process.stdout.write("Read-only plan · " + plan.total + " timelines · " + plan.needsReview + " for review\n");
            for (const c of plan.collisions) process.stdout.write("Collision: " + c.path + " (" + c.inputs.join(", ") + ")\n");
            for (const item of plan.items) process.stdout.write(item.status + " " + item.relativeInput + " → " + item.outputPath +
              "\n" + JSON.stringify(item, null, 2) + "\n");
          }
          return flags.strict && (plan.collisions.length || plan.needsReview) ? 1 : 0;
        }
        if (!inputDir || !toFlag) {
          throw new Error(
            "Usage: cutbridge batch <inputDir> --to <fmt> --out-dir <outputDir> [--relink <dir>] [--fps 30] [--aspect 9:16] [--ripple-gaps] [--lint] [--json]"
          );
        }

        const report = await batchConvertDirectory(inputDir, {
          to: toFlag,
          strict: Boolean(flags.strict),
          outDir,
          recursive: !flags["no-recursive"],
          ...relinkOptions(flags),
          tcOffset: typeof flags["tc-offset"] === "string" ? flags["tc-offset"] : undefined,
          runLint: Boolean(flags.lint),
          transform: {
            targetFps: typeof flags.fps === "string" ? flags.fps : undefined,
            aspectRatio: typeof flags.aspect === "string" ? flags.aspect : undefined,
            reframeMode: flags.reframe === "letterbox" ? "letterbox" : "fill",
            rippleGaps: Boolean(flags["ripple-gaps"]),
            onlyTracks: splitCsvFlag(flags.only),
            excludeTracks: splitCsvFlag(flags.exclude),
          },
        });

        if (flags.json) {
          process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
          return report.failed > 0 ? 1 : 0;
        }

        const lines = [
          `Batch Convert (${report.targetFormat}): ${report.succeeded}/${report.total} succeeded, ${report.failed} failed (${report.durationMs}ms)`,
        ];
        for (const c of report.collisions) lines.push("  Collision: " + c.path + " (" + c.inputs.join(", ") + ")");
        for (const item of report.items) {
          if (item.relink?.ambiguous.length) lines.push(JSON.stringify(item.relink.ambiguous, null, 2));
          if (item.status === "ok") {
            const lintPart =
              item.lintErrors !== undefined
                ? ` · lint ${item.lintErrors}e/${item.lintWarnings}w`
                : "";
            lines.push(
              `  ✓ ${item.relativeInput} (${item.sourceFormat} → ${item.targetFormat}, score ${item.fidelityScore}/100${lintPart})`
            );
          } else {
            lines.push(`  ✖ ${item.relativeInput}: ${item.error}`);
          }
        }
        process.stdout.write(`${lines.join("\n")}\n`);
        return report.failed > 0 ? 1 : 0;
      }

      case "chapters": {
        const input = positional[1];
        if (!input) throw new Error("Usage: cutbridge chapters <file> [--format youtube|bilibili|json] [--from-clips]");
        const format = (flags.format ?? "youtube") as ChapterFormat;
        const { ir } = readTimelineFile(input, { format: flags.from as FormatAlias | undefined });
        const result = exportChapters(ir, format, Boolean(flags["from-clips"]));
        const content = flags.json || format === "json" ? JSON.stringify(result, null, 2) + "\n" : result.text;
        for (const warning of result.warnings) process.stderr.write("Warning: " + warning + "\n");
        const blocked = Boolean(flags.strict && !result.valid);
        if (typeof flags.out === "string") {
          if (!blocked) await writeFile(flags.out, content, { flag: "wx" });
        } else process.stdout.write(content);
        return blocked || !result.chapters.length ? 1 : 0;
      }

      case "subtitles": {
        const input = positional[1];
        if (!input) {
          throw new Error("Usage: cutbridge subtitles <input> [--format srt|vtt|ass] [-o <output>]");
        }
        const { ir } = readTimelineFile(input);
        const flagFmt = typeof flags.format === "string" ? flags.format.toLowerCase() : "";
        const outLower = typeof flags.out === "string" ? flags.out.toLowerCase() : "";
        const fmt: SubtitleFormat =
          flagFmt === "ass" || outLower.endsWith(".ass")
            ? "ass"
            : flagFmt === "vtt" || outLower.endsWith(".vtt")
              ? "vtt"
              : "srt";
        const content =
          fmt === "ass" ? serializeAss(ir) : fmt === "vtt" ? serializeVtt(ir) : serializeSrt(ir);

        if (typeof flags.out === "string") {
          const outAbs = resolve(flags.out);
          await writeFile(outAbs, content, { flag: "wx" });
          process.stdout.write(
            `✓ Extracted ${getSubtitleClips(ir).length} ${fmt.toUpperCase()} cue(s) → ${outAbs}\n`
          );
        } else {
          process.stdout.write(content);
        }
        return 0;
      }

      case "inject-subs": {
        const timelineInput = positional[1];
        const subsInput = positional[2];
        if (!timelineInput || !subsInput) {
          throw new Error(
            "Usage: cutbridge inject-subs <timeline> <subs.srt|vtt|ass> [--mode replace|append] [--to <fmt>] [-o <output>]"
          );
        }
        const { ir: baseIr } = readTimelineFile(timelineInput);
        const subsAbs = resolve(subsInput);
        const subsText = readFileSync(subsAbs, "utf8");
        const subFmt =
          typeof flags.format === "string" &&
          ["srt", "vtt", "ass"].includes(flags.format.toLowerCase())
            ? (flags.format.toLowerCase() as SubtitleFormat)
            : detectSubtitleFormat(subsText, subsAbs);
        const mode = flags.mode === "append" ? "append" : "replace";
        const updatedIr = injectSubtitles(baseIr, subsText, subFmt, mode);

        const targetFmt = normalizeFormat(
          typeof flags.to === "string" ? flags.to : baseIr.sourceFormat
        );
        const output = serializeTimeline(updatedIr, targetFmt);
        const outPath =
          typeof flags.out === "string"
            ? flags.out
            : inferDefaultOutputPath(timelineInput, targetFmt, "-subtitled");
        const written = await writeSerializedOutput(output, outPath);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                subtitleFormat: subFmt,
                mode,
                cueCount: getSubtitleClips(updatedIr).length,
                targetFormat: targetFmt,
                writtenFiles: written,
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        process.stdout.write(
          [
            `✓ Injected ${getSubtitleClips(updatedIr).length} ${subFmt.toUpperCase()} cue(s) (${mode}) → ${targetFmt}`,
            ...written.map((f) => `  Output: ${f}`),
          ].join("\n") + "\n"
        );
        return 0;
      }

      case "markers": {
        const subCmd = positional[1];
        if (!subCmd) {
          throw new Error(
            "Usage:\n  cutbridge markers export <timeline> [-o <markers.csv>]\n  cutbridge markers import <timeline> <markers.csv> [--mode merge|replace] [--to <fmt>] [-o <out>]\n  cutbridge markers list <timeline> [--json]"
          );
        }

        if (subCmd === "export") {
          const input = positional[2];
          if (!input) throw new Error("Usage: cutbridge markers export <timeline> [-o <markers.csv>]");
          const { ir } = readTimelineFile(input);
          const csv = serializeMarkersCsv(ir);
          if (typeof flags.out === "string") {
            const outAbs = resolve(flags.out);
            await writeFile(outAbs, csv, { flag: "wx" });
            process.stdout.write(`✓ Exported ${ir.markers.length} marker(s) → ${outAbs}\n`);
          } else {
            process.stdout.write(csv);
          }
          return 0;
        }

        if (subCmd === "import") {
          const timelineInput = positional[2];
          const csvInput = positional[3];
          if (!timelineInput || !csvInput) {
            throw new Error(
              "Usage: cutbridge markers import <timeline> <markers.csv> [--mode merge|replace] [--to <fmt>] [-o <out>]"
            );
          }
          const { ir: baseIr } = readTimelineFile(timelineInput);
          const csvText = readFileSync(resolve(csvInput), "utf8");
          const mode = flags.mode === "replace" ? "replace" : "merge";
          const updatedIr = importMarkersCsv(baseIr, csvText, mode);
          const targetFmt = normalizeFormat(
            typeof flags.to === "string" ? flags.to : baseIr.sourceFormat
          );
          const output = serializeTimeline(updatedIr, targetFmt);
          const outPath =
            typeof flags.out === "string"
              ? flags.out
              : inferDefaultOutputPath(timelineInput, targetFmt, "-markers");
          const written = await writeSerializedOutput(output, outPath);

          if (flags.json) {
            process.stdout.write(
              `${JSON.stringify(
                {
                  mode,
                  markerCount: updatedIr.markers.length,
                  targetFormat: targetFmt,
                  writtenFiles: written,
                },
                null,
                2
              )}\n`
            );
            return 0;
          }

          process.stdout.write(
            [
              `✓ Imported Resolve Marker CSV (${mode}, ${updatedIr.markers.length} total markers) → ${targetFmt}`,
              ...written.map((f) => `  Output: ${f}`),
            ].join("\n") + "\n"
          );
          return 0;
        }

        if (subCmd === "list") {
          const input = positional[2];
          if (!input) throw new Error("Usage: cutbridge markers list <timeline> [--json]");
          const { ir } = readTimelineFile(input);
          if (flags.json) {
            process.stdout.write(
              `${JSON.stringify(
                ir.markers.map((m) => ({
                  id: m.id,
                  timecode: formatTimecode(m.time, ir.fps),
                  timeSec: Math.round(toSeconds(m.time) * 1000) / 1000,
                  color: m.color,
                  name: m.name,
                  note: m.note,
                })),
                null,
                2
              )}\n`
            );
            return 0;
          }
          if (ir.markers.length === 0) {
            process.stdout.write("No markers found.\n");
            return 0;
          }
          for (const m of ir.markers) {
            process.stdout.write(
              `  ${formatTimecode(m.time, ir.fps)}  [${m.color}]  ${m.name}${m.note ? ` — ${m.note}` : ""}\n`
            );
          }
          return 0;
        }

        // Shorthand: `cutbridge markers <timeline> -o markers.csv` defaults to export
        const { ir } = readTimelineFile(subCmd);
        const csv = serializeMarkersCsv(ir);
        if (typeof flags.out === "string") {
          const outAbs = resolve(flags.out);
          await writeFile(outAbs, csv, { flag: "wx" });
          process.stdout.write(`✓ Exported ${ir.markers.length} marker(s) → ${outAbs}\n`);
        } else {
          process.stdout.write(csv);
        }
        return 0;
      }

      case "scan": {
        const rootDir = positional[1];
        const result = scanLocalDrafts(rootDir);
        if (flags.json) {
          process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
          return 0;
        }
        if (result.drafts.length === 0) {
          process.stdout.write(
            `No CapCut / Jianying drafts found${rootDir ? ` in ${resolve(rootDir)}` : " in default OS locations"}.\n`
          );
          return 0;
        }
        process.stdout.write(`Found ${result.drafts.length} draft(s):\n`);
        for (const d of result.drafts) {
          const badge =
            d.status === "ready"
              ? "READY"
              : d.status === "encrypted_with_fallback"
                ? "ENCRYPTED (template.json fallback)"
                : d.status === "unreadable" ? "UNREADABLE" : "ENCRYPTED";
          const meta = [
            d.app,
            d.durationSec !== undefined ? `${d.durationSec}s` : undefined,
            d.fps !== undefined ? `${d.fps}fps` : undefined,
            d.trackCount !== undefined ? `${d.trackCount} tracks` : undefined,
          ]
            .filter(Boolean)
            .join(" · ");
          process.stdout.write(`  [${badge}] ${d.name} (${meta})\n    ${d.folderPath}\n`);
        }
        return 0;
      }

      case "ui": {
        const port = typeof flags.port === "string" ? Number(flags.port) || 7878 : 7878;
        const host = typeof flags.host === "string" ? flags.host : "127.0.0.1";
        const preloadPath = typeof flags.load === "string" ? flags.load : undefined;
        const server = await startUiServer({ port, host, preloadPath });
        process.stdout.write(
          `CutBridge Visual Timeline Studio running at ${server.url}\nPress Ctrl+C to stop.\n`
        );
        await new Promise<void>((resolvePromise) => {
          const shutdown = () => {
            server.close().then(() => resolvePromise());
          };
          process.on("SIGINT", shutdown);
          process.on("SIGTERM", shutdown);
        });
        return 0;
      }

      case "mcp": {
        startMcpStdioServer();
        await new Promise<void>(() => {
          // Keep process alive until stdin closes
        });
        return 0;
      }

      default:
        throw new Error(`Unknown command "${cmd}". Run \`cutbridge --help\` for usage.`);
    }
  } catch (err) {
    if (err instanceof ConformDriftError && flags.json) {
      process.stdout.write(`${JSON.stringify({ error: err.message, diagnostics: err.diagnostics, writtenFiles: [] })}\n`);
      return 1;
    }
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
}

// Run when executed directly as CLI binary
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith("cli.js") ||
    process.argv[1].endsWith("cli.ts") ||
    process.argv[1].endsWith("cutbridge"));

if (isMain) {
  runCli(process.argv.slice(2)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
}
