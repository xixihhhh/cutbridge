/**
 * Node-only local media SHA-256 hashing helper for `cutbridge verify-provenance --check-files`
 * and MCP `verify_provenance` (`checkFiles: true`).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import type { TimelineIR } from "./ir.js";

/** Compute SHA-256 hex digests for existing local media files referenced by a timeline. */
export function collectLocalMediaHashes(
  ir: TimelineIR,
  mediaRoot?: string
): Record<string, string> {
  const hashes: Record<string, string> = {};
  const seen = new Set<string>();
  const baseDir = mediaRoot ? resolve(mediaRoot) : process.cwd();

  const hashPath = (rawPath: string | undefined) => {
    if (!rawPath) return;
    const trimmed = rawPath.trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed) || seen.has(trimmed)) return;
    seen.add(trimmed);
    const localPath = trimmed.replace(/^file:\/\//i, "");
    const abs = isAbsolute(localPath) ? localPath : resolve(baseDir, localPath);
    if (!existsSync(abs)) return;
    const st = statSync(abs);
    if (!st.isFile()) return;
    const digest = createHash("sha256").update(readFileSync(abs)).digest("hex");
    hashes[trimmed] = digest;
    hashes[abs] = digest;
  };

  for (const asset of ir.assets) hashPath(asset.path);
  for (const track of ir.tracks) {
    if (track.kind === "subtitle") continue;
    for (const clip of track.clips) hashPath(clip.sourcePath);
  }
  return hashes;
}
