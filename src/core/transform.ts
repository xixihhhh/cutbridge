/**
 * Programmatic Timeline Transform, Multi-Timeline Concat & Batch Conversion Pipeline.
 *
 * - `transformTimeline`: conform frame rate (29.97 -> 30, 24 -> 30), reframe aspect ratio
 *   (16:9 -> 9:16 fill / letterbox), auto-ripple-delete gaps, strip/isolate tracks.
 * - `concatTimelines`: merge multiple timelines end-to-end with exact rational timecode recalculation.
 * - `batchConvertDirectory`: batch-convert a directory of timelines / CapCut drafts with summary report.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve } from "node:path";
import {
  type TimelineIR,
  type TimelineTrack,
  type TrackKind,
  cloneTimelineIR,
  computeAspectRatio,
  computeTimelineDuration,
  dimensionsFromAspectRatio,
  normalizeTimelineIR,
} from "./ir.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  formatTimecode,
  frameRateToNumber,
  fromFrames,
  fromSeconds,
  parseFrameRateString,
  snapToFrame,
  subRational,
  toSeconds,
  zeroTime,
} from "./rational.js";

export type ReframeMode = "fill" | "letterbox";

export interface TransformOptions {
  /** Target frame rate (e.g. "30", "29.97", "24", "23.976", or FrameRate object). */
  targetFps?: string | FrameRate;
  /** Target aspect ratio (e.g. "9:16", "16:9", "1:1", "4:5", or "1080x1920"). */
  aspectRatio?: string;
  /** How to adapt video/overlay scale when aspect ratio changes (default: "fill"). */
  reframeMode?: ReframeMode;
  /** Close gaps on primary video track (and ripple-shift downstream tracks/markers). */
  rippleGaps?: boolean;
  /** Keep only specified track kinds (supports "audio" matching audio/voiceover/bgm). */
  onlyTracks?: string[];
  /** Exclude specified track kinds. */
  excludeTracks?: string[];
}

export interface TransformResult {
  ir: TimelineIR;
  changes: string[];
  stats: {
    fpsBefore: number;
    fpsAfter: number;
    resolutionBefore: string;
    resolutionAfter: string;
    gapsRemovedCount: number;
    gapsRemovedSec: number;
    tracksBefore: number;
    tracksAfter: number;
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function parseDimensions(spec: string): { width: number; height: number } {
  const clean = spec.trim().toLowerCase();
  const wh = clean.match(/^(\d+)\s*x\s*(\d+)$/);
  if (wh) {
    const w = Number(wh[1]);
    const h = Number(wh[2]);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  return dimensionsFromAspectRatio(spec);
}

function matchesTrackFilter(trackKind: TrackKind, filterList: string[]): boolean {
  const normalized = filterList.map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const token of normalized) {
    if (token === trackKind) return true;
    if (token === "audio" && (trackKind === "audio" || trackKind === "voiceover" || trackKind === "bgm")) {
      return true;
    }
    if (token === "video" && trackKind === "video") return true;
    if ((token === "subtitles" || token === "captions" || token === "text") && trackKind === "subtitle") {
      return true;
    }
    if ((token === "overlays" || token === "broll") && trackKind === "overlay") {
      return true;
    }
  }
  return false;
}

/**
 * Apply deterministic programmatic timeline transformations:
 * FPS conform, aspect ratio reframe (fill/letterbox), ripple gap deletion, and track isolation/stripping.
 */
export function transformTimeline(sourceIr: TimelineIR, opts: TransformOptions): TransformResult {
  const out = cloneTimelineIR(sourceIr);
  const changes: string[] = [];

  const fpsBefore = round3(frameRateToNumber(out.fps));
  const resolutionBefore = `${out.width}x${out.height}`;
  const tracksBefore = out.tracks.length;

  // 1. Track filter (--only / --exclude)
  if (opts.onlyTracks && opts.onlyTracks.length > 0) {
    const kept = out.tracks.filter((t) => matchesTrackFilter(t.kind, opts.onlyTracks!));
    if (kept.length !== out.tracks.length) {
      changes.push(
        `Isolated tracks (${opts.onlyTracks.join(", ")}): ${out.tracks.length} → ${kept.length} track(s)`
      );
      out.tracks = kept;
    }
  }
  if (opts.excludeTracks && opts.excludeTracks.length > 0) {
    const kept = out.tracks.filter((t) => !matchesTrackFilter(t.kind, opts.excludeTracks!));
    if (kept.length !== out.tracks.length) {
      changes.push(
        `Excluded tracks (${opts.excludeTracks.join(", ")}): ${out.tracks.length} → ${kept.length} track(s)`
      );
      out.tracks = kept;
    }
  }

  // 2. Frame rate conform
  if (opts.targetFps) {
    const nextFps =
      typeof opts.targetFps === "string" ? parseFrameRateString(opts.targetFps) : { ...opts.targetFps };
    const oneFrame = fromFrames(1, nextFps);
    const oldFpsNum = frameRateToNumber(out.fps);
    const newFpsNum = frameRateToNumber(nextFps);

    for (const track of out.tracks) {
      track.clips.sort((a, b) => compareRational(a.timelineIn, b.timelineIn));
      for (let i = 0; i < track.clips.length; i++) {
        const clip = track.clips[i]!;
        let nextIn = snapToFrame(clip.timelineIn, nextFps);
        let nextOut = snapToFrame(clip.timelineOut, nextFps);

        // Preserve seamless cuts between adjacent clips when snapping frame grids
        if (i > 0) {
          const prev = track.clips[i - 1]!;
          const origGapSec = toSeconds(subRational(clip.timelineIn, prev.timelineOut));
          if (Math.abs(origGapSec) < 0.002) {
            nextIn = prev.timelineOut;
          }
        }
        if (compareRational(nextOut, nextIn) <= 0) {
          nextOut = addRational(nextIn, oneFrame);
        }

        clip.timelineIn = nextIn;
        clip.timelineOut = nextOut;
        clip.sourceIn = snapToFrame(clip.sourceIn, nextFps);
        clip.sourceOut = snapToFrame(clip.sourceOut, nextFps);
        if (compareRational(clip.sourceOut, clip.sourceIn) <= 0) {
          clip.sourceOut = addRational(clip.sourceIn, oneFrame);
        }

        if (clip.keyframes) {
          for (const kfs of Object.values(clip.keyframes)) {
            if (!Array.isArray(kfs)) continue;
            for (const kf of kfs) {
              kf.offset = snapToFrame(kf.offset, nextFps);
            }
          }
        }
        if (clip.audioFade?.fadeIn) {
          clip.audioFade.fadeIn = snapToFrame(clip.audioFade.fadeIn, nextFps);
        }
        if (clip.audioFade?.fadeOut) {
          clip.audioFade.fadeOut = snapToFrame(clip.audioFade.fadeOut, nextFps);
        }
      }
    }

    for (const m of out.markers) {
      m.time = snapToFrame(m.time, nextFps);
      if (m.duration) m.duration = snapToFrame(m.duration, nextFps);
    }

    out.fps = nextFps;
    changes.push(
      `Conformed frame rate: ${round3(oldFpsNum)} fps → ${round3(newFpsNum)} fps (${nextFps.num}/${nextFps.den})`
    );
  }

  // 3. Aspect ratio reframe (16:9 -> 9:16 fill or letterbox)
  if (opts.aspectRatio) {
    const mode: ReframeMode = opts.reframeMode ?? "fill";
    const oldW = out.width || 1920;
    const oldH = out.height || 1080;
    const { width: newW, height: newH } = parseDimensions(opts.aspectRatio);
    const oldRatio = oldW / oldH;
    const newRatio = newW / newH;

    if (newW !== oldW || newH !== oldH) {
      const fillMultiplier =
        Math.abs(oldRatio - newRatio) < 0.001
          ? 1
          : Math.max(oldRatio / newRatio, newRatio / oldRatio);

      for (const track of out.tracks) {
        if (track.kind === "video" || track.kind === "overlay") {
          for (const clip of track.clips) {
            const base = clip.transform ?? { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
            if (mode === "fill") {
              clip.transform = {
                ...base,
                scaleX: round4(base.scaleX * fillMultiplier),
                scaleY: round4(base.scaleY * fillMultiplier),
              };
            } else {
              // Letterbox preserves full frame without cropping
              clip.transform = { ...base };
            }
            clip.metadata = {
              ...(clip.metadata ?? {}),
              reframeMode: mode,
              reframedFrom: `${oldW}x${oldH}`,
            };
          }
        }
      }

      out.width = newW;
      out.height = newH;
      out.metadata = {
        ...(out.metadata ?? {}),
        reframeMode: mode,
        reframedFrom: computeAspectRatio(oldW, oldH),
      };
      changes.push(
        `Reframed canvas (${mode}): ${oldW}x${oldH} (${computeAspectRatio(oldW, oldH)}) → ${newW}x${newH} (${computeAspectRatio(newW, newH)})`
      );
    }
  }

  // 4. Auto-ripple-delete gaps
  let gapsRemovedCount = 0;
  let gapsRemovedSec = 0;
  if (opts.rippleGaps) {
    const zero = zeroTime(out.fps.num);
    const primaryVideo =
      out.tracks.find((t) => t.kind === "video" && t.index === 0) ??
      out.tracks.find((t) => t.kind === "video");

    if (primaryVideo && primaryVideo.clips.length > 0) {
      primaryVideo.clips.sort((a, b) => compareRational(a.timelineIn, b.timelineIn));

      // Collect gaps on the primary spine in chronological order
      const gaps: Array<{ start: RationalTime; end: RationalTime; duration: RationalTime }> = [];
      let cursor = zero;
      for (const clip of primaryVideo.clips) {
        if (compareRational(clip.timelineIn, cursor) > 0) {
          const gapDur = subRational(clip.timelineIn, cursor);
          if (toSeconds(gapDur) > 0.0005) {
            gaps.push({ start: cursor, end: clip.timelineIn, duration: gapDur });
          }
        }
        if (compareRational(clip.timelineOut, cursor) > 0) {
          cursor = clip.timelineOut;
        }
      }

      if (gaps.length > 0) {
        // Helper: compute cumulative gap duration occurring strictly before or up to time `t`
        const shiftTime = (t: RationalTime): RationalTime => {
          let shift = zero;
          for (const g of gaps) {
            if (compareRational(t, g.end) >= 0) {
              shift = addRational(shift, g.duration);
            } else if (compareRational(t, g.start) > 0) {
              shift = addRational(shift, subRational(t, g.start));
            }
          }
          const shifted = subRational(t, shift);
          return compareRational(shifted, zero) < 0 ? zero : shifted;
        };

        for (const track of out.tracks) {
          for (const clip of track.clips) {
            const origDur = subRational(clip.timelineOut, clip.timelineIn);
            if (track === primaryVideo) {
              clip.timelineIn = shiftTime(clip.timelineIn);
              clip.timelineOut = addRational(clip.timelineIn, origDur);
            } else {
              const newIn = shiftTime(clip.timelineIn);
              const newOut = shiftTime(clip.timelineOut);
              clip.timelineIn = newIn;
              clip.timelineOut =
                compareRational(newOut, newIn) > 0 ? newOut : addRational(newIn, origDur);
            }
          }
        }

        for (const m of out.markers) {
          m.time = shiftTime(m.time);
        }

        gapsRemovedCount = gaps.length;
        gapsRemovedSec = round3(gaps.reduce((sum, g) => sum + toSeconds(g.duration), 0));
        changes.push(`Ripple-deleted ${gapsRemovedCount} gap(s) (-${gapsRemovedSec.toFixed(2)}s total)`);
      }
    } else {
      // Fallback for non-video timelines: close gaps independently per track
      for (const track of out.tracks) {
        track.clips.sort((a, b) => compareRational(a.timelineIn, b.timelineIn));
        let cursor = zero;
        for (const clip of track.clips) {
          if (compareRational(clip.timelineIn, cursor) > 0) {
            const gapDur = subRational(clip.timelineIn, cursor);
            gapsRemovedCount++;
            gapsRemovedSec = round3(gapsRemovedSec + toSeconds(gapDur));
            const dur = subRational(clip.timelineOut, clip.timelineIn);
            clip.timelineIn = cursor;
            clip.timelineOut = addRational(cursor, dur);
          }
          if (compareRational(clip.timelineOut, cursor) > 0) {
            cursor = clip.timelineOut;
          }
        }
      }
      if (gapsRemovedCount > 0) {
        changes.push(`Closed ${gapsRemovedCount} gap(s) (-${gapsRemovedSec.toFixed(2)}s total)`);
      }
    }
  }

  const normalized = normalizeTimelineIR(out);
  return {
    ir: normalized,
    changes,
    stats: {
      fpsBefore,
      fpsAfter: round3(frameRateToNumber(normalized.fps)),
      resolutionBefore,
      resolutionAfter: `${normalized.width}x${normalized.height}`,
      gapsRemovedCount,
      gapsRemovedSec,
      tracksBefore,
      tracksAfter: normalized.tracks.length,
    },
  };
}

export interface ConcatOptions {
  /** Output timeline name (defaults to joined names). */
  name?: string;
  /** Optional target frame rate; defaults to first timeline's fps. */
  targetFps?: string | FrameRate;
  /** Optional padding gap in seconds inserted between concatenated timelines (default: 0). */
  gapSec?: number;
  /** Insert chapter markers at each concatenated segment boundary (default: true). */
  addChapterMarkers?: boolean;
}

export interface ConcatResult {
  ir: TimelineIR;
  segmentOffsets: Array<{
    name: string;
    startSec: number;
    endSec: number;
    timecode: string;
  }>;
}

/** Merge two or more timelines end-to-end with exact rational timecode recalculation. */
export function concatTimelines(timelines: TimelineIR[], opts?: ConcatOptions): ConcatResult {
  if (timelines.length === 0) {
    throw new Error("concatTimelines requires at least one timeline");
  }

  const masterFps = opts?.targetFps
    ? typeof opts.targetFps === "string"
      ? parseFrameRateString(opts.targetFps)
      : { ...opts.targetFps }
    : { ...timelines[0]!.fps };

  const width = timelines[0]!.width;
  const height = timelines[0]!.height;
  const gapTime = opts?.gapSec && opts.gapSec > 0 ? fromSeconds(opts.gapSec, masterFps) : zeroTime(masterFps.num);
  const addMarkers = opts?.addChapterMarkers !== false;

  const mergedAssets: TimelineIR["assets"] = [];
  const mergedMarkers: TimelineIR["markers"] = [];
  const trackMap = new Map<string, TimelineTrack>();
  const segmentOffsets: ConcatResult["segmentOffsets"] = [];

  let offset = zeroTime(masterFps.num);

  for (let segIdx = 0; segIdx < timelines.length; segIdx++) {
    const rawSeg = timelines[segIdx]!;
    const segFpsNum = frameRateToNumber(rawSeg.fps);
    const masterFpsNum = frameRateToNumber(masterFps);

    // Conform segment to master FPS if mismatched
    const seg =
      Math.abs(segFpsNum - masterFpsNum) > 0.01
        ? transformTimeline(rawSeg, { targetFps: masterFps }).ir
        : cloneTimelineIR(rawSeg);

    const segPrefix = `s${segIdx + 1}`;
    const assetIdRemap = new Map<string, string>();
    for (const asset of seg.assets) {
      const newAssetId = `${segPrefix}-${asset.id}`;
      assetIdRemap.set(asset.id, newAssetId);
      mergedAssets.push({ ...asset, id: newAssetId });
    }

    const segDuration = computeTimelineDuration(seg);
    const segEnd = addRational(offset, segDuration);

    segmentOffsets.push({
      name: seg.name,
      startSec: round3(toSeconds(offset)),
      endSec: round3(toSeconds(segEnd)),
      timecode: formatTimecode(offset, masterFps),
    });

    if (addMarkers && timelines.length > 1) {
      mergedMarkers.push({
        id: `concat-chapter-${segIdx + 1}`,
        name: `[Chapter ${segIdx + 1}] ${seg.name}`,
        note: `Concatenated segment ${segIdx + 1} (${seg.sourceFormat})`,
        time: offset,
        color: "cyan",
        origin: "user",
      });
    }

    for (const track of seg.tracks) {
      const bucketKey = `${track.kind}:${track.index}`;
      let targetTrack = trackMap.get(bucketKey);
      if (!targetTrack) {
        targetTrack = {
          id: track.id,
          name: track.name,
          kind: track.kind,
          index: track.index,
          muted: track.muted,
          clips: [],
        };
        trackMap.set(bucketKey, targetTrack);
      }

      for (const clip of track.clips) {
        targetTrack.clips.push({
          ...clip,
          id: `${segPrefix}-${clip.id}`,
          assetId: clip.assetId ? assetIdRemap.get(clip.assetId) ?? clip.assetId : undefined,
          timelineIn: addRational(clip.timelineIn, offset),
          timelineOut: addRational(clip.timelineOut, offset),
        });
      }
    }

    for (const m of seg.markers) {
      mergedMarkers.push({
        ...m,
        id: `${segPrefix}-${m.id}`,
        time: addRational(m.time, offset),
      });
    }

    offset = segIdx < timelines.length - 1 ? addRational(segEnd, gapTime) : segEnd;
  }

  // Deterministic track order: video -> overlay -> voiceover -> audio -> bgm -> subtitle
  const kindOrder = (k: TrackKind) =>
    k === "video" ? 0 : k === "overlay" ? 1 : k === "voiceover" ? 2 : k === "audio" ? 3 : k === "bgm" ? 4 : 5;
  const tracks = Array.from(trackMap.values()).sort((a, b) => {
    const d = kindOrder(a.kind) - kindOrder(b.kind);
    return d !== 0 ? d : a.index - b.index;
  });

  const combinedName =
    opts?.name ||
    (timelines.length === 1
      ? timelines[0]!.name
      : `${timelines[0]!.name}_concat_${timelines.length}`);

  const merged = normalizeTimelineIR({
    schemaVersion: "1.0",
    id: `concat-${Date.now()}`,
    name: combinedName,
    sourceFormat: timelines[0]!.sourceFormat,
    fps: masterFps,
    width,
    height,
    audioSampleRate: timelines[0]!.audioSampleRate ?? 48000,
    assets: mergedAssets,
    tracks,
    markers: mergedMarkers,
  });

  return { ir: merged, segmentOffsets };
}

export interface BatchItemReport {
  inputPath: string;
  relativeInput: string;
  status: "ok" | "failed";
  sourceFormat?: string;
  targetFormat: string;
  writtenFiles?: string[];
  fidelityScore?: number;
  lintErrors?: number;
  lintWarnings?: number;
  error?: string;
}

export interface BatchConvertReport {
  inputDir: string;
  outputDir: string;
  targetFormat: string;
  total: number;
  succeeded: number;
  failed: number;
  durationMs: number;
  items: BatchItemReport[];
}

const BATCH_TIMELINE_EXTS = new Set([".fcpxml", ".xml", ".otio", ".edl", ".srt", ".vtt", ".ass"]);

/** Discover timeline files & CapCut draft folders inside `rootDir`. */
export function discoverBatchInputs(rootDir: string, recursive = true): string[] {
  const absRoot = resolve(rootDir);
  if (!existsSync(absRoot)) {
    throw new Error(`Batch input directory does not exist: ${absRoot}`);
  }
  const found: string[] = [];

  function walk(dir: string): void {
    const entries = readdirSync(dir);
    // If this directory itself is a CapCut draft folder, treat folder as one input
    if (
      existsSync(join(dir, "draft_content.json")) ||
      existsSync(join(dir, "template.json"))
    ) {
      found.push(dir);
      return;
    }

    for (const name of entries.sort()) {
      if (name.startsWith(".") || name === "node_modules" || name === "dist") continue;
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (existsSync(join(full, "draft_content.json")) || existsSync(join(full, "template.json"))) {
          found.push(full);
        } else if (recursive) {
          walk(full);
        }
      } else if (st.isFile()) {
        const ext = extname(name).toLowerCase();
        if (BATCH_TIMELINE_EXTS.has(ext) || name.toLowerCase().endsWith(".shot-manifest.json")) {
          found.push(full);
        }
      }
    }
  }

  walk(absRoot);
  return found;
}

export interface BatchConvertOptions {
  to: string;
  outDir: string;
  recursive?: boolean;
  relinkDir?: string;
  tcOffset?: string;
  transform?: TransformOptions;
  runLint?: boolean;
}

/** Batch-convert a directory of timelines / CapCut drafts with summary report. */
export async function batchConvertDirectory(
  inputDir: string,
  opts: BatchConvertOptions
): Promise<BatchConvertReport> {
  const { convertTimeline, normalizeFormat, readTimelineFile, writeSerializedOutput } = await import(
    "./formats.js"
  );
  const { lintTimeline } = await import("./linter.js");

  const startMs = Date.now();
  const absIn = resolve(inputDir);
  const absOut = resolve(opts.outDir);
  const targetFmt = normalizeFormat(opts.to);
  const inputs = discoverBatchInputs(absIn, opts.recursive !== false);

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

  const items: BatchItemReport[] = [];

  for (const inputPath of inputs) {
    const rel = relative(absIn, inputPath) || basename(inputPath);
    try {
      const { ir: rawIr } = readTimelineFile(inputPath);
      const ir =
        opts.transform &&
        (opts.transform.targetFps ||
          opts.transform.aspectRatio ||
          opts.transform.rippleGaps ||
          opts.transform.onlyTracks?.length ||
          opts.transform.excludeTracks?.length)
          ? transformTimeline(rawIr, opts.transform).ir
          : rawIr;

      const lint = opts.runLint ? lintTimeline(ir) : undefined;
      const converted = convertTimeline(ir, {
        to: targetFmt,
        relinkDir: opts.relinkDir,
        tcOffset: opts.tcOffset,
        injectDowngradeMarkers: true,
      });

      const stem = basename(inputPath, extname(inputPath)) || "timeline";
      const safeStem = stem.replace(/\.shot-manifest$/i, "");
      const relParent = relative(absIn, resolve(inputPath, ".."));
      const subDir = relParent && !relParent.startsWith("..") ? join(absOut, relParent) : absOut;
      const outPath =
        targetFmt === "capcut"
          ? join(subDir, `${safeStem}-capcut-draft`)
          : join(subDir, `${safeStem}${extMap[targetFmt] ?? ".out"}`);

      const writtenFiles = await writeSerializedOutput(converted.output, outPath);
      items.push({
        inputPath,
        relativeInput: rel,
        status: "ok",
        sourceFormat: rawIr.sourceFormat,
        targetFormat: targetFmt,
        writtenFiles,
        fidelityScore: converted.report.score,
        ...(lint ? { lintErrors: lint.errorCount, lintWarnings: lint.warningCount } : {}),
      });
    } catch (err) {
      items.push({
        inputPath,
        relativeInput: rel,
        status: "failed",
        targetFormat: targetFmt,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    inputDir: absIn,
    outputDir: absOut,
    targetFormat: targetFmt,
    total: items.length,
    succeeded: items.filter((i) => i.status === "ok").length,
    failed: items.filter((i) => i.status === "failed").length,
    durationMs: Date.now() - startMs,
    items,
  };
}
