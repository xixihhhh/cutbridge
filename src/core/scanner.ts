/**
 * Local CapCut & 剪映 (Jianying) Desktop draft directory auto-scanner.
 *
 * Scans default macOS and Windows CapCut / Jianying draft roots (plus any custom
 * directory), inspects draft metadata, duration, clip counts, and detects whether
 * `draft_content.json` is plaintext or encrypted (checking for `template.json` fallback).
 */
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { readTimelineFile } from "./formats.js";
import { computeTimelineDuration } from "./ir.js";
import { toSeconds, frameRateToNumber } from "./rational.js";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { isEncryptedCapCutContent } from "../adapters/capcut.js";

export interface ScannedDraft {
  name: string;
  app: "CapCut" | "Jianying" | "Custom" | "Final Cut Pro";
  folderPath: string;
  contentPath: string;
  status: "ready" | "encrypted_with_fallback" | "encrypted" | "unreadable";
  fallbackPath?: string;
  durationSec?: number;
  fps?: number;
  trackCount?: number;
  modifiedAt: string;
}

export function getDefaultCapCutDraftRoots(): Array<{
  app: "CapCut" | "Jianying";
  path: string;
}> {
  const home = homedir();
  const candidates: Array<{ app: "CapCut" | "Jianying"; path: string }> = [
    // macOS CapCut
    {
      app: "CapCut",
      path: join(home, "Movies", "CapCut", "User Data", "Projects", "com.lveditor.draft"),
    },
    {
      app: "CapCut",
      path: join(
        home,
        "Library",
        "Containers",
        "com.lemon.lvoverseas",
        "Data",
        "Movies",
        "CapCut",
        "User Data",
        "Projects",
        "com.lveditor.draft"
      ),
    },
    // macOS Jianying (剪映专业版)
    {
      app: "Jianying",
      path: join(home, "Movies", "JianyingPro", "User Data", "Projects", "com.lveditor.draft"),
    },
    {
      app: "Jianying",
      path: join(
        home,
        "Library",
        "Containers",
        "com.lemon.lvpro",
        "Data",
        "Movies",
        "JianyingPro",
        "User Data",
        "Projects",
        "com.lveditor.draft"
      ),
    },
    // Windows CapCut / Jianying
    ...(process.env.LOCALAPPDATA
      ? [
          {
            app: "CapCut" as const,
            path: join(process.env.LOCALAPPDATA, "CapCut", "User Data", "Projects", "com.lveditor.draft"),
          },
          {
            app: "Jianying" as const,
            path: join(
              process.env.LOCALAPPDATA,
              "JianyingPro",
              "User Data",
              "Projects",
              "com.lveditor.draft"
            ),
          },
        ]
      : []),
  ];

  return candidates.filter((c) => existsSync(c.path));
}

function inspectDraftFolder(
  folderPath: string,
  app: ScannedDraft["app"]
): ScannedDraft | null {
  if (/\.fcpxmld$/i.test(folderPath)) {
    const info = {
      name: basename(folderPath), folderPath, app: "Final Cut Pro" as const,
      contentPath: join(folderPath, "Info.fcpxml"), modifiedAt: statSync(folderPath).mtime.toISOString(),
    };
    try {
      const { ir } = readTimelineFile(folderPath);
      return { ...info, status: "ready", durationSec: toSeconds(computeTimelineDuration(ir)),
        fps: frameRateToNumber(ir.fps), trackCount: ir.tracks.length };
    } catch {
      return { ...info, status: "unreadable" };
    }
  }
  const contentPath = join(folderPath, "draft_content.json");
  if (!existsSync(contentPath)) return null;

  let st;
  try {
    st = statSync(contentPath);
  } catch {
    return null;
  }

  let draftName = folderPath.split(/[\\/]/).pop() || "Untitled Draft";
  let durationSec: number | undefined;
  let fps: number | undefined;
  let trackCount: number | undefined;

  const metaPath = join(folderPath, "draft_meta_info.json");
  if (existsSync(metaPath)) {
    try {
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as Record<string, unknown>;
      if (typeof meta.draft_name === "string" && meta.draft_name.trim()) {
        draftName = meta.draft_name.trim();
      }
      if (typeof meta.tm_duration === "number" && meta.tm_duration > 0) {
        durationSec = Math.round((meta.tm_duration / 1_000_000) * 100) / 100;
      }
    } catch {
      // ignore invalid meta
    }
  }

  let raw = "";
  try {
    raw = readFileSync(contentPath, "utf8");
  } catch {
    return null;
  }

  if (isEncryptedCapCutContent(raw)) {
    const fallbacks = ["template.json", "draft_content.json.bak", "draft_info.json"];
    let fallbackPath: string | undefined;
    for (const fb of fallbacks) {
      const p = join(folderPath, fb);
      if (existsSync(p)) {
        try {
          const fbRaw = readFileSync(p, "utf8");
          if (!isEncryptedCapCutContent(fbRaw)) {
            fallbackPath = p;
            break;
          }
        } catch {
          // skip
        }
      }
    }

    return {
      name: draftName,
      app,
      folderPath,
      contentPath,
      status: fallbackPath ? "encrypted_with_fallback" : "encrypted",
      ...(fallbackPath ? { fallbackPath } : {}),
      durationSec,
      modifiedAt: st.mtime.toISOString(),
    };
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.name === "string" && parsed.name.trim()) {
      draftName = parsed.name.trim();
    }
    if (typeof parsed.duration === "number" && parsed.duration > 0) {
      durationSec = Math.round((parsed.duration / 1_000_000) * 100) / 100;
    }
    if (typeof parsed.fps === "number" && parsed.fps > 0) {
      fps = parsed.fps;
    }
    if (Array.isArray(parsed.tracks)) {
      trackCount = parsed.tracks.length;
    }
  } catch {
    // non-standard JSON
  }

  return {
    name: draftName,
    app,
    folderPath,
    contentPath,
    status: "ready",
    durationSec,
    fps,
    trackCount,
    modifiedAt: st.mtime.toISOString(),
  };
}

/** Scan local CapCut / Jianying draft directories (or an explicit root directory). */
export function scanLocalDrafts(customRoot?: string): {
  searchedRoots: string[];
  drafts: ScannedDraft[];
} {
  const roots = customRoot
    ? [{ app: "Custom" as const, path: resolve(customRoot) }]
    : getDefaultCapCutDraftRoots();

  const drafts: ScannedDraft[] = [];
  const searchedRoots: string[] = [];

  for (const root of roots) {
    if (!existsSync(root.path)) continue;
    searchedRoots.push(root.path);

    // Check if the root itself is a draft folder
    const direct = inspectDraftFolder(root.path, root.app);
    if (direct) {
      drafts.push(direct);
      continue;
    }

    let entries: string[];
    try {
      entries = readdirSync(root.path);
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.startsWith(".")) continue;
      const sub = join(root.path, entry);
      try {
        if (!lstatSync(sub).isDirectory()) continue;
      } catch {
        continue;
      }
      const found = inspectDraftFolder(sub, root.app);
      if (found) drafts.push(found);
    }
  }

  drafts.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return { searchedRoots, drafts };
}
