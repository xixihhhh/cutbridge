import { createHash } from "node:crypto";
import { computeTimelineDuration, getSubtitleClips, type TimelineClip, type TimelineIR } from "../core/ir.js";
import { fromMicroseconds, toMicroseconds, toSeconds } from "../core/rational.js";
import type { ShotManifestSubtitle } from "./manifest.js";

export interface DialogueSegment {
  clipId: string;
  assetId: string;
  timelineUs: [number, number];
  sourceUs: [number, number];
  timeMapRef?: string;
}
export interface DialogueCue {
  dialogueId: string;
  /** Local IDs only join display fragments. They never authorize cross-revision reuse. */
  identity?: "local";
  text: string;
  speaker: string;
  semanticRevision: number;
  startUs: number;
  endUs: number;
  segments: DialogueSegment[];
  parents?: string[];
}
export interface Dialogues {
  schema: "cutbridge.dialogues.v1";
  projectId: string;
  revision: string;
  fps: TimelineIR["fps"];
  durationUs: number;
  cues: DialogueCue[];
}

type Row = Record<string, unknown>;
const row = (v: unknown): Row => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Row) : {});
const localId = (value: unknown) =>
  "local-" + createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);
const interval = (c: TimelineClip) => [toMicroseconds(c.timelineIn), toMicroseconds(c.timelineOut)] as const;

/** Only carry an editor/producer identity through another interchange format.
 * A generated local fragment key must never become a cross-version approval. */
export function dialogueIdentity(clip: TimelineClip) {
  const saved = row(clip.metadata?.dialogue);
  const raw = row(clip.metadata?.manifestSubtitle);
  const id = raw.dialogue_id ?? saved.dialogueId ?? clip.metadata?.dialogueId;
  if (typeof id !== "string" || !id.trim() || saved.identity === "local" || id.startsWith("local-"))
    return undefined;
  return {
    dialogueId: id,
    speaker: clip.textStyle?.speaker || String(saved.speaker ?? "narrator"),
    semanticRevision: Number(saved.semanticRevision ?? raw.semantic_revision ?? 1),
  };
}

/** Build once from unsplit subtitle clips, before producing the per-shot compatibility view. */
export function projectDialogues(ir: TimelineIR, clips: TimelineClip[]) {
  const original = row(row(ir.metadata?.manifest).dialogues);
  const subtitles = new Map<TimelineClip, ShotManifestSubtitle[]>();
  const seen = new Set<string>();
  const cues: DialogueCue[] = [];
  const shots = clips.map((clip) => ({ clip, range: interval(clip) }));
  for (const sub of getSubtitleClips(ir)) {
    const [startUs, endUs] = interval(sub);
    const text = sub.text!.trim();
    const raw = row(sub.metadata?.manifestSubtitle);
    const saved = row(sub.metadata?.dialogue);
    const supplied = raw.dialogue_id ?? saved.dialogueId ?? sub.metadata?.dialogueId;
    const stable = typeof supplied === "string" && supplied.trim() && saved.identity !== "local";
    const dialogueId =
      typeof supplied === "string" && supplied.trim() ? supplied : localId([sub.id, text, startUs, endUs]);
    if (seen.has(dialogueId)) throw new Error("Duplicate dialogue ID: " + dialogueId);
    seen.add(dialogueId);
    const speaker = sub.textStyle?.speaker || String(saved.speaker ?? "narrator");
    const cue: DialogueCue = {
      dialogueId,
      text,
      speaker,
      startUs,
      endUs,
      segments: [],
      semanticRevision: Number(saved.semanticRevision ?? raw.semantic_revision ?? 1),
      ...(!stable ? { identity: "local" as const } : {}),
      ...(Array.isArray(saved.parents) ? { parents: saved.parents as string[] } : {}),
    };
    cues.push(cue);
    const overlaps = shots.filter(({ range: [a, b] }) => a < endUs && b > startUs);
    for (const [
      index,
      {
        clip,
        range: [a, b],
      },
    ] of overlaps.entries()) {
      const start = Math.max(startUs, a),
        end = Math.min(endUs, b);
      const fragments = row(sub.metadata?.fragments);
      const previous = row(fragments[clip.id]);
      const split = overlaps.length > 1 || start !== startUs || end !== endUs;
      const display: ShotManifestSubtitle = {
        ...raw,
        ...previous,
        start_s: Math.max(toSeconds(clip.timelineIn), start / 1e6),
        end_s: Math.min(toSeconds(clip.timelineOut), end / 1e6),
        text,
        ...(split || stable || raw.dialogue_id ? { dialogue_id: dialogueId } : {}),
        ...(split || raw.fragment_index !== undefined ? { fragment_index: index } : {}),
        ...(sub.textStyle?.speaker ? { speaker: sub.textStyle.speaker } : {}),
        ...(sub.textStyle?.language ? { language: sub.textStyle.language } : {}),
      };
      const list = subtitles.get(clip) ?? [];
      list.push(display);
      subtitles.set(clip, list);
      // Do not invent a linear source interval for an unknown speed curve, still or absent source.
      if (!clip.assetId || clip.speedPoints?.length || clip.speed <= 0) continue;
      const srcIn = toMicroseconds(clip.sourceIn),
        srcOut = toMicroseconds(clip.sourceOut);
      const source = (us: number) => Math.min(srcOut, srcIn + Math.round((us - a) * clip.speed));
      if (source(end) <= source(start)) continue;
      const oldSegment = Array.isArray(saved.segments)
        ? saved.segments.find((s) => row(s).clipId === clip.id)
        : undefined;
      cue.segments.push({
        clipId: clip.id,
        assetId: String(row(oldSegment).assetId ?? clip.assetId),
        timelineUs: [start, end],
        sourceUs: [source(start), source(end)],
      });
    }
  }
  const dialogues: Dialogues = {
    schema: "cutbridge.dialogues.v1",
    projectId: String(original.projectId ?? ir.metadata?.project_id ?? ir.id),
    revision: String(original.revision ?? "1"),
    fps: ir.fps,
    durationUs: toMicroseconds(computeTimelineDuration(ir)),
    cues,
  };
  return { dialogues, subtitles };
}

/** Restore by ID, never by adjacent words. Refuse a stale companion instead of replacing edited captions. */
export function restoreDialogues(raw: unknown, fragments: TimelineClip[]): TimelineClip[] {
  const groups = new Map<string, TimelineClip[]>();
  const unbound: TimelineClip[] = [];
  for (const fragment of fragments) {
    const id = row(fragment.metadata?.manifestSubtitle).dialogue_id;
    if (typeof id !== "string" || !id.trim()) {
      unbound.push(fragment);
      continue;
    }
    const list = groups.get(id) ?? [];
    list.push(fragment);
    groups.set(id, list);
  }
  const logical: TimelineClip[] = [];
  function append(id: string, parts: TimelineClip[], start: number, end: number, text: string, cue?: Row) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end <= start ||
      !text.trim()
    )
      throw new Error("Invalid dialogue interval: " + id);
    const byClip: Row = Object.create(null);
    for (const part of parts) {
      const [a, b] = interval(part);
      if (
        a < start ||
        b > end ||
        text !== part.text ||
        (part.textStyle?.speaker && cue?.speaker && part.textStyle.speaker !== cue.speaker)
      )
        throw new Error("Dialogue differs from its displayed fragments: " + id);
      byClip[String(part.metadata?.shotId)] = part.metadata?.manifestSubtitle;
    }
    const first = parts[0];
    logical.push({
      id,
      name: text.slice(0, 40),
      text,
      timelineIn: fromMicroseconds(start),
      timelineOut: fromMicroseconds(end),
      sourceIn: fromMicroseconds(0),
      sourceOut: fromMicroseconds(end - start),
      speed: 1,
      volumeDb: 0,
      opacity: 1,
      enabled: true,
      textStyle: first?.textStyle,
      metadata: {
        manifestSubtitle: first?.metadata?.manifestSubtitle,
        fragments: byClip,
        dialogue: cue ?? { dialogueId: id },
      },
    });
  }
  if (raw !== undefined) {
    const table = row(raw);
    if (table.schema !== "cutbridge.dialogues.v1" || !Array.isArray(table.cues))
      throw new Error("Expected cutbridge.dialogues.v1");
    const seen = new Set<string>();
    for (const item of table.cues) {
      const cue = row(item);
      const id = cue.dialogueId;
      if (typeof id !== "string" || !id.trim() || seen.has(id) || typeof cue.text !== "string")
        throw new Error("Invalid or duplicate dialogue ID.");
      seen.add(id);
      const parts = groups.get(id) ?? [];
      if (!parts.length) {
        const i = unbound.findIndex(
          (f) => interval(f)[0] === cue.startUs && interval(f)[1] === cue.endUs && f.text === cue.text,
        );
        if (i >= 0) parts.push(...unbound.splice(i, 1));
      }
      append(id, parts, Number(cue.startUs), Number(cue.endUs), cue.text, cue);
      groups.delete(id);
    }
    if (groups.size || unbound.length) throw new Error("Display subtitles are missing from dialogues.v1.");
  }
  for (const [id, parts] of groups) {
    const ranges = parts.map(interval).sort((a, b) => a[0] - b[0]);
    let end = ranges[0]![1];
    for (const range of ranges) {
      if (range[0] > end) throw new Error("Discontinuous dialogue needs a complete dialogues.v1 cue: " + id);
      end = Math.max(end, range[1]);
    }
    append(id, parts, ranges[0]![0], end, parts[0]!.text!);
  }
  return [...logical, ...unbound].sort((a, b) => toSeconds(a.timelineIn) - toSeconds(b.timelineIn));
}
