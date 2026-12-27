import { parseTimelineString } from "../src/core/formats.ts";
import { diffTimelines } from "../src/core/diff.ts";
import { lintTimeline } from "../src/core/linter.ts";
import { regular, request, text } from "./local.mjs";

const { mode, input, base } = request();
if (!["lint", "diff"].includes(mode) || Boolean(base) !== (mode === "diff")) throw new Error();
function load(file) {
  const path = regular(process.cwd(), file);
  if (!/\.(xml|fcpxml|otio|json|edl|srt|vtt|ass)$/i.test(path)) throw new Error();
  const content = text(path);
  if (/<!ENTITY|<!DOCTYPE[^>]*\b(?:SYSTEM|PUBLIC)\b/i.test(content)) throw new Error();
  return parseTimelineString(content, { filePath: file });
}
const timeline = load(input);
const lint = lintTimeline(timeline, { checkMediaExists: false });
const total = timeline.tracks.reduce((n, t) => n + t.clips.length, 0);
let changes = 0;
if (mode === "diff") {
  const previous = load(base);
  const diff = diffTimelines(previous, timeline);
  const assets = (ir) =>
    JSON.stringify(
      ir.tracks.map((track) =>
        track.clips.map((clip) => [
          clip.sourcePath,
          clip.assetId,
          clip.effects,
          clip.transitionIn,
          clip.transitionOut,
        ]),
      ),
    );
  changes =
    diff.stats.added +
    diff.stats.modified +
    diff.stats.removed +
    diff.stats.markerChanges +
    Number(assets(previous) !== assets(timeline)) +
    Number(
      diff.oldSummary.fps !== diff.newSummary.fps ||
        diff.oldSummary.resolution !== diff.newSummary.resolution ||
        diff.durationDeltaSec !== 0,
    );
}
const warnings = lint.warningCount + (timeline.importWarnings?.length ?? 0);
const status = !total ? "unverified" : changes || lint.errorCount || warnings ? "fail" : "pass";
process.stdout.write(
  JSON.stringify({ status, counts: { total, errors: lint.errorCount, warnings, changes } }),
);
