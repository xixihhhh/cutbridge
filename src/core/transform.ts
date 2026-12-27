/**
 * Programmatic Timeline Transform, Multi-Timeline Concat & Batch Conversion Pipeline.
 *
 * - `transformTimeline`: conform frame rate (29.97 -> 30, 24 -> 30), reframe aspect ratio
 *   (16:9 -> 9:16 fill / letterbox), auto-ripple-delete gaps, strip/isolate tracks.
 * - `concatTimelines`: merge multiple timelines end-to-end with exact rational timecode recalculation.
 * - `batchConvertDirectory`: batch-convert a directory of timelines / CapCut drafts with summary report.
 */
import { existsSync, readdirSync, lstatSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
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
import { relinkSummary, type RelinkMap } from "./relink.js";
import { conformTimeline } from "./conform.js";
import {
  type FrameRate,
  type RationalTime,
  addRational,
  compareRational,
  formatTimecode,
  frameRateToNumber,
  fromSeconds,
  parseFrameRateString,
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

  // 2. Frame rate conform (delegated to exact Conform Engine)
  let working = out;
  if (opts.targetFps) {
    const conformed = conformTimeline(working, { targetFps: opts.targetFps });
    working = conformed.ir;
    changes.push(
      `Conformed frame rate: ${round3(frameRateToNumber(conformed.sourceFps))} fps → ${round3(frameRateToNumber(conformed.targetFps))} fps (${conformed.targetFps.num}/${conformed.targetFps.den})`
    );
  }

  // 3. Aspect ratio reframe (16:9 -> 9:16 fill or letterbox)
  if (opts.aspectRatio) {
    const mode: ReframeMode = opts.reframeMode ?? "fill";
    const oldW = working.width || 1920;
    const oldH = working.height || 1080;
    const { width: newW, height: newH } = parseDimensions(opts.aspectRatio);
    const oldRatio = oldW / oldH;
    const newRatio = newW / newH;

    if (newW !== oldW || newH !== oldH) {
      const fillMultiplier =
        Math.abs(oldRatio - newRatio) < 0.001
          ? 1
          : Math.max(oldRatio / newRatio, newRatio / oldRatio);

      for (const track of working.tracks) {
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

      working.width = newW;
      working.height = newH;
      working.metadata = {
        ...(working.metadata ?? {}),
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
    const zero = zeroTime(working.fps.num);
    const primaryVideo =
      working.tracks.find((t) => t.kind === "video" && t.index === 0) ??
      working.tracks.find((t) => t.kind === "video");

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

        for (const track of working.tracks) {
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

        for (const m of working.markers) {
          m.time = shiftTime(m.time);
        }

        gapsRemovedCount = gaps.length;
        gapsRemovedSec = round3(gaps.reduce((sum, g) => sum + toSeconds(g.duration), 0));
        changes.push(`Ripple-deleted ${gapsRemovedCount} gap(s) (-${gapsRemovedSec.toFixed(2)}s total)`);
      }
    } else {
      // Fallback for non-video timelines: close gaps independently per track
      for (const track of working.tracks) {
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

  const normalized = normalizeTimelineIR(working);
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
  relink?: ReturnType<typeof relinkSummary>;
  readBack?: boolean;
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
  collisions: OutputCollision[];
}

const BATCH_TIMELINE_EXTS = new Set([".fcpxml", ".xml", ".otio", ".edl", ".srt", ".vtt", ".ass"]);

/** Discover timeline files & CapCut draft folders inside `rootDir`. */
export function discoverBatchInputs(rootDir: string, recursive = true, exclude?: string): string[] {
  const root = resolve(rootDir);
  if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory())
    throw new Error("Choose a local batch input directory: " + root);
  const found: string[] = [];
  const project = (dir: string) => /\.fcpxmld$/i.test(dir) ||
    ["draft_content.json", "draft_info.json", "template.json", "draft_content.json.bak"]
      .some((name) => existsSync(join(dir, name)));
  function walk(dir: string) {
    if (project(dir)) { found.push(dir); return; }
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith(".") || name === "node_modules" || name === "dist") continue;
      const full = join(dir, name);
      if (full === exclude) continue;
      const st = lstatSync(full);
      if (st.isDirectory()) {
        if (project(full)) found.push(full);
        else if (recursive) walk(full);
      } else if (st.isFile() && (BATCH_TIMELINE_EXTS.has(extname(name).toLowerCase()) ||
          name.toLowerCase().endsWith(".shot-manifest.json"))) found.push(full);
    }
  }
  walk(root);
  return found;
}

export interface BatchConvertOptions {
  to: string;
  outDir?: string;
  recursive?: boolean;
  relinkDir?: string;
  relinkMap?: RelinkMap;
  tcOffset?: string;
  transform?: TransformOptions;
  runLint?: boolean;
  strict?: boolean;
}

export function freshOutputDirectory(parent: string, name = "cutbridge-output"): string {
  let path = resolve(parent, name);
  for (let i = 2; lstatSync(path, { throwIfNoEntry: false }); i++) path = resolve(parent, name + "-" + i);
  return path;
}

interface OutputCollision {
  path: string;
  inputs: string[];
  reason: "duplicate" | "exists" | "directory";
}
const foldPath = (path: string): string => path.normalize("NFC").toLowerCase();

/** One side-effect-free planner for doctor and batch, including case-insensitive volumes. */
export async function planBatchOutputs(inputDir: string, opts: BatchConvertOptions) {
  const { normalizeFormat } = await import("./formats.js");
  const root = resolve(inputDir);
  const out = opts.outDir ? resolve(opts.outDir) : freshOutputDirectory(dirname(root), basename(root) + "-converted");
  if (foldPath(root) === foldPath(out)) throw new Error("Use a separate output directory.");
  const format = normalizeFormat(opts.to);
  const ext = opts.to.toLowerCase() === "fcpxmld" ? ".fcpxmld" : {
    fcpxml: ".fcpxml", xmeml: ".xml", otio: ".otio", edl: ".edl", manifest: ".shot-manifest.json",
    srt: ".srt", vtt: ".vtt", ass: ".ass", capcut: "-capcut-draft",
  }[format];
  const sources = discoverBatchInputs(root, opts.recursive !== false, out);
  const targets = sources.map((inputPath) => {
    const rel = relative(root, inputPath) || basename(inputPath);
    const stem = basename(inputPath, extname(inputPath)).replace(/\.shot-manifest$/i, "") || "timeline";
    return { inputPath, relativeInput: rel, dir: join(out, dirname(rel)), stem };
  });
  const directories = new Set<string>();
  const existing = new Set<string>();
  for (const { dir } of targets) {
    for (let parent = dir; !directories.has(foldPath(parent)); parent = dirname(parent)) {
      directories.add(foldPath(parent));
      const stat = lstatSync(parent, { throwIfNoEntry: false });
      if (stat && !stat.isDirectory()) throw new Error("Unsafe or occupied output folder: " + parent);
      if (stat) for (const child of readdirSync(parent)) existing.add(foldPath(join(parent, child)));
      if (parent === out) break;
    }
  }
  const reservations = new Map<string, string>();
  const collisions: OutputCollision[] = [];
  const items = targets.map(({ dir, stem, inputPath, relativeInput }) => {
    let outputPath = join(dir, stem + ext);
    for (let i = 2; ; i++) {
      const path = foldPath(outputPath);
      const other = reservations.get(path);
      if (!other && !existing.has(path) && !directories.has(path)) break;
      collisions.push({ path: outputPath, inputs: other ? [other, relativeInput] : [relativeInput],
        reason: other ? "duplicate" : directories.has(path) ? "directory" : "exists" });
      outputPath = join(dir, stem + "-" + i + ext);
    }
    reservations.set(foldPath(outputPath), relativeInput);
    return { inputPath, relativeInput, outputPath };
  });
  return { inputDir: root, outputDir: out, targetFormat: format, items, collisions };
}

async function prepare(inputPath: string, opts: BatchConvertOptions) {
  const { readTimelineFile, convertTimeline } = await import("./formats.js");
  const { lintTimeline } = await import("./linter.js");
  const { ir: original, resolvedFilePath } = readTimelineFile(inputPath);
  const t = opts.transform;
  const ir = t && (t.targetFps || t.aspectRatio || t.rippleGaps || t.onlyTracks?.length || t.excludeTracks?.length)
    ? transformTimeline(original, t).ir : original;
  const result = convertTimeline(ir, { to: opts.to as import("./formats.js").FormatAlias,
    relinkDir: opts.relinkDir, relinkMap: opts.relinkMap, tcOffset: opts.tcOffset });
  return { ...result, resolvedFilePath, lint: opts.runLint ? lintTimeline(result.ir) : undefined };
}

/** Read-only inspection. No output directory or temporary timeline is created. */
export async function doctorDirectory(inputDir: string, opts: BatchConvertOptions = { to: "otio" }) {
  const plan = await planBatchOutputs(inputDir, opts);
  const items = [];
  for (const entry of plan.items) {
    try {
      const { ir, resolvedFilePath, relink, report, lint } = await prepare(entry.inputPath, { ...opts, runLint: true });
      const media = ir.assets.map((asset) => ({
        path: asset.path, durationSec: toSeconds(asset.duration),
        missing: Boolean(asset.missing || !asset.path || !existsSync(resolve(dirname(resolvedFilePath), asset.path))),
      }));
      const missing = media.filter((m) => m.missing).map((m) => m.path);
      const unsupported = report.items.filter((item) => item.level !== "green");
      items.push({ ...entry, sourceFormat: ir.sourceFormat, version: ir.metadata?.capcutVersion ?? ir.metadata?.fcpxmlVersion ?? ir.schemaVersion,
        resolvedFilePath, durationSec: toSeconds(computeTimelineDuration(ir)), fps: ir.fps, media, missing, unsupported,
        lint, relink: relink && relinkSummary(relink),
        status: missing.length || unsupported.length || lint?.issueCount ? "review" : "ok" });
    } catch (error) {
      items.push({ ...entry, status: "unreadable", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { ...plan, readOnly: true, items, total: items.length,
    needsReview: items.filter((e) => e.status !== "ok").length };
}

export async function batchConvertDirectory(inputDir: string, opts: BatchConvertOptions): Promise<BatchConvertReport> {
  const { writeSerializedOutput } = await import("./formats.js");
  const startMs = Date.now();
  const { inputDir: root, outputDir, targetFormat, items: inputs, collisions } = await planBatchOutputs(inputDir, opts);
  const items: BatchItemReport[] = [];
  for (const { inputPath, relativeInput, outputPath } of inputs) {
    const entry = { inputPath, relativeInput, targetFormat };
    if (opts.strict && collisions.length) {
      items.push({ ...entry, status: "failed", error: "Output collision. No files written in strict mode." });
      continue;
    }
    try {
      const { ir, output, report, relink, lint } = await prepare(inputPath, opts);
      const details = { ...entry, sourceFormat: ir.sourceFormat, fidelityScore: report.score,
        relink: relink && relinkSummary(relink),
        ...(lint ? { lintErrors: lint.errorCount, lintWarnings: lint.warningCount } : {}) };
      if (relink?.ambiguous.length) {
        items.push({ ...details, status: "failed", error: "Ambiguous media. Choose a candidate with --relink-map." });
        continue;
      }
      const writtenFiles = await writeSerializedOutput(output, outputPath);
      items.push({ ...details, writtenFiles, readBack: true, status: "ok" });
    } catch (error) {
      items.push({ ...entry, status: "failed", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { inputDir: root, outputDir, targetFormat, total: items.length, collisions,
    succeeded: items.filter((i) => i.status === "ok").length,
    failed: items.filter((i) => i.status === "failed").length,
    durationMs: Date.now() - startMs, items };
}
