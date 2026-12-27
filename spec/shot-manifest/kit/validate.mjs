import Ajv from "ajv/dist/2020.js";
import { readFileSync } from "node:fs";

const ajv = new Ajv({ strict: true });
const compile = (name) =>
  ajv.compile(JSON.parse(readFileSync(new URL("../" + name, import.meta.url), "utf8")));
const visual = compile("1.0/visual.schema.json");
const dialogues = compile("dialogue/1/dialogues.schema.json");
const loss = compile("loss/1/loss.schema.json");
function problem(code, path, message) {
  throw Object.assign(new Error(code + " at " + (path || "/") + " · " + message), { code, path });
}
function check(validate, data, prefix = "") {
  if (!validate(data)) {
    const issue = validate.errors[0];
    problem("SCHEMA", prefix + issue.instancePath, issue.message);
  }
}
const us = (s) => Math.round(s * 1e6);
const kinds = [
  "video",
  "visual",
  "image",
  "photo",
  "still",
  "overlay",
  "subtitle",
  "audio",
  "voiceover",
  "bgm",
];
function unique(list, path, key = "id") {
  const seen = new Set();
  list.forEach((item, i) => {
    if (!item[key]?.trim() || seen.has(item[key]))
      problem("DUPLICATE_ID", path + "/" + i + "/" + key, "Provide a unique nonempty ID.");
    seen.add(item[key]);
  });
}
function safe(value, depth = 0) {
  if (depth > 64 || (typeof value === "number" && !Number.isFinite(value)))
    problem("LIMIT", "", "Use finite numbers and a shallower document.");
  if (!value || typeof value !== "object") return;
  for (const [k, v] of Object.entries(value)) {
    if (["__proto__", "prototype", "constructor"].includes(k))
      problem("UNSAFE_KEY", "", "Rename the reserved key.");
    safe(v, depth + 1);
  }
}

export function validateLoss(data) {
  check(loss, data);
}
export function validateDialogues(table) {
  check(dialogues, table, "/dialogues");
  unique(table.cues, "/dialogues/cues", "dialogueId");
  for (const [i, c] of table.cues.entries()) {
    const path = "/dialogues/cues/" + i;
    if (c.startUs >= c.endUs || c.endUs > table.durationUs || !c.text.trim())
      problem("DIALOGUE_CLOCK", path, "Keep the full cue inside the program.");
    for (const seg of c.segments) {
      const [a, b] = seg.timelineUs,
        [x, y] = seg.sourceUs;
      if (a >= b || x >= y || a < c.startUs || b > c.endUs)
        problem("DIALOGUE_CLOCK", path + "/segments", "Keep segment ranges positive and inside the cue.");
    }
  }
}

/** Never open source_uri. A host can supply already verified local digests separately. */
export function validateDocument(doc, observed) {
  safe(doc);
  check(visual, doc);
  unique(doc.tracks, "/tracks");
  unique(doc.shots, "/shots");
  const tracks = new Map(doc.tracks.map((track) => [track.id, track.kind]));
  const review = new Set();
  if (doc.dialogues) validateDialogues(doc.dialogues);
  const cues = new Map(doc.dialogues?.cues.map((c) => [c.dialogueId, c]));
  const ids = new Set();
  for (const [i, s] of doc.shots.entries()) {
    const path = "/shots/" + i;
    const declared = [s.track_id, s.trackId, s.track].filter((v) => v !== undefined);
    const named = [s.kind, s.track_type, s.track_kind, s.type, s.media_kind].filter((v) => v !== undefined);
    if (new Set(declared).size > 1 || declared.some((id) => !tracks.has(id)))
      problem("MISSING_TRACK", path, "Choose a single declared track.");
    if (named.some((v) => !kinds.includes(v)))
      problem("UNKNOWN_TRACK", path, "Declare an explicit media kind.");
    if (
      declared.some((id) => tracks.get(id) !== "video") ||
      named.some((v) => !kinds.slice(0, 5).includes(v))
    ) {
      review.add("non-visual");
      continue;
    }
    if (!s.source_uri.trim()) problem("SCHEMA", path + "/source_uri", "Bind a visual asset.");
    const a = us(s.timeline_in_s),
      b = us(s.timeline_out_s),
      x = us(s.source_in_s),
      y = us(s.source_out_s);
    if (![a, b, x, y].every(Number.isSafeInteger) || b <= a || y <= x)
      problem("RANGE", path, "Use increasing, safe microsecond intervals.");
    const curve = doc.metadata?.cutbridge?.shotExtras?.[s.id]?.speedPoints;
    if (curve?.length) review.add("curve");
    else if (s.media_kind !== "image" && Math.abs(y - x - (b - a) * s.speed) > 1000)
      problem("SPEED", path, "Align source duration to program duration times playback speed.");
    for (const side of ["in", "out"]) {
      const duration = s["transition_" + side + "_duration_s"];
      if (duration === undefined) continue;
      const other = doc.shots[i + (side === "in" ? -1 : 1)];
      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        us(duration) > b - a ||
        !other ||
        us(duration) > us(other.timeline_out_s - other.timeline_in_s)
      )
        problem("HANDLES", path, "Check the adjoining edit and its handles.");
    }
    if (observed !== undefined) {
      const expected = doc.metadata?.mediaSha256?.[s.source_uri];
      if (!Object.hasOwn(observed, s.source_uri)) review.add("offline");
      else if (!expected || expected !== observed[s.source_uri])
        problem("REPLACED_ASSET", path + "/source_uri", "Review the replaced asset.");
    }
    if (doc.dialogues && b > doc.dialogues.durationUs)
      problem("DIALOGUE_CLOCK", path, "Check the program length.");
    for (const sub of s.subtitles ?? []) {
      const start = us(sub.start_s),
        end = us(sub.end_s);
      if (start < a || end > b || start >= end)
        problem("OUTSIDE_SHOT", path + "/subtitles", "Clip display fragments at shot boundaries.");
      if (!sub.dialogue_id) review.add("unbound");
      else if (doc.dialogues) {
        const c = cues.get(sub.dialogue_id);
        if (!c || c.text !== sub.text || start !== Math.max(a, c.startUs) || end !== Math.min(b, c.endUs))
          problem(
            "STALE_PROJECTION",
            path + "/subtitles",
            "Rebuild the projection from the current revision.",
          );
        ids.add(sub.dialogue_id);
      }
    }
  }
  if (doc.dialogues) {
    const visible = doc.dialogues.cues.filter((c) => c.identity !== "local" && c.segments.length);
    if (visible.some((c) => !ids.has(c.dialogueId)))
      problem("STALE_PROJECTION", "/dialogues", "Restore missing display fragments.");
  }
  return [...review];
}
