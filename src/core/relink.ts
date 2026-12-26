/**
 * Media Relinker (`--relink <dir>`) & Timecode Offset Repair (`--tc-offset`).
 *
 * Fixes the #1 NLE interchange pain point ("Clip Not Found" / broken paths when
 * moving a CapCut/Jianying draft across machines or into DaVinci Resolve / Premiere,
 * and 01:00:00:00 vs 00:00:00:00 source timecode offset mismatches).
 */
import { readdirSync, statSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { type TimelineIR, cloneTimelineIR } from "./ir.js";
import {
  addRational,
  compareRational,
  fromSeconds,
  parseTimecode,
  zeroTime,
} from "./rational.js";

export interface RelinkResult {
  ir: TimelineIR;
  relinkedCount: number;
  unresolvedPaths: string[];
  mappings: Array<{ from: string; to: string }>;
}

/** Recursively index files under `rootDir` by lowercase basename and stem. */
function indexMediaFiles(rootDir: string, maxDepth = 6): {
  byBasename: Map<string, string>;
  byStem: Map<string, string>;
} {
  const byBasename = new Map<string, string>();
  const byStem = new Map<string, string>();

  function walk(dir: string, depth: number): void {
    if (depth > maxDepth) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name.startsWith(".") || name === "node_modules") continue;
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full, depth + 1);
      } else if (st.isFile()) {
        const lowerBase = name.toLowerCase();
        if (!byBasename.has(lowerBase)) {
          byBasename.set(lowerBase, resolve(full));
        }
        const stem = name.slice(0, name.length - extname(name).length).toLowerCase();
        if (stem && !byStem.has(stem)) {
          byStem.set(stem, resolve(full));
        }
      }
    }
  }

  walk(resolve(rootDir), 0);
  return { byBasename, byStem };
}

function extractBasenameCrossPlatform(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  return basename(normalized);
}

/** Scan `mediaDir` recursively and relink broken or cross-OS media paths by filename / stem. */
export function relinkTimelineMedia(ir: TimelineIR, mediaDir: string): RelinkResult {
  const out = cloneTimelineIR(ir);
  const { byBasename, byStem } = indexMediaFiles(mediaDir);

  const mappings: Array<{ from: string; to: string }> = [];
  const unresolvedPaths: string[] = [];
  const pathRemap = new Map<string, string>();

  function tryResolve(origPath: string): string | null {
    if (!origPath) return null;
    if (pathRemap.has(origPath)) return pathRemap.get(origPath)!;
    const base = extractBasenameCrossPlatform(origPath);
    const exact = byBasename.get(base.toLowerCase());
    if (exact) {
      pathRemap.set(origPath, exact);
      return exact;
    }
    const stem = base.slice(0, base.length - extname(base).length).toLowerCase();
    const fuzzy = stem ? byStem.get(stem) : undefined;
    if (fuzzy) {
      pathRemap.set(origPath, fuzzy);
      return fuzzy;
    }
    return null;
  }

  for (const asset of out.assets) {
    if (!asset.path) continue;
    const matched = tryResolve(asset.path);
    if (matched) {
      if (matched !== asset.path) {
        mappings.push({ from: asset.path, to: matched });
        asset.path = matched;
      }
      asset.missing = false;
    } else {
      asset.missing = true;
      unresolvedPaths.push(asset.path);
    }
  }

  for (const track of out.tracks) {
    for (const clip of track.clips) {
      if (!clip.sourcePath) continue;
      const matched = tryResolve(clip.sourcePath);
      if (matched) {
        clip.sourcePath = matched;
      }
    }
  }

  return {
    ir: out,
    relinkedCount: mappings.length,
    unresolvedPaths: Array.from(new Set(unresolvedPaths)),
    mappings,
  };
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
