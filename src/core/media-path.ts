import { statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Resolve local references beside their timeline. Never request remote media. */
export function missingLocalFile(path: string, root = "."): boolean {
  if (/^https?:\/\//i.test(path)) return false;
  try {
    const file = /^file:/i.test(path) ? fileURLToPath(path) : resolve(root, path);
    return !statSync(file, { throwIfNoEntry: false })?.isFile();
  } catch {
    return true;
  }
}
