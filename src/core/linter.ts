/**
 * Deterministic NLE Pre-Delivery Timeline Linter (`cutbridge lint <timeline>`).
 *
 * Catches real editorial delivery defects BEFORE rendering or handing off to
 * DaVinci Resolve / Premiere Pro / Final Cut Pro:
 * 1. `flash-gap`: 1–3 frame accidental black frames / flash gaps on video tracks
 * 2. `clip-overlap`: same-track overlapping clips
 * 3. `source-out-of-bounds`: negative sourceIn, zero/negative trim, or sourceOut > asset duration
 * 4. `mixed-framerate`: asset native fps mismatch or off-grid sub-frame edit points
 * 5. `muted-master-track`: muted primary V1 / A1 master track or all clips disabled
 * 6. `offline-media`: missing / empty / unresolved local media file paths
 * 7. `subtitle-high-cps`: unreadable caption speed (>25 chars/sec by default)
 * 8. `subtitle-flash-caption`: sub-readable flash captions (<0.6s by default)
 */
import { missingLocalFile } from "./media-path.js";
import { type TimelineFormat, type TimelineIR } from "./ir.js";
import {
  compareRational,
  formatTimecode,
  frameRateToNumber,
  subRational,
  toFrames,
  toSeconds,
} from "./rational.js";

export type LintSeverity = "error" | "warning" | "info";

export type LintRuleId =
  | "flash-gap"
  | "clip-overlap"
  | "source-out-of-bounds"
  | "mixed-framerate"
  | "muted-master-track"
  | "offline-media"
  | "subtitle-high-cps"
  | "subtitle-flash-caption";

export interface LintIssue {
  ruleId: LintRuleId;
  severity: LintSeverity;
  message: string;
  trackId?: string;
  trackName?: string;
  clipId?: string;
  clipName?: string;
  timeSec?: number;
  endSec?: number;
  timecode?: string;
  suggestion?: string;
  details?: Record<string, unknown>;
}

export interface LintReport {
  timelineName: string;
  sourceFormat: TimelineFormat;
  fps: number;
  passed: boolean;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  issueCount: number;
  issues: LintIssue[];
}

export interface LintOptions {
  /** Verify local referenced media files exist on disk (default: false for pure-memory linting). */
  checkMediaExists?: boolean;
  mediaRoot?: string;
  /** Maximum characters per second before flagging subtitle readability (default: 25). */
  maxSubtitleCps?: number;
  /** Minimum subtitle duration in seconds before flagging flash captions (default: 0.6). */
  minSubtitleDurationSec?: number;
  /** Maximum gap length in frames considered an accidental flash black frame (default: 3). */
  maxFlashGapFrames?: number;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Run all deterministic pre-delivery NLE lint rules on a `TimelineIR`. */
export function lintTimeline(ir: TimelineIR, opts?: LintOptions): LintReport {
  const maxCps = opts?.maxSubtitleCps ?? 25;
  const minSubDurSec = opts?.minSubtitleDurationSec ?? 0.6;
  const maxFlashGapFrames = opts?.maxFlashGapFrames ?? 3;
  const checkMediaExists = Boolean(opts?.checkMediaExists);

  const fpsNum = frameRateToNumber(ir.fps);
  const frameSec = 1 / Math.max(1, fpsNum);
  const issues: LintIssue[] = [];
  const assetById = new Map(ir.assets.map((a) => [a.id, a]));

  // 1. Offline / missing media asset checks
  const flaggedPaths = new Set<string>();
  for (const asset of ir.assets) {
    const missingEmpty = !asset.path || !asset.path.trim();
    const missingMarked = Boolean(asset.missing);
    const missingDisk = checkMediaExists && !missingEmpty && missingLocalFile(asset.path, opts?.mediaRoot);

    if (missingEmpty || missingMarked || missingDisk) {
      const key = asset.path || asset.id;
      if (!flaggedPaths.has(key)) {
        flaggedPaths.add(key);
        issues.push({
          ruleId: "offline-media",
          severity: missingDisk || missingEmpty ? "error" : "warning",
          message: missingEmpty
            ? `Media asset "${asset.name}" has an empty source path.`
            : `Offline media path not found on disk: "${asset.path}" (${asset.name}).`,
          suggestion: "Run `cutbridge convert <input> --relink <media-dir>` to relink offline files by filename.",
          details: { assetId: asset.id, path: asset.path },
        });
      }
    }

    // 2. Asset-level mixed frame rate mismatch
    if (asset.fps) {
      const assetFps = frameRateToNumber(asset.fps);
      if (Math.abs(assetFps - fpsNum) > 0.05) {
        issues.push({
          ruleId: "mixed-framerate",
          severity: "warning",
          message: `Asset "${asset.name}" is ${round3(assetFps)} fps inside a ${round3(fpsNum)} fps timeline.`,
          suggestion: `Run \`cutbridge transform <input> --fps ${round3(fpsNum)}\` or conform footage before color/delivery.`,
          details: { assetId: asset.id, assetFps: round3(assetFps), timelineFps: round3(fpsNum) },
        });
      }
    }
  }

  // Per-track rules
  for (const track of ir.tracks) {
    const isMasterTrack =
      (track.kind === "video" && track.index === 0) ||
      ((track.kind === "audio" || track.kind === "voiceover") && track.index === 0);

    // 3. Muted master track / all clips disabled on master track
    if (isMasterTrack && track.clips.length > 0) {
      const allDisabled = track.clips.every((c) => !c.enabled);
      if (track.muted || allDisabled) {
        issues.push({
          ruleId: "muted-master-track",
          severity: "warning",
          trackId: track.id,
          trackName: track.name,
          timeSec: 0,
          timecode: formatTimecode(track.clips[0]!.timelineIn, ir.fps),
          message: track.muted
            ? `Master track "${track.name}" is muted.`
            : `All ${track.clips.length} clip(s) on master track "${track.name}" are disabled.`,
          suggestion: "Unmute or re-enable master track before final export.",
        });
      }
    }

    const sorted = [...track.clips].sort((a, b) => compareRational(a.timelineIn, b.timelineIn));

    for (let i = 0; i < sorted.length; i++) {
      const clip = sorted[i]!;
      const startSec = toSeconds(clip.timelineIn);
      const endSec = toSeconds(clip.timelineOut);
      const durSec = endSec - startSec;
      const tcIn = formatTimecode(clip.timelineIn, ir.fps);

      if (checkMediaExists && ir.sourceFormat === "manifest" && track.kind === "video" && !clip.assetId && !clip.sourcePath) {
        issues.push({ ruleId: "offline-media", severity: "error", clipId: clip.id, timecode: tcIn,
          message: `Shot "${clip.name}" has no source_uri.`, suggestion: "Link the shot to its source file." });
      }

      // 4. Same-track clip overlaps & 1-3 frame flash gaps
      if (i > 0) {
        const prev = sorted[i - 1]!;
        const prevEndSec = toSeconds(prev.timelineOut);
        const gapSec = startSec - prevEndSec;

        if (gapSec < -0.001) {
          const overlapMs = Math.round(Math.abs(gapSec) * 1000);
          issues.push({
            ruleId: "clip-overlap",
            severity: "error",
            trackId: track.id,
            trackName: track.name,
            clipId: clip.id,
            clipName: clip.name,
            timeSec: round3(startSec),
            endSec: round3(prevEndSec),
            timecode: tcIn,
            message: `Clip "${clip.name}" overlaps previous clip "${prev.name}" by ${overlapMs}ms on ${track.name}.`,
            suggestion: "Trim outgoing or incoming edit point to eliminate same-track overlap.",
            details: { prevClipId: prev.id, overlapMs },
          });
        } else if (track.kind === "video" && gapSec > 0.0005) {
          const gapFramesExact = gapSec * fpsNum;
          const gapFrames = Math.max(1, Math.round(gapFramesExact));
          if (gapFrames >= 1 && gapFrames <= maxFlashGapFrames && gapFramesExact <= maxFlashGapFrames + 0.25) {
            issues.push({
              ruleId: "flash-gap",
              severity: "warning",
              trackId: track.id,
              trackName: track.name,
              clipId: clip.id,
              clipName: clip.name,
              timeSec: round3(prevEndSec),
              endSec: round3(startSec),
              timecode: formatTimecode(prev.timelineOut, ir.fps),
              message: `${gapFrames}-frame flash gap (${Math.round(gapSec * 1000)}ms black frame) between "${prev.name}" and "${clip.name}" on ${track.name}.`,
              suggestion: "Run `cutbridge transform <input> --ripple-gaps` to close accidental flash gaps.",
              details: { gapFrames, gapMs: Math.round(gapSec * 1000), prevClipId: prev.id },
            });
          }
        }
      }

      // 5. Source out-of-bounds trim checks (non-subtitle clips)
      if (track.kind !== "subtitle") {
        const srcInSec = toSeconds(clip.sourceIn);
        const srcOutSec = toSeconds(clip.sourceOut);
        const asset = clip.assetId ? assetById.get(clip.assetId) : undefined;

        if (srcInSec < -0.0005 || srcOutSec <= srcInSec) {
          issues.push({
            ruleId: "source-out-of-bounds",
            severity: "error",
            trackId: track.id,
            trackName: track.name,
            clipId: clip.id,
            clipName: clip.name,
            timeSec: round3(startSec),
            endSec: round3(endSec),
            timecode: tcIn,
            message: `Clip "${clip.name}" has invalid source trim range (${round3(srcInSec)}s → ${round3(srcOutSec)}s).`,
            suggestion: "Ensure sourceIn >= 0 and sourceOut > sourceIn.",
            details: { sourceInSec: round3(srcInSec), sourceOutSec: round3(srcOutSec) },
          });
        } else if (asset) {
          const assetDurSec = toSeconds(asset.duration);
          // Allow 1-frame rounding tolerance
          if (assetDurSec > 0 && srcOutSec > assetDurSec + frameSec * 1.1) {
            issues.push({
              ruleId: "source-out-of-bounds",
              severity: "error",
              trackId: track.id,
              trackName: track.name,
              clipId: clip.id,
              clipName: clip.name,
              timeSec: round3(startSec),
              endSec: round3(endSec),
              timecode: tcIn,
              message: `Clip "${clip.name}" trims past media end (${round3(srcOutSec)}s > asset duration ${round3(assetDurSec)}s).`,
              suggestion: "Shorten clip out-point or relink full-length master media.",
              details: { sourceOutSec: round3(srcOutSec), assetDurationSec: round3(assetDurSec) },
            });
          }
        }

        // 6. Off-grid sub-frame edit points (mixed frame rate signal on video tracks)
        if (track.kind === "video" || track.kind === "overlay") {
          const exactInFrames = startSec * fpsNum;
          const exactOutFrames = endSec * fpsNum;
          const inOff = Math.abs(exactInFrames - Math.round(exactInFrames));
          const outOff = Math.abs(exactOutFrames - Math.round(exactOutFrames));
          if (inOff > 0.15 || outOff > 0.15) {
            issues.push({
              ruleId: "mixed-framerate",
              severity: "warning",
              trackId: track.id,
              trackName: track.name,
              clipId: clip.id,
              clipName: clip.name,
              timeSec: round3(startSec),
              endSec: round3(endSec),
              timecode: tcIn,
              message: `Clip "${clip.name}" edit points fall off the ${round3(fpsNum)} fps frame grid (fractional frame drift: ${round3(Math.max(inOff, outOff))}f).`,
              suggestion: `Run \`cutbridge transform <input> --fps ${round3(fpsNum)}\` to snap edits cleanly to the frame grid.`,
              details: { frameDrift: round3(Math.max(inOff, outOff)), clipFrames: toFrames(subRational(clip.timelineOut, clip.timelineIn), ir.fps) },
            });
          }
        }
      }

      // 7 & 8. Subtitle readability rules: flash captions (<0.6s) & high CPS (>25 chars/sec)
      if (track.kind === "subtitle" && clip.text) {
        const cleanText = clip.text.replace(/\s+/g, " ").trim();
        if (durSec < minSubDurSec) {
          issues.push({
            ruleId: "subtitle-flash-caption",
            severity: "warning",
            trackId: track.id,
            trackName: track.name,
            clipId: clip.id,
            clipName: clip.name,
            timeSec: round3(startSec),
            endSec: round3(endSec),
            timecode: tcIn,
            message: `Flash caption (${round3(durSec)}s < ${minSubDurSec}s min): "${cleanText.slice(0, 48)}"`,
            suggestion: `Extend subtitle duration to at least ${minSubDurSec}s or merge with an adjacent cue.`,
            details: { durationSec: round3(durSec), minSubtitleDurationSec: minSubDurSec },
          });
        }
        if (durSec > 0) {
          const charCount = Array.from(cleanText).length;
          const cps = charCount / durSec;
          if (cps > maxCps) {
            issues.push({
              ruleId: "subtitle-high-cps",
              severity: "warning",
              trackId: track.id,
              trackName: track.name,
              clipId: clip.id,
              clipName: clip.name,
              timeSec: round3(startSec),
              endSec: round3(endSec),
              timecode: tcIn,
              message: `Subtitle reading speed too fast (${cps.toFixed(1)} chars/sec > ${maxCps} CPS limit): "${cleanText.slice(0, 48)}"`,
              suggestion: "Split caption into two cues, shorten wording, or extend end time.",
              details: { cps: round3(cps), charCount, durationSec: round3(durSec), maxSubtitleCps: maxCps },
            });
          }
        }
      }
    }
  }

  // Sort deterministically by severity (error -> warning -> info), then timeSec
  const sevRank = (s: LintSeverity) => (s === "error" ? 0 : s === "warning" ? 1 : 2);
  issues.sort((a, b) => {
    const d = sevRank(a.severity) - sevRank(b.severity);
    if (d !== 0) return d;
    return (a.timeSec ?? 0) - (b.timeSec ?? 0);
  });

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const infoCount = issues.filter((i) => i.severity === "info").length;

  return {
    timelineName: ir.name,
    sourceFormat: ir.sourceFormat,
    fps: round3(fpsNum),
    passed: errorCount === 0,
    errorCount,
    warningCount,
    infoCount,
    issueCount: issues.length,
    issues,
  };
}

/** Render a crisp terminal report for `cutbridge lint`. */
export function formatLintTerminal(report: LintReport, useColor = true): string {
  const c = (code: string, text: string) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
  const bold = (s: string) => c("1", s);
  const dim = (s: string) => c("2", s);
  const green = (s: string) => c("32", s);
  const yellow = (s: string) => c("33", s);
  const red = (s: string) => c("31", s);

  const statusBadge =
    report.errorCount > 0
      ? red(`FAIL (${report.errorCount} error, ${report.warningCount} warning)`)
      : report.warningCount > 0
        ? yellow(`WARN (0 error, ${report.warningCount} warning)`)
        : green("PASS (0 issues)");

  const lines: string[] = [
    `${bold("cutbridge lint")}  ${report.timelineName} (${report.sourceFormat}, ${report.fps}fps) — ${statusBadge}`,
  ];

  if (report.issues.length === 0) {
    lines.push(green("✓ Timeline passed all pre-delivery NLE checks."));
    return lines.join("\n");
  }

  lines.push("");
  for (const issue of report.issues) {
    const tag =
      issue.severity === "error"
        ? red("ERROR")
        : issue.severity === "warning"
          ? yellow("WARN ")
          : dim("INFO ");
    const loc = [issue.trackName, issue.timecode].filter(Boolean).join(" @ ");
    lines.push(`  ${tag}  ${dim(`[${issue.ruleId}]`)} ${loc ? `${dim(loc)}  ` : ""}${issue.message}`);
    if (issue.suggestion) {
      lines.push(`         ${dim(`↳ ${issue.suggestion}`)}`);
    }
  }

  return lines.join("\n");
}
