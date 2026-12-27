import { computeTimelineDuration, type TimelineIR } from "./ir.js";
import { toSeconds } from "./rational.js";

export type ChapterFormat = "youtube" | "bilibili" | "json";

export function exportChapters(ir: TimelineIR, format: ChapterFormat = "youtube", fromClips = false) {
  if (!["youtube", "bilibili", "json"].includes(format)) throw new Error("Choose youtube, bilibili or json.");
  const durationSec = toSeconds(computeTimelineDuration(ir));
  const video = ir.tracks.filter((t) => t.kind === "video").sort((a, b) => a.index - b.index)[0];
  const entries = fromClips
    ? (video?.clips ?? []).filter((c) => c.enabled).map((c) => ({ time: c.timelineIn, name: c.name }))
    : ir.markers.filter((m) => m.origin !== "cutbridge-downgrade" && !m.name.startsWith("[CutBridge]"));
  const two = (n: number) => String(n).padStart(2, "0");
  const chapters = entries.map(({ time, name }, i) => {
    // Validate what will actually be pasted, including timestamps that floor to the same second.
    const seconds = Math.floor(toSeconds(time));
    const hours = Math.floor(seconds / 3600);
    const stamp = [two(Math.floor(seconds / 60) % 60), two(seconds % 60)];
    if (durationSec >= 3600 || hours || format === "bilibili") stamp.unshift(two(hours));
    return {
      seconds,
      timestamp: stamp.join(":"),
      title: name.replace(/\s+/g, " ").trim() || "Chapter " + (i + 1),
    };
  });
  const warnings: string[] = [];
  const youtube = format !== "bilibili";
  if (!chapters.length) warnings.push("No chapters. Add markers or use --from-clips.");
  if (youtube && chapters[0]?.seconds !== 0) warnings.push("Start the first chapter at 00:00.");
  if (youtube && chapters.length < 3) warnings.push("Add at least 3 chapters.");
  chapters.forEach((chapter, i) => {
    const next = chapters[i + 1]?.seconds ?? durationSec;
    if (chapter.seconds < 0 || chapter.seconds >= durationSec)
      warnings.push("Chapter " + (i + 1) + " is outside the timeline.");
    if (i && chapter.seconds <= chapters[i - 1]!.seconds)
      warnings.push("Timestamps must be strictly increasing at chapter " + (i + 1) + ".");
    if (youtube && next - chapter.seconds < 10)
      warnings.push("Chapter " + (i + 1) + " needs at least 10 seconds.");
  });
  const text = chapters.map(({ timestamp, title }) => timestamp + " " + title).join("\n");
  return { format, durationSec, chapters, valid: !warnings.length, warnings, text: text ? text + "\n" : "" };
}
