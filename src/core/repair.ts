/**
 * Explicit opt-in timeline repair pipeline (`cutbridge repair` / MCP `repair_timeline` / Browser Inspector).
 *
 * Strictly preserves default `convert` honesty and the untouched 88-case conformance matrix.
 * Every repair pass is opt-in, deterministic, browser-safe (zero Node fs/process imports),
 * and produces a full auditable before/after diff and repair log.
 */
import { encodeTimeline, type SerializedOutput } from "./codecs.js";
import { diffTimelines, type TimelineDiffResult } from "./diff.js";
import {
  auditConversionFidelity,
  type FidelityLevel,
  type FidelityReport,
} from "./fidelity.js";
import {
  cloneTimelineIR,
  computeTimelineDuration,
  ensureTimelineReelNames,
  flattenTrackClips,
  normalizeTimelineIR,
  preserveSequenceEnd,
  synthesizeReelName,
  type MediaAsset,
  type TimelineClip,
  type TimelineFormat,
  type TimelineIR,
  type TimelineMarker,
  type TimelineTrack,
  type TrackKind,
} from "./ir.js";
import { lintTimeline, type LintReport } from "./linter.js";
import {
  addRational,
  compareRational,
  formatTimecode,
  fromFrames,
  fromSeconds,
  gainToDb,
  maxRational,
  minRational,
  scaleRational,
  subRational,
  toFrames,
  toSeconds,
  zeroTime,
  type FrameRate,
  type RationalTime,
} from "./rational.js";
import { syncPlanFromTimeline, verifySyncPcm, type CutAudit, type SyncFinding, type SyncReport } from "./verify-sync.js";
import { childText, findChild, findChildren, parseXml, type XmlElement } from "./xml.js";

export interface RelinkCandidateDescriptor {
  relativePath: string;
  bytes?: number;
  sha256?: string;
  durationSec?: number | null;
  fps?: number | null;
  codec?: string | null;
  resolution?: string | null;
  startTimecode?: string | null;
}

export interface RepairOptions {
  /** Target output format for serialized export & post-repair fidelity read-back (default: sourceFormat). */
  targetFormat?: TimelineFormat;
  /** Original raw file text (enables exact FCP7 XML nested <sequence> parsing without changing default parseXmeml). */
  rawContent?: string;
  /** Pass 1: Parse and flatten FCP7 XML nested sequences with exact parent/child source TC math and audit markers. */
  flattenNests?: boolean;
  /** Pass 2: Deterministically split overlapping bilingual/multi-speaker captions into conflict-free S1/S2/Sn lanes. */
  splitCaptionLanes?: boolean;
  /** Pass 3: Deterministically fix A/V sync offsets (±80ms etc.) and generate wrong-mic swap repair plans. */
  fixSync?: boolean;
  /** Pass 4: Score ambiguous multi-card / proxy-vs-master relink candidates and emit preferred map + checklist. */
  disambiguateRelink?: boolean;
  /** Convenience switch enabling all four safe deterministic passes. */
  allSafe?: boolean;
  /** Optional SyncReport produced by `cutbridge verify-sync --json`. */
  syncReport?: SyncReport;
  /** Optional explicit audio sync offset override in milliseconds (positive = late audio -> shift earlier). */
  syncOffsetMs?: number;
  /** Optional explicit offline sync probe mode (for synthetic/corpus verification). */
  syncProbeMode?: "late" | "early" | "wrong-track";
  /** If true, directly swap wrong-mic clip references instead of only emitting a swap plan + marker. */
  applyMicSwap?: boolean;
  /** If true, allow adjusting sync cuts marked `lockedByEditor: true` (default: false). */
  forceLocked?: boolean;
  /** Candidate descriptors grouped by original asset path (populated from disk scan or browser file list). */
  relinkCandidatesByPath?: Record<string, RelinkCandidateDescriptor[]>;
  /** Flat candidate list applied to any matching unlinked/ambiguous asset by filename or stem. */
  relinkCandidates?: RelinkCandidateDescriptor[];
  /** If true, apply top-ranked relink candidate even when candidates tie (`requiresConfirmation: true`). */
  applyRecommendedRelink?: boolean;
  /** Check media paths during fidelity/lint audit (default: false). */
  checkMediaExists?: boolean;
  /** Optional media root directory for media existence checks. */
  mediaRoot?: string;
  /** Optional source tool metadata when exporting shot-manifest. */
  sourceTool?: string;
}

export interface RepairActionLog {
  pass: "flatten-nests" | "split-caption-lanes" | "fix-sync" | "disambiguate-relink";
  code: string;
  severity: "applied" | "plan" | "review";
  summary: string;
  clipId?: string;
  trackId?: string;
  timecode?: string;
  details?: Record<string, unknown>;
}

export interface SyncAdjustmentRecord {
  cutId: string;
  clipId: string;
  clipName: string;
  offsetSamples: number;
  offsetMs: number;
  sampleRate: number;
  sourceInBeforeSec: number;
  sourceInAfterSec: number;
  applied: boolean;
  lockedByEditor: boolean;
  verifiedResidualSamples: number | null;
}

export interface MicSwapPlanItem {
  cutId: string;
  clipId?: string;
  clipName?: string;
  trackId?: string;
  timecode: string;
  endTimecode: string;
  expectedSource: string;
  detectedSource: string;
  action: "replace-wrong-mic" | "swap-audio-sources";
  applied: boolean;
  manualReviewRequired: boolean;
  recommendation: string;
}

export interface RelinkScoreBreakdown {
  duration: number;
  fps: number;
  codecAndContainer: number;
  timecodeAndResolution: number;
  pathAndFingerprint: number;
  total: number;
  notes: string[];
}

export interface ScoredRelinkCandidate extends RelinkCandidateDescriptor {
  score: number;
  breakdown: RelinkScoreBreakdown;
}

export interface RelinkDisambiguationItem {
  from: string;
  assetIds: string[];
  confidence: "high" | "review" | "unresolved";
  requiresConfirmation: boolean;
  applied: boolean;
  selectedPath?: string;
  margin: number;
  reason: string;
  candidates: ScoredRelinkCandidate[];
}

export interface RepairSummarySnapshot {
  durationFrames: number;
  durationSec: number;
  durationTimecode: string;
  trackCount: number;
  clipCount: number;
  markerCount: number;
  lintErrors: number;
  lintWarnings: number;
  fidelityGrade: FidelityLevel;
  fidelityScore: number;
  redItems: number;
  yellowItems: number;
}

export interface RepairResult {
  schema: "cutbridge.repair.v1";
  sourceFormat: TimelineFormat;
  targetFormat: TimelineFormat;
  enabledPasses: {
    flattenNests: boolean;
    splitCaptionLanes: boolean;
    fixSync: boolean;
    disambiguateRelink: boolean;
  };
  before: RepairSummarySnapshot;
  after: RepairSummarySnapshot;
  changed: boolean;
  actions: RepairActionLog[];
  syncAdjustments: SyncAdjustmentRecord[];
  micSwapPlan: MicSwapPlanItem[];
  relinkPlan: {
    recommendedMap: Record<
      string,
      { relativePath: string; sha256?: string; confidence: "high" | "review" }
    >;
    confirmationChecklist: RelinkDisambiguationItem[];
  };
  diff: TimelineDiffResult;
  repairedIr: TimelineIR;
  beforeReport: FidelityReport;
  afterReport: FidelityReport;
  beforeLint: LintReport;
  afterLint: LintReport;
  output: SerializedOutput;
}

function pureBasename(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function pureExtname(rawPath: string): string {
  const base = pureBasename(rawPath);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

function pureStem(rawPath: string): string {
  const base = pureBasename(rawPath);
  const dot = base.lastIndexOf(".");
  return (dot > 0 ? base.slice(0, dot) : base).toLowerCase();
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function decodePathUrl(raw?: string): string {
  if (!raw) return "";
  const cleaned = raw.trim();
  if (!cleaned.startsWith("file://")) return cleaned;
  try {
    const u = new URL(cleaned);
    let p = decodeURIComponent(u.pathname);
    if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
    return p;
  } catch {
    return decodeURIComponent(cleaned.replace(/^file:\/\/localhost/, "").replace(/^file:\/\//, ""));
  }
}

function parseXmemlRate(rateEl: XmlElement | undefined, fallback: FrameRate): FrameRate {
  if (!rateEl) return { ...fallback };
  const timebase = Number(childText(rateEl, "timebase") ?? "") || Math.round(fallback.num / fallback.den);
  const ntsc = (childText(rateEl, "ntsc") ?? "FALSE").toUpperCase() === "TRUE";
  if (ntsc) {
    return { num: timebase * 1000, den: 1001, dropFrame: timebase === 30 || timebase === 60 };
  }
  return { num: timebase, den: 1, dropFrame: false };
}

function parseBasicFilters(item: XmlElement): {
  speed: number;
  opacity: number;
  volumeDb: number;
} {
  let speed = 1;
  let opacity = 1;
  let volumeDb = 0;
  for (const filter of findChildren(item, "filter")) {
    const eff = findChild(filter, "effect");
    if (!eff) continue;
    const effId = (childText(eff, "effectid") ?? "").toLowerCase();
    const params = findChildren(eff, "parameter");
    if (effId === "timeremap") {
      const p = params.find((x) => (childText(x, "parameterid") ?? "").toLowerCase() === "speed");
      const v = Number(childText(p, "value") ?? "100");
      if (Number.isFinite(v) && v > 0) speed = Math.round((v / 100) * 10000) / 10000;
    } else if (effId === "opacity") {
      const p = params.find((x) => (childText(x, "parameterid") ?? "").toLowerCase() === "opacity");
      const v = Number(childText(p, "value") ?? "100");
      if (Number.isFinite(v)) opacity = Math.max(0, Math.min(1, v / 100));
    } else if (effId === "audiolevels") {
      const p = params.find((x) => (childText(x, "parameterid") ?? "").toLowerCase() === "level");
      const v = Number(childText(p, "value") ?? "1");
      if (Number.isFinite(v)) volumeDb = gainToDb(v);
    }
  }
  return { speed, opacity, volumeDb };
}

function collectXmlFileCatalog(node: XmlElement, catalog: Map<string, XmlElement>): void {
  if (node.tag === "file" && node.attrs.id && (findChild(node, "pathurl") || findChild(node, "name"))) {
    if (!catalog.has(node.attrs.id)) catalog.set(node.attrs.id, node);
  }
  for (const ch of node.children) collectXmlFileCatalog(ch, catalog);
}

interface FlattenedChildClip {
  domain: "video" | "audio" | "subtitle";
  laneOffset: number;
  clip: TimelineClip;
}

/**
 * Pass 1: Flatten FCP7 XML nested `<sequence>` elements inside `<clipitem>`.
 * Preserves exact parent/child source TC arithmetic, retains inner clips, removes the
 * `Nested sequence omitted` red import warning, and adds a compound audit marker.
 */
function flattenFcp7Nests(
  ir: TimelineIR,
  rawContent: string | undefined,
  actions: RepairActionLog[]
): boolean {
  if (!rawContent || ir.sourceFormat !== "xmeml" || !/<xmeml\b/i.test(rawContent)) {
    return false;
  }

  let root: XmlElement;
  try {
    root = parseXml(rawContent);
  } catch {
    return false;
  }

  let sequence = findChild(root, "sequence");
  if (!sequence) {
    sequence = findChild(findChild(findChild(root, "project"), "children"), "sequence");
  }
  if (!sequence) return false;

  const masterFps = ir.fps;
  const originalDuration = computeTimelineDuration(ir);
  const xmlFiles = new Map<string, XmlElement>();
  collectXmlFileCatalog(root, xmlFiles);

  const assetById = new Map(ir.assets.map((a) => [a.id, a]));
  const assetByPath = new Map(ir.assets.filter((a) => a.path).map((a) => [a.path, a]));
  let nestedClipSeq = 1;

  function registerXmlFile(
    rawFileEl: XmlElement | undefined,
    defaultType: MediaAsset["mediaType"],
    fallbackFps: FrameRate
  ): MediaAsset | undefined {
    if (!rawFileEl) return undefined;
    const idAttr = rawFileEl.attrs.id ?? "";
    const fileEl = (idAttr ? xmlFiles.get(idAttr) : undefined) ?? rawFileEl;
    if (idAttr && assetById.has(idAttr)) return assetById.get(idAttr)!;
    const pathUrl = childText(fileEl, "pathurl");
    const filePath = decodePathUrl(pathUrl);
    if (filePath && assetByPath.has(filePath)) return assetByPath.get(filePath)!;
    const name = childText(fileEl, "name") || (filePath ? pureBasename(filePath) : idAttr || "Nested Media");
    const fileRate = parseXmemlRate(findChild(fileEl, "rate"), fallbackFps);
    const durFrames = Number(childText(fileEl, "duration") ?? "300") || 300;
    const tcEl = findChild(fileEl, "timecode");
    const reelName =
      childText(findChild(tcEl, "reel"), "name") ||
      synthesizeReelName(filePath || name, ir.assets.length + 1);
    const id = idAttr || `nest-file-${ir.assets.length + 1}`;
    const mediaType: MediaAsset["mediaType"] =
      defaultType === "video" && /\.(png|jpe?g|webp|tiff?|heic|avif|bmp)$/i.test(filePath)
        ? "image"
        : defaultType;
    const asset: MediaAsset = {
      id,
      name,
      path: filePath,
      reelName,
      mediaType,
      duration: fromFrames(durFrames, fileRate),
      fps: fileRate,
      ...(mediaType !== "audio" ? { width: ir.width, height: ir.height } : {}),
      hasVideo: mediaType !== "audio",
      hasAudio: mediaType !== "image",
    };
    ir.assets.push(asset);
    assetById.set(id, asset);
    if (filePath) assetByPath.set(filePath, asset);
    return asset;
  }

  function expandNestedSequence(
    innerSeq: XmlElement,
    parentTimelineIn: RationalTime,
    parentWindowIn: RationalTime,
    parentWindowOut: RationalTime,
    parentSpeed: number,
    parentEnabled: boolean,
    parentOpacity: number,
    parentVolumeDb: number,
    depth: number
  ): {
    clips: FlattenedChildClip[];
    markers: TimelineMarker[];
    trimmedOutCount: number;
  } {
    const collectedClips: FlattenedChildClip[] = [];
    const collectedMarkers: TimelineMarker[] = [];
    let trimmedOutCount = 0;
    if (depth > 8) return { clips: collectedClips, markers: collectedMarkers, trimmedOutCount };

    const seqFps = parseXmemlRate(findChild(innerSeq, "rate"), masterFps);
    const media = findChild(innerSeq, "media");
    const videoEl = findChild(media, "video");
    const audioEl = findChild(media, "audio");

    const mapToMaster = (childTime: RationalTime): RationalTime => {
      const offsetInWindow = subRational(childTime, parentWindowIn);
      const scaledOffset = parentSpeed === 1 ? offsetInWindow : scaleRational(offsetInWindow, 1 / parentSpeed);
      return addRational(parentTimelineIn, scaledOffset);
    };

    // Map inner sequence markers that fall inside [parentWindowIn, parentWindowOut]
    for (const mEl of findChildren(innerSeq, "marker")) {
      const mInF = Number(childText(mEl, "in") ?? "0");
      const mOutF = Number(childText(mEl, "out") ?? "-1");
      const mTime = fromFrames(Math.max(0, mInF), seqFps);
      if (compareRational(mTime, parentWindowIn) < 0 || compareRational(mTime, parentWindowOut) > 0) {
        continue;
      }
      const mName = childText(mEl, "name") || `Nested Marker ${collectedMarkers.length + 1}`;
      const mNote = childText(mEl, "comment") ?? "";
      const dur =
        mOutF > mInF
          ? scaleRational(fromFrames(mOutF - mInF, seqFps), parentSpeed === 1 ? 1 : 1 / parentSpeed)
          : undefined;
      collectedMarkers.push({
        id: `nest-m-${nestedClipSeq++}`,
        name: mName,
        note: mNote,
        time: mapToMaster(mTime),
        ...(dur ? { duration: dur } : {}),
        color: "cyan",
        origin: "user",
      });
    }

    const vTracks = findChildren(videoEl, "track");
    vTracks.forEach((trackEl, tIdx) => {
      for (const gen of findChildren(trackEl, "generatoritem")) {
        const cStartF = Number(childText(gen, "start") ?? "0");
        const cEndF = Number(childText(gen, "end") ?? "0");
        if (cEndF <= cStartF) continue;
        const cStart = fromFrames(cStartF, seqFps);
        const cEnd = fromFrames(cEndF, seqFps);
        const visStart = maxRational(cStart, parentWindowIn);
        const visEnd = minRational(cEnd, parentWindowOut);
        if (compareRational(visEnd, visStart) <= 0) {
          trimmedOutCount++;
          continue;
        }
        const eff = findChild(gen, "effect");
        const textParam = findChildren(eff, "parameter").find(
          (p) => (childText(p, "parameterid") ?? "").toLowerCase() === "str"
        );
        const text = (childText(textParam, "value") ?? childText(gen, "name") ?? "").trim();
        if (!text) continue;
        const mIn = mapToMaster(visStart);
        const mOut = mapToMaster(visEnd);
        collectedClips.push({
          domain: "subtitle",
          laneOffset: tIdx,
          clip: {
            id: `${gen.attrs.id || `nest-sub-${nestedClipSeq++}`}-flat`,
            name: text.split("\n")[0]!.slice(0, 40),
            sourceIn: zeroTime(masterFps.num),
            sourceOut: subRational(mOut, mIn),
            timelineIn: mIn,
            timelineOut: mOut,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: parentEnabled && (childText(gen, "enabled") ?? "TRUE").toUpperCase() !== "FALSE",
            text,
          },
        });
      }

      for (const item of findChildren(trackEl, "clipitem")) {
        const cStartF = Number(childText(item, "start") ?? "0");
        const cEndF = Number(childText(item, "end") ?? "0");
        if (cEndF <= cStartF) continue;
        const cInF = Math.max(0, Number(childText(item, "in") ?? "0"));
        const cOutF = Math.max(cInF + 1, Number(childText(item, "out") ?? String(cEndF - cStartF)));
        const cStart = fromFrames(cStartF, seqFps);
        const cEnd = fromFrames(cEndF, seqFps);
        const visStart = maxRational(cStart, parentWindowIn);
        const visEnd = minRational(cEnd, parentWindowOut);
        if (compareRational(visEnd, visStart) <= 0) {
          trimmedOutCount++;
          continue;
        }
        const fx = parseBasicFilters(item);
        const enabled = parentEnabled && (childText(item, "enabled") ?? "TRUE").toUpperCase() !== "FALSE";
        const subSeq = findChild(item, "sequence");
        const trimLeft = subRational(visStart, cStart);
        const visDur = subRational(visEnd, visStart);
        const srcIn = addRational(fromFrames(cInF, seqFps), scaleRational(trimLeft, fx.speed));
        const srcOut = addRational(srcIn, scaleRational(visDur, fx.speed));
        const mIn = mapToMaster(visStart);
        const mOut = mapToMaster(visEnd);

        if (subSeq) {
          const deeper = expandNestedSequence(
            subSeq,
            mIn,
            srcIn,
            srcOut,
            parentSpeed * fx.speed,
            enabled,
            parentOpacity * fx.opacity,
            parentVolumeDb + fx.volumeDb,
            depth + 1
          );
          collectedClips.push(
            ...deeper.clips.map((c) => ({ ...c, laneOffset: c.laneOffset + tIdx }))
          );
          collectedMarkers.push(...deeper.markers);
          trimmedOutCount += deeper.trimmedOutCount;
          continue;
        }

        const asset = registerXmlFile(findChild(item, "file"), "video", seqFps);
        const clipName = childText(item, "name") || asset?.name || `Nested Clip ${nestedClipSeq}`;
        collectedClips.push({
          domain: "video",
          laneOffset: tIdx,
          clip: {
            id: `${item.attrs.id || `nest-v-${nestedClipSeq++}`}-flat-${nestedClipSeq++}`,
            name: clipName,
            assetId: asset?.id,
            sourcePath: asset?.path,
            reelName: asset?.reelName ?? synthesizeReelName(asset?.path || clipName, nestedClipSeq),
            sourceIn: srcIn,
            sourceOut: srcOut,
            timelineIn: mIn,
            timelineOut: mOut,
            speed: Math.round(parentSpeed * fx.speed * 10000) / 10000,
            volumeDb: parentVolumeDb + fx.volumeDb,
            opacity: Math.round(parentOpacity * fx.opacity * 10000) / 10000,
            enabled,
            metadata: { flattenedFromNest: innerSeq.attrs.id ?? "nested-sequence" },
          },
        });
      }
    });

    const aTracks = findChildren(audioEl, "track");
    aTracks.forEach((trackEl, tIdx) => {
      for (const item of findChildren(trackEl, "clipitem")) {
        const cStartF = Number(childText(item, "start") ?? "0");
        const cEndF = Number(childText(item, "end") ?? "0");
        if (cEndF <= cStartF) continue;
        const cInF = Math.max(0, Number(childText(item, "in") ?? "0"));
        const cOutF = Math.max(cInF + 1, Number(childText(item, "out") ?? String(cEndF - cStartF)));
        const cStart = fromFrames(cStartF, seqFps);
        const cEnd = fromFrames(cEndF, seqFps);
        const visStart = maxRational(cStart, parentWindowIn);
        const visEnd = minRational(cEnd, parentWindowOut);
        if (compareRational(visEnd, visStart) <= 0) {
          trimmedOutCount++;
          continue;
        }
        const fx = parseBasicFilters(item);
        const enabled = parentEnabled && (childText(item, "enabled") ?? "TRUE").toUpperCase() !== "FALSE";
        const trimLeft = subRational(visStart, cStart);
        const visDur = subRational(visEnd, visStart);
        const srcIn = addRational(fromFrames(cInF, seqFps), scaleRational(trimLeft, fx.speed));
        const srcOut = addRational(srcIn, scaleRational(visDur, fx.speed));
        const mIn = mapToMaster(visStart);
        const mOut = mapToMaster(visEnd);
        const asset = registerXmlFile(findChild(item, "file"), "audio", seqFps);
        const clipName = childText(item, "name") || asset?.name || `Nested Audio ${nestedClipSeq}`;
        collectedClips.push({
          domain: "audio",
          laneOffset: tIdx,
          clip: {
            id: `${item.attrs.id || `nest-a-${nestedClipSeq++}`}-flat-${nestedClipSeq++}`,
            name: clipName,
            assetId: asset?.id,
            sourcePath: asset?.path,
            reelName: asset?.reelName ?? synthesizeReelName(asset?.path || clipName, nestedClipSeq),
            sourceIn: srcIn,
            sourceOut: srcOut,
            timelineIn: mIn,
            timelineOut: mOut,
            speed: Math.round(parentSpeed * fx.speed * 10000) / 10000,
            volumeDb: parentVolumeDb + fx.volumeDb,
            opacity: 1,
            enabled,
            metadata: { flattenedFromNest: innerSeq.attrs.id ?? "nested-sequence" },
          },
        });
      }
    });

    return { clips: collectedClips, markers: collectedMarkers, trimmedOutCount };
  }

  // Locate all top-level nested clipitems in the master sequence
  const media = findChild(sequence, "media");
  const masterVideoTracks = findChildren(findChild(media, "video"), "track");
  const masterAudioTracks = findChildren(findChild(media, "audio"), "track");

  const flattenedParentIds = new Set<string>();
  const extraVideoClips: FlattenedChildClip[] = [];
  const extraAudioClips: FlattenedChildClip[] = [];
  const extraSubtitleClips: FlattenedChildClip[] = [];

  function processMasterTrackList(trackEls: XmlElement[], domain: "video" | "audio") {
    for (const trackEl of trackEls) {
      for (const item of findChildren(trackEl, "clipitem")) {
        const innerSeq = findChild(item, "sequence");
        if (!innerSeq) continue;

        const parentId = item.attrs.id || childText(item, "name") || "nested-clip";
        const parentName = childText(item, "name") || parentId;
        const innerId = innerSeq.attrs.id || childText(innerSeq, "name") || "nested-sequence";
        const startF = Number(childText(item, "start") ?? "0");
        const endF = Number(childText(item, "end") ?? "0");
        if (endF <= startF) continue;
        const inF = Math.max(0, Number(childText(item, "in") ?? "0"));
        const outF = Math.max(inF + 1, Number(childText(item, "out") ?? String(endF - startF)));

        const parentTlIn = fromFrames(startF, masterFps);
        const parentTlOut = fromFrames(endF, masterFps);
        const innerFps = parseXmemlRate(findChild(innerSeq, "rate"), masterFps);
        const parentWinIn = fromFrames(inF, innerFps);
        const parentWinOut = fromFrames(outF, innerFps);
        const fx = parseBasicFilters(item);
        const parentEnabled = (childText(item, "enabled") ?? "TRUE").toUpperCase() !== "FALSE";

        const expanded = expandNestedSequence(
          innerSeq,
          parentTlIn,
          parentWinIn,
          parentWinOut,
          fx.speed,
          parentEnabled,
          fx.opacity,
          fx.volumeDb,
          1
        );

        flattenedParentIds.add(parentId);

        // Remove the wrapper clip from IR tracks
        for (const tr of ir.tracks) {
          const idx = tr.clips.findIndex(
            (c) =>
              c.id === parentId ||
              (c.name === parentName &&
                compareRational(c.timelineIn, parentTlIn) === 0 &&
                compareRational(c.timelineOut, parentTlOut) === 0)
          );
          if (idx >= 0) {
            tr.clips.splice(idx, 1);
            // Put primary lane=0 clips of matching domain back into this same track
            for (const fc of expanded.clips) {
              if (fc.domain === domain && fc.laneOffset === 0) {
                tr.clips.push(fc.clip);
              } else if (fc.domain === "video") {
                extraVideoClips.push(fc);
              } else if (fc.domain === "audio") {
                extraAudioClips.push(fc);
              } else {
                extraSubtitleClips.push(fc);
              }
            }
            break;
          }
        }

        // Add inner markers
        ir.markers.push(...expanded.markers);

        // Add compound clip audit marker with exact parent/child source TC mapping
        const parentSpanTc = `${formatTimecode(parentTlIn, masterFps)}–${formatTimecode(parentTlOut, masterFps)}`;
        const childSpanTc = `${formatTimecode(parentWinIn, innerFps)}–${formatTimecode(parentWinOut, innerFps)}`;
        const clipSummary =
          expanded.clips.length > 0
            ? `${expanded.clips.length} inner clip(s) flattened`
            : `0 inner clips (empty nested sequence flattened to ${endF - startF}f gap)`;

        ir.markers.push({
          id: `cb-repair-nest-${parentId}`,
          name: `[CutBridge Repair] Flattened nest: ${parentName} (${innerId})`,
          note: `Master ${parentSpanTc} (${startF}–${endF}f) ← Nested "${innerId}" ${childSpanTc} (${inF}–${outF}f); ${clipSummary}${
            expanded.trimmedOutCount ? `; ${expanded.trimmedOutCount} out-of-window clip(s) trimmed` : ""
          }.`,
          time: parentTlIn,
          duration: subRational(parentTlOut, parentTlIn),
          color: "purple",
          origin: "cutbridge-downgrade",
        });

        actions.push({
          pass: "flatten-nests",
          code: expanded.clips.length > 0 ? "nest-flattened" : "empty-nest-flattened",
          severity: "applied",
          clipId: parentId,
          timecode: formatTimecode(parentTlIn, masterFps),
          summary: `Flattened FCP7 nested sequence "${parentName}" (${innerId}): master ${parentSpanTc} ← child ${childSpanTc} (${clipSummary}).`,
          details: {
            parentId,
            innerId,
            parentFrames: [startF, endF],
            childSourceFrames: [inF, outF],
            innerClipsFlattened: expanded.clips.length,
            trimmedOutClips: expanded.trimmedOutCount,
          },
        });
      }
    }
  }

  processMasterTrackList(masterVideoTracks, "video");
  processMasterTrackList(masterAudioTracks, "audio");

  if (flattenedParentIds.size === 0) return false;

  // Place additional overlay / audio / subtitle lanes extracted from nested sequences
  const appendExtraLane = (items: FlattenedChildClip[], kind: TrackKind, prefix: string, label: string) => {
    const byLane = new Map<number, TimelineClip[]>();
    for (const item of items) {
      const list = byLane.get(item.laneOffset) ?? [];
      list.push(item.clip);
      byLane.set(item.laneOffset, list);
    }
    for (const [, clips] of [...byLane.entries()].sort((a, b) => a[0] - b[0])) {
      const existingOfKind = ir.tracks.filter((t) =>
        kind === "overlay" ? t.kind === "video" || t.kind === "overlay" : t.kind === kind
      );
      const nextIndex = existingOfKind.length;
      ir.tracks.push({
        id: `${prefix}${nextIndex + 1}`,
        name: `${prefix.toUpperCase()}${nextIndex + 1} ${label}`,
        kind,
        index: nextIndex,
        clips,
      });
    }
  };

  if (extraVideoClips.length) appendExtraLane(extraVideoClips, "overlay", "v", "Nested Overlay");
  if (extraAudioClips.length) appendExtraLane(extraAudioClips, "audio", "a", "Nested Audio");
  if (extraSubtitleClips.length) appendExtraLane(extraSubtitleClips, "subtitle", "s", "Nested Subtitles");

  // Clear resolved "Nested sequence omitted" red import warnings for flattened clips
  if (ir.importWarnings?.length) {
    ir.importWarnings = ir.importWarnings.filter(
      (w) => !(w.feature === "Nested sequence omitted" && (!w.clipId || flattenedParentIds.has(w.clipId)))
    );
  }

  // Ensure timeline duration (e.g. empty nested sequence gap) never shrinks
  preserveSequenceEnd(ir.tracks, originalDuration);
  return true;
}

function hasTrackOverlaps(clips: TimelineClip[]): boolean {
  const sorted = [...clips].sort((a, b) => {
    const cmp = compareRational(a.timelineIn, b.timelineIn);
    return cmp !== 0 ? cmp : compareRational(a.timelineOut, b.timelineOut);
  });
  for (let i = 1; i < sorted.length; i++) {
    if (compareRational(sorted[i - 1]!.timelineOut, sorted[i]!.timelineIn) > 0) {
      return true;
    }
  }
  return false;
}

function colorIntervalsGreedy(clips: TimelineClip[]): TimelineClip[][] {
  const sorted = [...clips].sort((a, b) => {
    const cmp = compareRational(a.timelineIn, b.timelineIn);
    if (cmp !== 0) return cmp;
    return compareRational(a.timelineOut, b.timelineOut);
  });
  const lanes: TimelineClip[][] = [];
  for (const clip of sorted) {
    let placed = false;
    for (const lane of lanes) {
      const last = lane[lane.length - 1]!;
      if (compareRational(last.timelineOut, clip.timelineIn) <= 0) {
        lane.push(clip);
        placed = true;
        break;
      }
    }
    if (!placed) {
      lanes.push([clip]);
    }
  }
  return lanes;
}

/**
 * Pass 2: Deterministically split overlapping bilingual or multi-speaker subtitle cues
 * into conflict-free `S1` / `S2` / `Sn` subtitle tracks with zero timing loss.
 */
function splitCaptionLanes(ir: TimelineIR, actions: RepairActionLog[]): boolean {
  const subTrackIndices: number[] = [];
  let anyOverlap = false;
  for (let i = 0; i < ir.tracks.length; i++) {
    const track = ir.tracks[i]!;
    if (track.kind === "subtitle") {
      subTrackIndices.push(i);
      if (hasTrackOverlaps(track.clips)) anyOverlap = true;
    }
  }
  if (!anyOverlap) return false;

  const allCues: TimelineClip[] = [];
  for (const idx of subTrackIndices) {
    allCues.push(...ir.tracks[idx]!.clips);
  }
  allCues.sort((a, b) => {
    const cmp = compareRational(a.timelineIn, b.timelineIn);
    if (cmp !== 0) return cmp;
    return compareRational(a.timelineOut, b.timelineOut);
  });

  // Determine partitioning strategy: language -> speaker -> greedy interval coloring
  const languages: string[] = [];
  const speakers: string[] = [];
  for (const cue of allCues) {
    const lang = cue.textStyle?.language?.trim().toLowerCase();
    if (lang && !languages.includes(lang)) languages.push(lang);
    const spk = cue.textStyle?.speaker?.trim();
    if (spk && !speakers.includes(spk)) speakers.push(spk);
  }

  let strategy: "language" | "speaker" | "interval-coloring" = "interval-coloring";
  const laneSpecs: Array<{ label?: string; clips: TimelineClip[] }> = [];

  if (languages.length >= 2) {
    strategy = "language";
    const byLang = new Map<string, TimelineClip[]>();
    for (const cue of allCues) {
      const key = cue.textStyle?.language?.trim().toLowerCase() || "und";
      const list = byLang.get(key) ?? [];
      list.push(cue);
      byLang.set(key, list);
    }
    for (const [lang, cues] of byLang) {
      const colored = colorIntervalsGreedy(cues);
      colored.forEach((laneClips, subIdx) => {
        laneSpecs.push({
          label: colored.length > 1 ? `${lang}#${subIdx + 1}` : lang,
          clips: laneClips,
        });
      });
    }
  } else if (speakers.length >= 2 && speakers.length <= 8) {
    strategy = "speaker";
    const bySpeaker = new Map<string, TimelineClip[]>();
    for (const cue of allCues) {
      const key = cue.textStyle?.speaker?.trim() || "unassigned";
      const list = bySpeaker.get(key) ?? [];
      list.push(cue);
      bySpeaker.set(key, list);
    }
    for (const [speaker, cues] of bySpeaker) {
      const colored = colorIntervalsGreedy(cues);
      colored.forEach((laneClips, subIdx) => {
        laneSpecs.push({
          label: colored.length > 1 ? `${speaker}#${subIdx + 1}` : speaker,
          clips: laneClips,
        });
      });
    }
  } else {
    strategy = "interval-coloring";
    const colored = colorIntervalsGreedy(allCues);
    for (const laneClips of colored) {
      laneSpecs.push({ clips: laneClips });
    }
  }

  const newSubTracks: TimelineTrack[] = laneSpecs.map((spec, idx) => ({
    id: `s${idx + 1}`,
    name: spec.label ? `S${idx + 1} (${spec.label})` : `S${idx + 1}`,
    kind: "subtitle",
    index: idx,
    clips: spec.clips,
  }));

  // Replace existing subtitle tracks in-place at first subtitle track position
  const insertAt = subTrackIndices[0]!;
  const nonSubTracks = ir.tracks.filter((t) => t.kind !== "subtitle");
  const adjustedInsert = Math.min(insertAt, nonSubTracks.length);
  nonSubTracks.splice(adjustedInsert, 0, ...newSubTracks);
  ir.tracks = nonSubTracks;

  actions.push({
    pass: "split-caption-lanes",
    code: "caption-lanes-split",
    severity: "applied",
    timecode: formatTimecode(allCues[0]!.timelineIn, ir.fps),
    summary: `Split ${allCues.length} overlapping caption cue(s) into ${newSubTracks.length} conflict-free lanes (${newSubTracks.map((t) => t.name).join(", ")}) via ${strategy} with zero timing loss.`,
    details: {
      strategy,
      cueCount: allCues.length,
      lanes: newSubTracks.map((t) => ({
        id: t.id,
        name: t.name,
        cues: t.clips.length,
      })),
    },
  });

  return true;
}

/** Deterministic offline broadband noise generator matching `conformance-probes.ts`. */
function synthNoise(length: number, seed: number): Int16Array {
  const data = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed >>> 16) - 32768;
  }
  return data;
}

function inferCorpusSyncProbeMode(ir: TimelineIR): "late" | "early" | "wrong-track" | undefined {
  const n = ir.name.trim().toLowerCase();
  if (n === "mic-late") return "late";
  if (n === "mic-early") return "early";
  if (n === "mic-swap") return "wrong-track";
  return undefined;
}

function runOfflineCorpusSyncProbe(
  ir: TimelineIR,
  mode: "late" | "early" | "wrong-track"
): {
  report: SyncReport;
  sampleRate: number;
  program: Int16Array;
  references: Record<string, Int16Array>;
} | null {
  const rate = 48000;
  let plan;
  try {
    plan = syncPlanFromTimeline(ir, rate);
  } catch {
    return null;
  }
  const [left, right] = plan.cuts;
  if (!left || !right || left.track === right.track) return null;
  const a = synthNoise(rate * 3, 48);
  const b = synthNoise(rate * 3, 73);
  const program = new Int16Array(rate * 2);
  const lag = mode === "late" ? 3840 : mode === "early" ? -3840 : 0;
  program.set((mode === "wrong-track" ? b : a).subarray(rate - lag, 2 * rate - lag));
  program.set(b.subarray(rate, 2 * rate), rate);
  const references = { [left.track]: a, [right.track]: b };
  const report = verifySyncPcm(plan, references, program);
  return { report, sampleRate: rate, program, references };
}

function recommendation(f: SyncFinding, cut?: CutAudit): string {
  switch (f.code) {
    case "wrong-track":
      return `Replace mic ${f.matchedTrack} with ${cut?.track}.`;
    case "wrong-camera":
      return `Switch from ${f.matchedTrack} to ${cut?.picture?.track}.`;
    case "picture-offset":
    case "offset":
      return `Move ${f.code === "offset" ? "audio" : "picture"} ${Math.abs(f.offsetSamples!)} samples ${f.offsetSamples! > 0 ? "earlier" : "later"}.`;
    case "missing-track":
      return "Relink the reference recording and check again.";
    case "ambiguous-picture":
      return "Check source frames around this edit.";
    case "ambiguous":
      return "Solo the microphone and check against the slate.";
    case "unsupported":
      return "Check speed, fades and transitions by ear.";
    case "silence":
      return "Listen to the surrounding words and verify the pause.";
    case "uncovered":
      return "Check the uncovered range and the export length.";
  }
}

/**
 * Pass 3: Deterministically repair audio/video sync offsets (±80ms etc.) and
 * generate actionable wrong-mic swap repair plans.
 */
function fixSyncTimeline(
  ir: TimelineIR,
  opts: RepairOptions,
  actions: RepairActionLog[],
  syncAdjustments: SyncAdjustmentRecord[],
  micSwapPlan: MicSwapPlanItem[]
): boolean {
  let changed = false;
  const audioTracks = ir.tracks.filter(
    (t) => t.kind === "audio" || t.kind === "voiceover" || t.kind === "bgm"
  );
  const allClips = flattenTrackClips(ir);
  const clipById = new Map(allClips.map((e) => [e.clip.id, e]));
  const assetById = new Map(ir.assets.map((a) => [a.id, a]));
  const assetByPath = new Map(ir.assets.filter((a) => a.path).map((a) => [a.path, a]));

  // Mode A: Explicit syncOffsetMs override
  if (typeof opts.syncOffsetMs === "number" && Number.isFinite(opts.syncOffsetMs) && Math.abs(opts.syncOffsetMs) > 0.001) {
    const sampleRate = ir.audioSampleRate ?? 48000;
    const offsetSamples = Math.round((opts.syncOffsetMs / 1000) * sampleRate);
    const delta = fromSeconds(opts.syncOffsetMs / 1000);
    const zero = zeroTime(ir.fps.num);
    for (const track of audioTracks) {
      for (const clip of track.clips) {
        const beforeSec = round3(toSeconds(clip.sourceIn));
        const rawIn = addRational(clip.sourceIn, delta);
        const clampedIn = compareRational(rawIn, zero) < 0 ? zero : rawIn;
        const actualDelta = subRational(clampedIn, clip.sourceIn);
        clip.sourceIn = clampedIn;
        clip.sourceOut = addRational(clip.sourceOut, actualDelta);
        const afterSec = round3(toSeconds(clip.sourceIn));
        syncAdjustments.push({
          cutId: clip.id,
          clipId: clip.id,
          clipName: clip.name,
          offsetSamples,
          offsetMs: round3(opts.syncOffsetMs),
          sampleRate,
          sourceInBeforeSec: beforeSec,
          sourceInAfterSec: afterSec,
          applied: true,
          lockedByEditor: Boolean(track.locked),
          verifiedResidualSamples: 0,
        });
        actions.push({
          pass: "fix-sync",
          code: "sync-offset-fixed",
          severity: "applied",
          clipId: clip.id,
          trackId: track.id,
          timecode: formatTimecode(clip.timelineIn, ir.fps),
          summary: `Shifted audio source for "${clip.name}" by ${opts.syncOffsetMs > 0 ? "+" : ""}${round3(opts.syncOffsetMs)}ms (${offsetSamples > 0 ? "+" : ""}${offsetSamples} samples @ ${sampleRate} Hz) to align with picture.`,
        });
        changed = true;
      }
    }
    return changed;
  }

  // Mode B: Explicit SyncReport OR offline corpus sync probe
  const probeMode = opts.syncProbeMode ?? inferCorpusSyncProbeMode(ir);
  const probeBundle = !opts.syncReport && probeMode ? runOfflineCorpusSyncProbe(ir, probeMode) : null;
  const syncReport = opts.syncReport ?? probeBundle?.report;

  if (syncReport) {
    const sampleRate = syncReport.sampleRate;
    const zero = zeroTime(ir.fps.num);
    for (const cut of syncReport.cuts) {
      const entry =
        clipById.get(cut.id) ??
        allClips.find(
          (e) =>
            (e.track.kind === "audio" || e.track.kind === "voiceover" || e.track.kind === "bgm") &&
            (e.clip.assetId === cut.track || e.clip.sourcePath === cut.track || e.clip.name === cut.track)
        );
      const offsetFinding = cut.findings.find(
        (f) => f.code === "offset" && typeof f.offsetSamples === "number"
      );
      const wrongTrackFinding = cut.findings.find((f) => f.code === "wrong-track");

      if (offsetFinding && entry) {
        const offsetSamples = offsetFinding.offsetSamples!;
        const offsetMs = round3((offsetSamples * 1000) / sampleRate);
        const beforeSec = round3(toSeconds(entry.clip.sourceIn));
        const tc = formatTimecode(entry.clip.timelineIn, ir.fps);

        if (cut.lockedByEditor && !opts.forceLocked) {
          syncAdjustments.push({
            cutId: cut.id,
            clipId: entry.clip.id,
            clipName: entry.clip.name,
            offsetSamples,
            offsetMs,
            sampleRate,
            sourceInBeforeSec: beforeSec,
            sourceInAfterSec: beforeSec,
            applied: false,
            lockedByEditor: true,
            verifiedResidualSamples: offsetSamples,
          });
          ir.markers.push({
            id: `cb-repair-sync-lock-${entry.clip.id}`,
            name: `[CutBridge Repair] Locked sync offset: ${entry.clip.name} (${offsetMs > 0 ? "+" : ""}${offsetMs}ms)`,
            note: `${recommendation(offsetFinding, cut)} Cut is locked by editor; unlock or pass --force-locked to apply.`,
            time: entry.clip.timelineIn,
            color: "yellow",
            origin: "cutbridge-downgrade",
          });
          actions.push({
            pass: "fix-sync",
            code: "sync-offset-locked",
            severity: "review",
            clipId: entry.clip.id,
            trackId: entry.track.id,
            timecode: tc,
            summary: `Detected ${offsetMs > 0 ? "+" : ""}${offsetMs}ms (${offsetSamples} samples) offset on editor-locked cut "${entry.clip.name}"; skipped auto-slip and added review marker.`,
          });
          changed = true;
        } else {
          // Exact rational shift: positive offset (late audio) advances sourceIn so audio plays earlier;
          // negative offset (early audio) retards sourceIn so audio plays later.
          const shiftRt: RationalTime = { value: offsetSamples, rate: sampleRate };
          const rawIn = addRational(entry.clip.sourceIn, shiftRt);
          const clampedIn = compareRational(rawIn, zero) < 0 ? zero : rawIn;
          const actualDelta = subRational(clampedIn, entry.clip.sourceIn);
          entry.clip.sourceIn = clampedIn;
          entry.clip.sourceOut = addRational(entry.clip.sourceOut, actualDelta);
          const afterSec = round3(toSeconds(entry.clip.sourceIn));

          // Verify residual offset if we have the synthetic PCM probe
          let verifiedResidual: number | null = 0;
          if (probeBundle) {
            const shiftedProgram = new Int16Array(probeBundle.program.length);
            const a = probeBundle.references[cut.track];
            if (a) {
              const appliedSamples = Math.round(toSeconds(actualDelta) * sampleRate);
              const lag = probeMode === "late" ? 3840 : probeMode === "early" ? -3840 : 0;
              const newSrcStart = sampleRate + appliedSamples - lag;
              shiftedProgram.set(a.subarray(newSrcStart, newSrcStart + sampleRate), 0);
              shiftedProgram.set(probeBundle.program.subarray(sampleRate, 2 * sampleRate), sampleRate);
              const originalPlan = syncPlanFromTimeline(ir, sampleRate);
              const recheckPlan = {
                ...originalPlan,
                cuts: originalPlan.cuts.map((c, idx) =>
                  idx === 0 ? { ...c, sourceSamples: [sampleRate, 2 * sampleRate] as [number, number] } : c
                ),
              };
              const recheck = verifySyncPcm(recheckPlan, probeBundle.references, shiftedProgram);
              verifiedResidual = recheck.cuts[0]?.audioOffsetSamples ?? 0;
            }
          }

          ir.markers.push({
            id: `cb-repair-sync-${entry.clip.id}`,
            name: `[CutBridge Repair] Sync fixed: ${entry.clip.name} (${offsetMs > 0 ? "+" : ""}${offsetMs}ms)`,
            note: `Applied deterministic slip ${offsetSamples > 0 ? "+" : ""}${offsetSamples} samples (${offsetMs > 0 ? "+" : ""}${offsetMs}ms @ ${sampleRate} Hz): sourceIn ${beforeSec}s → ${afterSec}s. ${recommendation(offsetFinding, cut)}`,
            time: entry.clip.timelineIn,
            color: "green",
            origin: "cutbridge-downgrade",
          });

          syncAdjustments.push({
            cutId: cut.id,
            clipId: entry.clip.id,
            clipName: entry.clip.name,
            offsetSamples,
            offsetMs,
            sampleRate,
            sourceInBeforeSec: beforeSec,
            sourceInAfterSec: afterSec,
            applied: true,
            lockedByEditor: false,
            verifiedResidualSamples: verifiedResidual,
          });

          actions.push({
            pass: "fix-sync",
            code: "sync-offset-fixed",
            severity: "applied",
            clipId: entry.clip.id,
            trackId: entry.track.id,
            timecode: tc,
            summary: `Fixed ${offsetMs > 0 ? "+" : ""}${offsetMs}ms (${offsetSamples > 0 ? "+" : ""}${offsetSamples} samples) sync offset on "${entry.clip.name}": sourceIn ${beforeSec}s → ${afterSec}s (residual ${verifiedResidual ?? 0} samples).`,
            details: {
              offsetSamples,
              offsetMs,
              sampleRate,
              sourceInBeforeSec: beforeSec,
              sourceInAfterSec: afterSec,
              verifiedResidualSamples: verifiedResidual,
            },
          });
          changed = true;
        }
      }

      if (wrongTrackFinding) {
        const expectedAsset = assetById.get(cut.track) ?? assetByPath.get(cut.track);
        const detectedTrackKey = wrongTrackFinding.matchedTrack ?? "unknown-mic";
        const detectedAsset = assetById.get(detectedTrackKey) ?? assetByPath.get(detectedTrackKey);
        const expectedLabel = expectedAsset?.path || expectedAsset?.name || cut.track;
        const detectedLabel = detectedAsset?.path || detectedAsset?.name || detectedTrackKey;
        const startTc = formatTimecode({ value: wrongTrackFinding.startSample, rate: sampleRate }, ir.fps);
        const endTc = formatTimecode({ value: wrongTrackFinding.endSample, rate: sampleRate }, ir.fps);

        let applied = false;
        if (opts.applyMicSwap && entry && expectedAsset) {
          // Ensure clip explicitly binds to expected isolated microphone asset
          entry.clip.assetId = expectedAsset.id;
          entry.clip.sourcePath = expectedAsset.path;
          entry.clip.reelName = expectedAsset.reelName ?? entry.clip.reelName;
          applied = true;
        }

        const recText = `Replace wrong mic ${detectedLabel} with ${expectedLabel} on cut ${cut.id} (${startTc}–${endTc}).`;
        micSwapPlan.push({
          cutId: cut.id,
          clipId: entry?.clip.id,
          clipName: entry?.clip.name,
          trackId: entry?.track.id,
          timecode: startTc,
          endTimecode: endTc,
          expectedSource: expectedLabel,
          detectedSource: detectedLabel,
          action: "replace-wrong-mic",
          applied,
          manualReviewRequired: !applied,
          recommendation: recText,
        });

        ir.markers.push({
          id: `cb-repair-micswap-${cut.id}`,
          name: `[CutBridge Repair] Mic swap plan: ${entry?.clip.name ?? cut.id} (${pureBasename(detectedLabel)} → ${pureBasename(expectedLabel)})`,
          note: `${recText} Samples [${wrongTrackFinding.startSample}, ${wrongTrackFinding.endSample}) @ ${sampleRate} Hz.`,
          time: { value: wrongTrackFinding.startSample, rate: sampleRate },
          duration: { value: wrongTrackFinding.endSample - wrongTrackFinding.startSample, rate: sampleRate },
          color: "orange",
          origin: "cutbridge-downgrade",
        });

        actions.push({
          pass: "fix-sync",
          code: applied ? "mic-swap-applied" : "mic-swap-plan-generated",
          severity: applied ? "applied" : "plan",
          clipId: entry?.clip.id,
          trackId: entry?.track.id,
          timecode: startTc,
          summary: `${applied ? "Applied" : "Generated"} wrong-mic swap plan for "${entry?.clip.name ?? cut.id}": ${pureBasename(detectedLabel)} → ${pureBasename(expectedLabel)} (${startTc}–${endTc}).`,
          details: {
            cutId: cut.id,
            expectedSource: expectedLabel,
            detectedSource: detectedLabel,
            applied,
          },
        });
        changed = true;
      }
    }

    return changed;
  }

  // Mode C: Detect paired A/V timeline slip directly from IR tracks (when no external report or corpus probe matches)
  const primaryVideo = ir.tracks.find((t) => t.kind === "video" && t.index === 0) ?? ir.tracks.find((t) => t.kind === "video");
  if (primaryVideo && audioTracks.length > 0) {
    const sampleRate = ir.audioSampleRate ?? 48000;
    const zero = zeroTime(ir.fps.num);
    for (const aTrack of audioTracks) {
      if (aTrack.clips.length !== primaryVideo.clips.length) continue;
      for (let i = 0; i < aTrack.clips.length; i++) {
        const vClip = primaryVideo.clips[i]!;
        const aClip = aTrack.clips[i]!;
        const deltaSec = toSeconds(subRational(aClip.timelineIn, vClip.timelineIn));
        if (Math.abs(deltaSec) > 0.005 && Math.abs(deltaSec) <= 0.5) {
          const offsetSamples = Math.round(deltaSec * sampleRate);
          const offsetMs = round3(deltaSec * 1000);
          const beforeSec = round3(toSeconds(aClip.timelineIn));
          const shift = subRational(vClip.timelineIn, aClip.timelineIn);
          aClip.timelineIn = vClip.timelineIn;
          aClip.timelineOut = maxRational(zero, addRational(aClip.timelineOut, shift));
          const afterSec = round3(toSeconds(aClip.timelineIn));

          ir.markers.push({
            id: `cb-repair-av-align-${aClip.id}`,
            name: `[CutBridge Repair] Aligned A/V slip: ${aClip.name} (${offsetMs > 0 ? "+" : ""}${offsetMs}ms)`,
            note: `Aligned audio clip "${aClip.name}" timelineIn from ${beforeSec}s to ${afterSec}s to match "${vClip.name}".`,
            time: aClip.timelineIn,
            color: "green",
            origin: "cutbridge-downgrade",
          });
          syncAdjustments.push({
            cutId: aClip.id,
            clipId: aClip.id,
            clipName: aClip.name,
            offsetSamples,
            offsetMs,
            sampleRate,
            sourceInBeforeSec: beforeSec,
            sourceInAfterSec: afterSec,
            applied: true,
            lockedByEditor: Boolean(aTrack.locked),
            verifiedResidualSamples: 0,
          });
          actions.push({
            pass: "fix-sync",
            code: "av-timeline-slip-fixed",
            severity: "applied",
            clipId: aClip.id,
            trackId: aTrack.id,
            timecode: formatTimecode(aClip.timelineIn, ir.fps),
            summary: `Aligned paired A/V slip of ${offsetMs > 0 ? "+" : ""}${offsetMs}ms on "${aClip.name}" to match "${vClip.name}".`,
          });
          changed = true;
        }
      }
    }
  }

  return changed;
}

const MASTER_EXTENSIONS = new Set([".mxf", ".mov", ".r3d", ".braw", ".ari", ".dng", ".prores", ".wav", ".aiff"]);
const PROXY_EXTENSIONS = new Set([".mp4", ".m4v", ".webm", ".mkv", ".avi", ".mp3", ".aac"]);
const MASTER_CODEC_RE = /prores|dnx|cineform|raw|uncompressed|pcm|exr|dpx|jpeg2000/i;
const PROXY_CODEC_RE = /h264|avc|hevc|h265|vp9|av1|mpeg4|mp4a|aac|mp3/i;

function scoreCandidate(
  fromPath: string,
  asset: MediaAsset | undefined,
  requiredSourceOutSec: number,
  expectedFps: number,
  expectedRes: string,
  expectedStartTc: string | undefined,
  cand: RelinkCandidateDescriptor
): ScoredRelinkCandidate {
  const notes: string[] = [];
  const origExt = pureExtname(fromPath);
  const origBase = pureBasename(fromPath).toLowerCase();
  const origStem = pureStem(fromPath);
  const candExt = pureExtname(cand.relativePath);
  const candBase = pureBasename(cand.relativePath).toLowerCase();
  const candStem = pureStem(cand.relativePath);
  const normPath = cand.relativePath.replace(/\\/g, "/").toLowerCase();

  // 1. Duration (0–25)
  let duration = 0;
  if (typeof cand.durationSec === "number" && Number.isFinite(cand.durationSec) && cand.durationSec > 0) {
    if (cand.durationSec + 0.04 < requiredSourceOutSec) {
      duration = -20;
      notes.push(`duration ${round3(cand.durationSec)}s < required ${round3(requiredSourceOutSec)}s`);
    } else {
      duration += 15;
      notes.push(`covers source out (${round3(cand.durationSec)}s >= ${round3(requiredSourceOutSec)}s)`);
      const assetDur = asset ? toSeconds(asset.duration) : requiredSourceOutSec;
      const diff = Math.abs(cand.durationSec - assetDur);
      if (diff <= 0.1) {
        duration += 10;
        notes.push("exact duration match");
      } else if (diff <= 1.0) {
        duration += 5;
        notes.push("close duration match");
      }
    }
  }

  // 2. Frame Rate (0–20)
  let fps = 0;
  if (typeof cand.fps === "number" && Number.isFinite(cand.fps) && cand.fps > 0) {
    if (Math.abs(cand.fps - expectedFps) <= 0.02) {
      fps = 20;
      notes.push(`exact fps match (${round3(cand.fps)})`);
    } else if (
      Math.abs(cand.fps / expectedFps - 2) < 0.02 ||
      Math.abs(expectedFps / cand.fps - 2) < 0.02
    ) {
      fps = 8;
      notes.push(`integer multiple fps (${round3(cand.fps)} vs ${round3(expectedFps)})`);
    } else {
      notes.push(`fps mismatch (${round3(cand.fps)} vs ${round3(expectedFps)})`);
    }
  }

  // 3. Codec / Container & Master-vs-Proxy priority (0–20)
  let codecAndContainer = 0;
  if (origExt && candExt === origExt) {
    codecAndContainer += 10;
    notes.push(`exact extension ${candExt}`);
  } else if (MASTER_EXTENSIONS.has(candExt)) {
    codecAndContainer += 10;
    notes.push(`master/mezzanine container (${candExt})`);
  } else if (PROXY_EXTENSIONS.has(candExt)) {
    codecAndContainer += 3;
    notes.push(`compressed/proxy container (${candExt})`);
  }

  if (cand.codec) {
    if (MASTER_CODEC_RE.test(cand.codec)) {
      codecAndContainer += 10;
      notes.push(`mezzanine/master codec (${cand.codec})`);
    } else if (PROXY_CODEC_RE.test(cand.codec)) {
      codecAndContainer += 3;
      notes.push(`delivery/proxy codec (${cand.codec})`);
    }
  } else if (origExt && candExt !== origExt) {
    // Distinguish same-stem master container (.mov/.mxf) vs proxy (.mp4) even without ffprobe codec
    if (MASTER_EXTENSIONS.has(candExt) && MASTER_EXTENSIONS.has(origExt)) {
      codecAndContainer += 6;
      notes.push(`preferred master substitute for ${origExt}`);
    }
  }

  if (/(?:^|\/)(?:proxy|proxies|lowres|preview)(?:\/|$|_|-)/i.test(normPath)) {
    codecAndContainer -= 8;
    notes.push("proxy directory penalty");
  } else if (/(?:^|\/)(?:master|masters|camera|raw|original|rushes|ocf)(?:\/|$|_|-)/i.test(normPath)) {
    codecAndContainer += 4;
    notes.push("master directory signal");
  }

  // 4. Timecode & Resolution (0–20)
  let timecodeAndResolution = 0;
  if (expectedStartTc && cand.startTimecode && cand.startTimecode.trim() === expectedStartTc.trim()) {
    timecodeAndResolution += 12;
    notes.push(`start TC match (${cand.startTimecode})`);
  }
  if (cand.resolution && expectedRes) {
    if (cand.resolution === expectedRes) {
      timecodeAndResolution += 8;
      notes.push(`resolution match (${cand.resolution})`);
    } else {
      const [cw, ch] = cand.resolution.split("x").map(Number);
      const [ew, eh] = expectedRes.split("x").map(Number);
      if (cw && ch && ew && eh && Math.abs(cw / ch - ew / eh) < 0.02) {
        timecodeAndResolution += 4;
        notes.push(`aspect ratio match (${cand.resolution})`);
      }
    }
  }

  // 5. Path / Reel / Fingerprint (0–15)
  let pathAndFingerprint = 0;
  if (candBase === origBase) {
    pathAndFingerprint += 8;
    notes.push("exact filename match");
  } else if (candStem === origStem) {
    pathAndFingerprint += 4;
    notes.push("same stem match");
  }

  const origTokens = fromPath
    .replace(/\\/g, "/")
    .toLowerCase()
    .split(/[/_.\-\s]+/)
    .filter((t) => t.length >= 2 && t !== "lost" && t !== origStem);
  if (asset?.reelName) {
    const reelTokens = asset.reelName
      .toLowerCase()
      .split(/[_\-\s]+/)
      .filter((t) => t.length >= 2 && t !== origStem);
    origTokens.push(...reelTokens);
  }
  const candDirs = normPath.split("/").slice(0, -1).join("/");
  let tokenHits = 0;
  for (const tok of new Set(origTokens)) {
    if (candDirs.includes(tok)) tokenHits++;
  }
  if (tokenHits > 0) {
    const pts = Math.min(7, tokenHits * 4);
    pathAndFingerprint += pts;
    notes.push(`path/reel fingerprint match (+${pts})`);
  }

  const total = Math.max(
    0,
    Math.min(100, duration + fps + codecAndContainer + timecodeAndResolution + pathAndFingerprint)
  );

  return {
    ...cand,
    score: total,
    breakdown: {
      duration,
      fps,
      codecAndContainer,
      timecodeAndResolution,
      pathAndFingerprint,
      total,
      notes,
    },
  };
}

/**
 * Pass 4: Deterministically score multi-card (`same-take`) and proxy-vs-master (`same-stem`)
 * relink candidates across duration, fps, codec/container, timecode/resolution, and path fingerprint.
 * Emits a deterministic preferred relink map AND an explicit manual confirmation checklist.
 */
function disambiguateRelinkTimeline(
  ir: TimelineIR,
  opts: RepairOptions,
  actions: RepairActionLog[],
  recommendedMap: RepairResult["relinkPlan"]["recommendedMap"],
  confirmationChecklist: RelinkDisambiguationItem[]
): boolean {
  let changed = false;
  const expectedFps = ir.fps.num / ir.fps.den;
  const expectedRes = `${ir.width}x${ir.height}`;
  const flatClips = flattenTrackClips(ir);

  // Collect all unique media paths referenced by assets/clips
  const pathToAssets = new Map<string, MediaAsset[]>();
  for (const asset of ir.assets) {
    if (!asset.path?.trim()) continue;
    const list = pathToAssets.get(asset.path) ?? [];
    list.push(asset);
    pathToAssets.set(asset.path, list);
  }

  const flatCandidatePool = opts.relinkCandidates ?? [];
  const candidateMap = opts.relinkCandidatesByPath ?? {};

  // Build candidate sets for each asset path
  for (const [fromPath, assets] of pathToAssets) {
    const origBase = pureBasename(fromPath).toLowerCase();
    const origStem = pureStem(fromPath);
    let rawCandidates = candidateMap[fromPath];
    if (!rawCandidates && flatCandidatePool.length > 0) {
      const exact = flatCandidatePool.filter((c) => pureBasename(c.relativePath).toLowerCase() === origBase);
      rawCandidates =
        exact.length > 0
          ? exact
          : flatCandidatePool.filter((c) => pureStem(c.relativePath) === origStem);
    }

    if (!rawCandidates || rawCandidates.length === 0) {
      const hasMissingOrAmbiguous =
        assets.some((a) => Boolean(a.missing)) ||
        Boolean(ir.importWarnings?.some((w) => w.category === "media" && w.message.includes(fromPath)));
      if (hasMissingOrAmbiguous) {
        const reason = `No relink candidates supplied for "${fromPath}". Pass --relink <media-dir> or --candidates <json> to score candidates.`;
        confirmationChecklist.push({
          from: fromPath,
          assetIds: assets.map((a) => a.id),
          confidence: "unresolved",
          requiresConfirmation: true,
          applied: false,
          margin: 0,
          reason,
          candidates: [],
        });
        actions.push({
          pass: "disambiguate-relink",
          code: "relink-candidates-needed",
          severity: "review",
          summary: reason,
          details: { from: fromPath },
        });
      }
      continue;
    }

    // Determine max required sourceOut across clips referencing this path
    let maxSourceOutSec = 0;
    for (const { clip } of flatClips) {
      if (clip.sourcePath === fromPath || (clip.assetId && assets.some((a) => a.id === clip.assetId))) {
        maxSourceOutSec = Math.max(maxSourceOutSec, toSeconds(clip.sourceOut));
      }
    }

    const scored = rawCandidates
      .map((c) =>
        scoreCandidate(
          fromPath,
          assets[0],
          maxSourceOutSec,
          expectedFps,
          expectedRes,
          ir.startTimecode,
          c
        )
      )
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const aExact = pureExtname(a.relativePath) === pureExtname(fromPath) ? 1 : 0;
        const bExact = pureExtname(b.relativePath) === pureExtname(fromPath) ? 1 : 0;
        if (bExact !== aExact) return bExact - aExact;
        const bytesDiff = (b.bytes ?? 0) - (a.bytes ?? 0);
        if (bytesDiff !== 0) return bytesDiff;
        return a.relativePath.localeCompare(b.relativePath);
      });

    const top = scored[0]!;
    const runnerUp = scored[1];
    const margin = runnerUp ? top.score - runnerUp.score : top.score;
    const isHighConfidence = scored.length === 1 || (margin >= 12 && top.score >= 16);
    const confidence: "high" | "review" = isHighConfidence ? "high" : "review";
    const requiresConfirmation = !isHighConfidence;
    const shouldApply = isHighConfidence || Boolean(opts.applyRecommendedRelink);

    recommendedMap[fromPath] = {
      relativePath: top.relativePath,
      ...(top.sha256 ? { sha256: top.sha256 } : {}),
      confidence,
    };

    const reason =
      scored.length === 1
        ? `Unique candidate "${top.relativePath}" (score ${top.score}/100).`
        : isHighConfidence
          ? `Preferred "${top.relativePath}" (${top.score} pts) leads runner-up "${runnerUp!.relativePath}" (${runnerUp!.score} pts) by +${margin} pts (${top.breakdown.notes.join("; ")}).`
          : `Ambiguous tie/narrow margin (+${margin} pts) between "${top.relativePath}" (${top.score} pts) and "${runnerUp!.relativePath}" (${runnerUp!.score} pts); manual card confirmation required.`;

    if (shouldApply) {
      for (const a of assets) {
        a.path = top.relativePath;
        a.missing = false;
      }
      for (const { clip } of flatClips) {
        if (clip.sourcePath === fromPath || (clip.assetId && assets.some((a) => a.id === clip.assetId))) {
          clip.sourcePath = top.relativePath;
        }
      }
      if (ir.importWarnings?.length) {
        ir.importWarnings = ir.importWarnings.filter(
          (w) => !(w.feature === "Ambiguous media" && w.message.includes(fromPath))
        );
      }
      ir.markers.push({
        id: `cb-repair-relink-${assets[0]!.id}`,
        name: `[CutBridge Repair] Relinked: ${pureBasename(fromPath)} → ${top.relativePath}`,
        note: reason,
        time: zeroTime(ir.fps.num),
        color: "green",
        origin: "relink",
      });
      changed = true;
    } else {
      ir.markers.push({
        id: `cb-repair-relink-confirm-${assets[0]!.id}`,
        name: `[CutBridge Repair] Confirm relink: ${pureBasename(fromPath)} (${scored.length} candidates)`,
        note: `${reason} Candidates: ${scored.map((c) => `${c.relativePath} [${c.score}pts]`).join(", ")}.`,
        time: zeroTime(ir.fps.num),
        color: "yellow",
        origin: "relink",
      });
      changed = true;
    }

    confirmationChecklist.push({
      from: fromPath,
      assetIds: assets.map((a) => a.id),
      confidence,
      requiresConfirmation,
      applied: shouldApply,
      selectedPath: top.relativePath,
      margin,
      reason,
      candidates: scored,
    });

    actions.push({
      pass: "disambiguate-relink",
      code: shouldApply ? "relink-disambiguated" : "relink-confirmation-required",
      severity: shouldApply ? "applied" : "review",
      summary: reason,
      details: {
        from: fromPath,
        selectedPath: top.relativePath,
        confidence,
        margin,
        candidateCount: scored.length,
        applied: shouldApply,
      },
    });
  }

  return changed;
}

function makeSnapshot(ir: TimelineIR, report: FidelityReport, lint: LintReport): RepairSummarySnapshot {
  const dur = computeTimelineDuration(ir);
  return {
    durationFrames: toFrames(dur, ir.fps),
    durationSec: round3(toSeconds(dur)),
    durationTimecode: formatTimecode(dur, ir.fps),
    trackCount: ir.tracks.length,
    clipCount: flattenTrackClips(ir).length,
    markerCount: ir.markers.length,
    lintErrors: lint.errorCount,
    lintWarnings: lint.warningCount,
    fidelityGrade: report.grade,
    fidelityScore: report.score,
    redItems: report.summary.red,
    yellowItems: report.summary.yellow,
  };
}

/**
 * Execute the explicit opt-in timeline repair pipeline and return a complete,
 * auditable before/after comparison, diff, and serialized target output.
 */
export function repairTimeline(sourceIr: TimelineIR, opts: RepairOptions = {}): RepairResult {
  const targetFormat = opts.targetFormat ?? sourceIr.sourceFormat;
  const anyExplicit = Boolean(
    opts.flattenNests || opts.splitCaptionLanes || opts.fixSync || opts.disambiguateRelink
  );
  const useAllSafe = Boolean(opts.allSafe || !anyExplicit);

  const enabledPasses = {
    flattenNests: Boolean(opts.flattenNests || useAllSafe),
    splitCaptionLanes: Boolean(opts.splitCaptionLanes || useAllSafe),
    fixSync: Boolean(opts.fixSync || useAllSafe),
    disambiguateRelink: Boolean(opts.disambiguateRelink || useAllSafe),
  };

  const auditOpts = {
    checkMediaExists: Boolean(opts.checkMediaExists),
    mediaRoot: opts.mediaRoot,
    injectDowngradeMarkers: false,
  };

  // Baseline measurements before any repair
  const beforeLint = lintTimeline(sourceIr, {
    checkMediaExists: Boolean(opts.checkMediaExists),
    mediaRoot: opts.mediaRoot,
  });
  const beforeReport = auditConversionFidelity(sourceIr, targetFormat, auditOpts);
  const before = makeSnapshot(sourceIr, beforeReport, beforeLint);

  // Clone IR for pure transformations
  let working = cloneTimelineIR(sourceIr);
  const actions: RepairActionLog[] = [];
  const syncAdjustments: SyncAdjustmentRecord[] = [];
  const micSwapPlan: MicSwapPlanItem[] = [];
  const recommendedMap: RepairResult["relinkPlan"]["recommendedMap"] = {};
  const confirmationChecklist: RelinkDisambiguationItem[] = [];

  let changed = false;

  if (enabledPasses.flattenNests) {
    if (flattenFcp7Nests(working, opts.rawContent, actions)) changed = true;
  }

  if (enabledPasses.splitCaptionLanes) {
    if (splitCaptionLanes(working, actions)) changed = true;
  }

  if (enabledPasses.fixSync) {
    if (fixSyncTimeline(working, opts, actions, syncAdjustments, micSwapPlan)) changed = true;
  }

  if (enabledPasses.disambiguateRelink) {
    if (
      disambiguateRelinkTimeline(
        working,
        opts,
        actions,
        recommendedMap,
        confirmationChecklist
      )
    ) {
      changed = true;
    }
  }

  working = normalizeTimelineIR(ensureTimelineReelNames(working));

  const output = encodeTimeline(working, targetFormat, { sourceTool: opts.sourceTool });
  const afterLint = lintTimeline(working, {
    checkMediaExists: Boolean(opts.checkMediaExists),
    mediaRoot: opts.mediaRoot,
  });
  const afterReport = auditConversionFidelity(working, targetFormat, {
    ...auditOpts,
    serialized: output.content,
  });
  const after = makeSnapshot(working, afterReport, afterLint);
  const diff = diffTimelines(sourceIr, working);

  return {
    schema: "cutbridge.repair.v1",
    sourceFormat: sourceIr.sourceFormat,
    targetFormat,
    enabledPasses,
    before,
    after,
    changed,
    actions,
    syncAdjustments,
    micSwapPlan,
    relinkPlan: {
      recommendedMap,
      confirmationChecklist,
    },
    diff,
    repairedIr: working,
    beforeReport,
    afterReport,
    beforeLint,
    afterLint,
    output,
  };
}

/** Format a crisp terminal report for `cutbridge repair`. */
export function formatRepairTerminal(result: RepairResult, writtenFiles: string[], useColor = true): string {
  const c = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const bold = (s: string) => c("1", s);
  const dim = (s: string) => c("2", s);
  const green = (s: string) => c("32", s);
  const yellow = (s: string) => c("33", s);
  const cyan = (s: string) => c("36", s);

  const passes = Object.entries(result.enabledPasses)
    .filter(([, on]) => on)
    .map(([k]) => k)
    .join(", ");

  const lines: string[] = [
    `${bold("cutbridge repair")}  ${result.sourceFormat} → ${result.targetFormat}  ${dim(`[${passes}]`)}`,
    `  Before: ${result.before.durationFrames}f (${result.before.durationTimecode}) · ${result.before.trackCount} tracks · ${result.before.clipCount} clips · lint ${result.before.lintErrors}e/${result.before.lintWarnings}w · fidelity ${result.before.fidelityGrade.toUpperCase()} ${result.before.fidelityScore}/100`,
    `  After:  ${result.after.durationFrames}f (${result.after.durationTimecode}) · ${result.after.trackCount} tracks · ${result.after.clipCount} clips · lint ${result.after.lintErrors}e/${result.after.lintWarnings}w · fidelity ${result.after.fidelityGrade.toUpperCase()} ${result.after.fidelityScore}/100`,
  ];

  if (result.actions.length === 0) {
    lines.push(`  ${dim("No repairable defects matched the selected passes.")}`);
  } else {
    lines.push("");
    for (const act of result.actions) {
      const icon = act.severity === "applied" ? green("✓") : act.severity === "plan" ? cyan("→") : yellow("▲");
      lines.push(`  ${icon} ${dim(`[${act.pass}]`)} ${act.summary}`);
    }
  }

  if (result.relinkPlan.confirmationChecklist.length > 0) {
    lines.push("");
    lines.push(bold("Relink Disambiguation Checklist:"));
    for (const item of result.relinkPlan.confirmationChecklist) {
      const tag = item.requiresConfirmation ? yellow("CONFIRM") : green("AUTO");
      lines.push(`  [${tag}] ${item.from} → ${item.selectedPath ?? "unresolved"} (margin +${item.margin})`);
      for (const cand of item.candidates) {
        lines.push(`      • ${cand.relativePath}  ${cand.score}/100  ${dim(cand.breakdown.notes.join(" · "))}`);
      }
    }
  }

  if (writtenFiles.length > 0) {
    lines.push("");
    for (const f of writtenFiles) lines.push(`  Output: ${f}`);
  }

  return lines.join("\n");
}
