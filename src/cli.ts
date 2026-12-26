/**
 * CutBridge CLI (`cutbridge`).
 *
 * Commands:
 *   cutbridge inspect <input> [--to <fmt>] [--check-media] [--json]
 *   cutbridge convert <input> --to <fmt> -o <output> [--relink <dir>] [--tc-offset <tc>] [--no-markers] [--json]
 *   cutbridge diff <old> <new> [--html <out.html>] [--json] [--no-color]
 *   cutbridge subtitles <input> [--format srt|vtt] [-o <out.srt>]
 *   cutbridge scan [rootDir] [--json]
 *   cutbridge ui [--port 7878] [--host 127.0.0.1] [--load <path>]
 *   cutbridge mcp
 */
import { writeFile } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { serializeSrt, serializeVtt } from "./adapters/subtitles.js";
import { diffTimelines, formatDiffTerminal, renderDiffHtml } from "./core/diff.js";
import { auditConversionFidelity, type FidelityReport } from "./core/fidelity.js";
import {
  type FormatAlias,
  convertTimeline,
  normalizeFormat,
  readTimelineFile,
  writeSerializedOutput,
} from "./core/formats.js";
import { computeTimelineDuration, getSubtitleClips } from "./core/ir.js";
import { formatTimecode, frameRateToNumber, toSeconds } from "./core/rational.js";
import { scanLocalDrafts } from "./core/scanner.js";
import { startMcpStdioServer } from "./mcp/server.js";
import { startUiServer } from "./ui/server.js";

const VERSION = "0.1.0";

const HELP_TEXT = `
cutbridge v${VERSION} — Pandoc + git diff for Video Timelines

Usage:
  cutbridge inspect <input> [options]          Inspect timeline tracks, clips & Fidelity Doctor report
  cutbridge convert <input> --to <fmt> -o <out> Convert bidirectionally between NLE timeline formats
  cutbridge diff <old> <new> [options]         Visual & terminal git diff across ANY two timelines
  cutbridge subtitles <input> [options]        Extract SRT or WebVTT captions from any timeline
  cutbridge scan [dir] [--json]                Auto-detect local CapCut / Jianying Desktop drafts
  cutbridge ui [--port 7878] [--load <file>]   Launch local Visual Timeline Inspector & Converter UI
  cutbridge mcp                                Start built-in stdio MCP server (5 agent tools)

Supported Formats (--from / --to):
  capcut (jianying)   CapCut / Jianying Desktop draft folder (draft_content.json + draft_meta_info.json)
  fcpxml (resolve)    DaVinci Resolve & Final Cut Pro FCPXML v1.10 (.fcpxml)
  xmeml  (premiere)   Adobe Premiere Pro & DaVinci Resolve FCP7 XML (.xml)
  otio                OpenTimelineIO JSON (.otio)
  edl                 CMX 3600 EDL (.edl)
  manifest            Cross-repo shot-manifest.json v1.0 (ClipForge / HotClip / Dramake)
  srt / vtt           SubRip & WebVTT subtitle tracks

Examples:
  cutbridge convert ./my-capcut-draft --to fcpxml -o ./resolve.fcpxml
  cutbridge convert ./my-capcut-draft --to premiere -o ./premiere.xml --relink ./footage
  cutbridge diff ./draft-v1/draft_content.json ./edited-in-resolve.fcpxml --html ./diff.html
  cutbridge subtitles ./my-capcut-draft -o ./captions.srt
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
    "no-color",
    "check-media",
  ]);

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
          if (next && !next.startsWith("-")) {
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
        if (next && !next.startsWith("-")) {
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

function inferDefaultOutputPath(inputPath: string, targetFormat: FormatAlias): string {
  const fmt = normalizeFormat(targetFormat);
  const base = basename(inputPath, extname(inputPath)) || "timeline";
  if (fmt === "capcut") return resolve(`${base}-capcut-draft`);
  const extMap: Record<string, string> = {
    fcpxml: ".fcpxml",
    xmeml: ".xml",
    otio: ".otio",
    edl: ".edl",
    manifest: ".shot-manifest.json",
    srt: ".srt",
    vtt: ".vtt",
  };
  return resolve(`${base}${extMap[fmt] ?? ".out"}`);
}

export async function runCli(argv: string[]): Promise<number> {
  const { positional, flags } = parseArgv(argv);
  const cmd = positional[0];
  const useColor = !flags["no-color"] && process.stdout.isTTY !== false;

  if (!cmd || flags.help || cmd === "help") {
    process.stdout.write(`${HELP_TEXT.trimStart()}\n`);
    return 0;
  }

  if (flags.version || cmd === "version") {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  try {
    switch (cmd) {
      case "inspect": {
        const input = positional[1];
        if (!input) throw new Error("Usage: cutbridge inspect <input> [--to <fmt>] [--json]");
        const { ir, resolvedFilePath } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const targetFmt = normalizeFormat(typeof flags.to === "string" ? flags.to : "fcpxml");
        const report = auditConversionFidelity(ir, targetFmt, {
          checkMediaExists: Boolean(flags["check-media"]),
        });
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
                fidelityReport: report,
              },
              null,
              2
            )}\n`
          );
          return 0;
        }

        const lines = [
          `Timeline: ${ir.name} (${ir.sourceFormat})`,
          `Source:   ${resolvedFilePath}`,
          `Specs:    ${ir.width}x${ir.height} · ${Math.round(frameRateToNumber(ir.fps) * 1000) / 1000} fps (${ir.fps.num}/${ir.fps.den}) · Duration ${formatTimecode(duration, ir.fps)} (${toSeconds(duration).toFixed(2)}s)`,
          `Tracks:   ${ir.tracks.map((t) => `${t.name}[${t.kind}:${t.clips.length}]`).join(", ")}`,
          `Assets:   ${ir.assets.length} · Markers: ${ir.markers.length} · Subtitles: ${getSubtitleClips(ir).length}`,
          "",
          formatFidelityTerminal(report, useColor),
        ];
        process.stdout.write(`${lines.join("\n")}\n`);
        return 0;
      }

      case "convert": {
        const input = positional[1];
        const toFlag = typeof flags.to === "string" ? flags.to : undefined;
        if (!input || !toFlag) {
          throw new Error(
            "Usage: cutbridge convert <input> --to <capcut|fcpxml|xmeml|otio|edl|manifest|srt|vtt> [-o <output>]"
          );
        }
        const { ir: sourceIr } = readTimelineFile(input, {
          format: typeof flags.from === "string" ? (flags.from as FormatAlias) : undefined,
        });
        const result = convertTimeline(sourceIr, {
          to: toFlag as FormatAlias,
          injectDowngradeMarkers: !flags["no-markers"],
          relinkDir: typeof flags.relink === "string" ? flags.relink : undefined,
          tcOffset: typeof flags["tc-offset"] === "string" ? flags["tc-offset"] : undefined,
          checkMediaExists: Boolean(flags["check-media"] || flags.relink),
          sourceTool: typeof flags["source-tool"] === "string" ? flags["source-tool"] : undefined,
        });

        const outPath =
          typeof flags.out === "string"
            ? flags.out
            : inferDefaultOutputPath(input, toFlag as FormatAlias);
        const written = await writeSerializedOutput(result.output, outPath);

        if (flags.json) {
          process.stdout.write(
            `${JSON.stringify(
              {
                sourceFormat: sourceIr.sourceFormat,
                targetFormat: result.output.format,
                writtenFiles: written,
                relink: result.relink
                  ? {
                      relinkedCount: result.relink.relinkedCount,
                      unresolvedPaths: result.relink.unresolvedPaths,
                    }
                  : undefined,
                fidelityReport: result.report,
              },
              null,
              2
            )}\n`
          );
          return 0;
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
          await writeFile(htmlOut, renderDiffHtml(diff), "utf8");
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

      case "subtitles": {
        const input = positional[1];
        if (!input) {
          throw new Error("Usage: cutbridge subtitles <input> [--format srt|vtt] [-o <output>]");
        }
        const { ir } = readTimelineFile(input);
        const fmt =
          typeof flags.format === "string" && flags.format.toLowerCase() === "vtt"
            ? "vtt"
            : typeof flags.out === "string" && flags.out.toLowerCase().endsWith(".vtt")
              ? "vtt"
              : "srt";
        const content = fmt === "vtt" ? serializeVtt(ir) : serializeSrt(ir);

        if (typeof flags.out === "string") {
          const outAbs = resolve(flags.out);
          await writeFile(outAbs, content, "utf8");
          process.stdout.write(
            `✓ Extracted ${getSubtitleClips(ir).length} ${fmt.toUpperCase()} cue(s) → ${outAbs}\n`
          );
        } else {
          process.stdout.write(content);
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
                : "ENCRYPTED";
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
    if (code !== 0) process.exit(code);
  });
}
