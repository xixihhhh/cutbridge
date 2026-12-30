/**
 * Media Relinker (`--relink <dir>`) & Timecode Offset Repair (`--tc-offset`).
 *
 * Fixes the #1 NLE interchange pain point ("Clip Not Found" / broken paths when
 * moving a CapCut/Jianying draft across machines or into DaVinci Resolve / Premiere,
 * and 01:00:00:00 vs 00:00:00:00 source timecode offset mismatches).
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { closeSync, lstatSync, openSync, readSync, readdirSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { type TimelineIR, cloneTimelineIR } from "./ir.js";
import {
  addRational,
  compareRational,
  fromSeconds,
  parseTimecode,
  zeroTime,
} from "./rational.js";

export interface MediaCandidate {
  relativePath: string;
  bytes: number;
  sha256: string;
  durationSec: number | null;
  resolution: string | null;
}
export type RelinkMap = Record<string, string | { relativePath: string; sha256?: string }>;
export interface RelinkResult {
  ir: TimelineIR;
  relinkedCount: number;
  unresolvedPaths: string[];
  ambiguous: Array<{ from: string; candidates: MediaCandidate[] }>;
  mappings: Array<{ from: string; to: string }>;
}

export function relinkSummary({ relinkedCount, unresolvedPaths, ambiguous, mappings }: RelinkResult) {
  return { relinkedCount, unresolvedPaths, ambiguous, mappings };
}

const key = (name: string) => name.normalize("NFC").toLowerCase();
const stem = (name: string) => key(basename(name, extname(name)));
const portable = (path: string) => path.split(sep).join("/");

function indexMediaFiles(root: string) {
  const byName = new Map<string, string[]>();
  const byStem = new Map<string, string[]>();
  const paths = new Map<string, string>();
  function add(index: Map<string, string[]>, name: string, file: string) {
    const list = index.get(name) ?? [];
    list.push(file);
    index.set(name, list);
  }
  function walk(dir: string) {
    // Never treat an incomplete (unreadable or depth-limited) scan as a unique match.
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith(".") || name === "node_modules") continue;
      const path = join(dir, name);
      const st = lstatSync(path);
      if (st.isDirectory()) walk(path);
      if (!st.isFile()) continue; // includes symlinks and devices
      paths.set(portable(relative(root, path)), path);
      add(byName, key(name), path);
      add(byStem, stem(name), path);
    }
  }
  if (!lstatSync(root).isDirectory()) throw new Error("Choose a local media folder.");
  walk(root);
  return { byName, byStem, paths };
}

function describe(root: string, path: string, probeMedia: boolean): MediaCandidate {
  const hash = createHash("sha256");
  const chunk = Buffer.allocUnsafe(1024 * 1024);
  const fd = openSync(path, "r");
  let bytes = 0;
  try {
    for (;;) {
      const count = readSync(fd, chunk);
      if (!count) break;
      hash.update(chunk.subarray(0, count));
      bytes += count;
    }
  } finally {
    closeSync(fd);
  }
  const result: MediaCandidate = {
    relativePath: portable(relative(root, path)), bytes, sha256: hash.digest("hex"),
    durationSec: null, resolution: null,
  };
  if (!probeMedia) return result;
  const probe = spawnSync("ffprobe", ["-v", "error", "-protocol_whitelist", "file",
    "-format_whitelist", "mov,matroska,webm,avi,wav,mp3,flac,ogg,aac,mpeg,mpegts,mxf,image2",
    "-show_entries", "stream=width,height:format=duration", "-of", "json", path],
    { encoding: "utf8", timeout: 10000, maxBuffer: 256 * 1024, windowsHide: true });
  if (probe.status === 0) {
    try {
      const info = JSON.parse(probe.stdout);
      const video = info.streams?.find((v: { width?: number; height?: number }) => v.width && v.height);
      if (video) result.resolution = String(video.width) + "x" + video.height;
      const duration = Number(info.format?.duration);
      if (Number.isFinite(duration)) result.durationSec = duration;
    } catch { /* Keep unknown metadata explicit; never break a tie by probe order. */ }
  }
  return result;
}

/** Map exact original paths to an indexed, project-relative choice. Never guess between cards. */
export function relinkTimelineMedia(
  ir: TimelineIR, mediaDir: string, map: RelinkMap = {}, options: { probeMedia?: boolean } = {}
): RelinkResult {
  if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("Expected a relink map object.");
  const out = cloneTimelineIR(ir);
  const root = resolve(mediaDir);
  const { byName, byStem, paths } = indexMediaFiles(root);
  const cache = new Map<string, MediaCandidate>();
  const describeOnce = (path: string) => {
    if (!cache.has(path)) cache.set(path, describe(root, path, options.probeMedia !== false));
    return cache.get(path)!;
  };
  const mappings: RelinkResult["mappings"] = [];
  const ambiguous: RelinkResult["ambiguous"] = [];
  const unresolvedPaths: string[] = [];
  const pathRemap = new Map<string, string | null>();
  function match(from: string) {
    if (pathRemap.has(from)) return pathRemap.get(from)!;
    let selected: string | undefined;
    if (Object.hasOwn(map, from)) {
      const choice = map[from];
      const path = typeof choice === "string" ? choice : choice?.relativePath;
      selected = path && paths.get(path);
      if (!selected) throw new Error("Choose an indexed relative media path for " + from);
      if (typeof choice === "object" && choice.sha256 !== undefined && describeOnce(selected).sha256 !== choice.sha256)
        throw new Error("The chosen media changed. Review the candidates again: " + from);
    } else {
      const name = basename(from.replace(/\\/g, "/"));
      const candidates = byName.get(key(name)) ?? byStem.get(stem(name)) ?? [];
      if (candidates.length === 1) selected = candidates[0];
      if (candidates.length > 1) ambiguous.push({ from, candidates: candidates.map(describeOnce) });
    }
    if (!selected) unresolvedPaths.push(from);
    else if (selected !== from) mappings.push({ from, to: selected });
    pathRemap.set(from, selected ?? null);
    return selected ?? null;
  }

  for (const asset of out.assets) {
    if (!asset.path) continue;
    const candidate = match(asset.path);
    asset.missing = !candidate;
    if (candidate) asset.path = candidate;
  }
  for (const track of out.tracks) {
    for (const clip of track.clips) {
      if (clip.sourcePath) clip.sourcePath = match(clip.sourcePath) ?? clip.sourcePath;
    }
  }
  for (const item of ambiguous) {
    (out.importWarnings ??= []).push({ category: "media", severity: "red",
      feature: "Ambiguous media", message: item.from + " has multiple candidates. Choose one with --relink-map." });
  }
  return { ir: out, relinkedCount: mappings.length, unresolvedPaths, ambiguous, mappings };
}

import type { RelinkCandidateDescriptor } from "./repair.js";

function parseProbeRate(raw?: string): number | null {
  if (!raw) return null;
  const [n, d = 1] = raw.split("/").map(Number);
  if (!n || !d || !Number.isFinite(n / d) || n / d <= 0) return null;
  return Math.round((n / d) * 1000) / 1000;
}

function describeForDisambiguation(
  root: string,
  path: string,
  probeMedia: boolean
): RelinkCandidateDescriptor {
  const base = describe(root, path, false);
  const out: RelinkCandidateDescriptor = {
    relativePath: base.relativePath,
    bytes: base.bytes,
    sha256: base.sha256,
    durationSec: null,
    fps: null,
    codec: null,
    resolution: null,
    startTimecode: null,
  };
  if (!probeMedia) return out;
  const probe = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "mov,matroska,webm,avi,wav,mp3,flac,ogg,aac,mpeg,mpegts,mxf,image2",
      "-show_entries",
      "stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate:stream_tags=timecode:format=duration:format_tags=timecode",
      "-of",
      "json",
      path,
    ],
    { encoding: "utf8", timeout: 10000, maxBuffer: 256 * 1024, windowsHide: true }
  );
  if (probe.status === 0) {
    try {
      const info = JSON.parse(probe.stdout) as {
        streams?: Array<{
          codec_type?: string;
          codec_name?: string;
          width?: number;
          height?: number;
          avg_frame_rate?: string;
          r_frame_rate?: string;
          tags?: { timecode?: string };
        }>;
        format?: { duration?: string; tags?: { timecode?: string } };
      };
      const video = info.streams?.find((s) => s.codec_type === "video" || (s.width && s.height));
      const audio = info.streams?.find((s) => s.codec_type === "audio");
      const primary = video ?? audio;
      if (video?.width && video?.height) out.resolution = `${video.width}x${video.height}`;
      if (primary?.codec_name) out.codec = primary.codec_name;
      if (video) out.fps = parseProbeRate(video.avg_frame_rate) ?? parseProbeRate(video.r_frame_rate);
      const dur = Number(info.format?.duration);
      if (Number.isFinite(dur) && dur > 0) out.durationSec = dur;
      const tc =
        video?.tags?.timecode ??
        info.format?.tags?.timecode ??
        info.streams?.find((s) => s.tags?.timecode)?.tags?.timecode;
      if (tc) out.startTimecode = tc;
    } catch {
      // Keep unknown metadata explicit.
    }
  }
  return out;
}

/**
 * Scan `mediaDir` for candidate files matching each asset path on `ir` (by exact filename
 * or stem) and collect deterministic metadata (bytes, SHA-256, optional ffprobe fps/codec/duration/TC)
 * for `repairTimeline(..., { disambiguateRelink: true })`.
 */
export function collectRelinkCandidatesFromDir(
  ir: TimelineIR,
  mediaDir: string,
  options: { probeMedia?: boolean } = {}
): Record<string, RelinkCandidateDescriptor[]> {
  const root = resolve(mediaDir);
  const { byName, byStem } = indexMediaFiles(root);
  const cache = new Map<string, RelinkCandidateDescriptor>();
  const describeOnce = (filePath: string) => {
    if (!cache.has(filePath)) {
      cache.set(filePath, describeForDisambiguation(root, filePath, options.probeMedia !== false));
    }
    return cache.get(filePath)!;
  };
  const result: Record<string, RelinkCandidateDescriptor[]> = {};
  const seenPaths = new Set<string>();
  for (const asset of ir.assets) {
    if (!asset.path?.trim() || seenPaths.has(asset.path)) continue;
    seenPaths.add(asset.path);
    const name = basename(asset.path.replace(/\\/g, "/"));
    const matches = byName.get(key(name)) ?? byStem.get(stem(name)) ?? [];
    if (matches.length > 0) {
      result[asset.path] = matches.map(describeOnce);
    }
  }
  return result;
}

/**
 * Shift source or timeline timecodes by an offset string (e.g. `"+01:00:00:00"`,
 * `"-00:00:02:00"`, `"+3.5s"`, `"-1.25s"`).
 */
export function applyTimecodeOffset(
  ir: TimelineIR,
  offsetSpec: string,
  target: "source" | "timeline" = "source"
): TimelineIR {
  const trimmed = offsetSpec.trim();
  const sign = trimmed.startsWith("-") ? -1 : 1;
  const unsigned = trimmed.replace(/^[+-]/, "").trim();

  let delta = zeroTime(ir.fps.num);
  if (/^\d{1,2}:\d{2}:\d{2}[:;]\d{2}$/.test(unsigned)) {
    delta = parseTimecode(unsigned, ir.fps);
  } else {
    const sec = Number(unsigned.replace(/s$/i, ""));
    if (!Number.isFinite(sec)) {
      throw new Error(
        `Invalid --tc-offset value "${offsetSpec}". Expected SMPTE timecode (e.g. +01:00:00:00) or seconds (e.g. -2.5s).`
      );
    }
    delta = fromSeconds(sec, ir.fps);
  }

  if (sign < 0) {
    delta = { value: -delta.value, rate: delta.rate };
  }

  const out = cloneTimelineIR(ir);
  const zero = zeroTime(ir.fps.num);

  for (const track of out.tracks) {
    for (const clip of track.clips) {
      if (target === "source") {
        const sIn = addRational(clip.sourceIn, delta);
        const sOut = addRational(clip.sourceOut, delta);
        clip.sourceIn = compareRational(sIn, zero) < 0 ? zero : sIn;
        clip.sourceOut = compareRational(sOut, clip.sourceIn) <= 0 ? clip.sourceIn : sOut;
      } else {
        const tIn = addRational(clip.timelineIn, delta);
        const tOut = addRational(clip.timelineOut, delta);
        clip.timelineIn = compareRational(tIn, zero) < 0 ? zero : tIn;
        clip.timelineOut = compareRational(tOut, clip.timelineIn) <= 0 ? clip.timelineIn : tOut;
      }
    }
  }

  if (target === "timeline") {
    for (const m of out.markers) {
      const t = addRational(m.time, delta);
      m.time = compareRational(t, zero) < 0 ? zero : t;
    }
  }

  return out;
}
