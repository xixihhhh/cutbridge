/**
 * DaVinci Resolve Marker CSV Export & Import (`cutbridge markers`).
 *
 * Implements RFC-4180 CSV serialization/parsing compatible with DaVinci Resolve's
 * Edit Index / Timeline Markers CSV (`#,Record In,Record Out,Color,Name,Notes`)
 * as well as simplified `Timecode,Duration,Color,Name,Notes` marker spreadsheets.
 */
import {
  type MarkerColor,
  type TimelineIR,
  type TimelineMarker,
  cloneTimelineIR,
} from "../core/ir.js";
import {
  type FrameRate,
  addRational,
  compareRational,
  formatTimecode,
  fromFrames,
  parseTimecode,
  subRational,
  toSeconds,
} from "../core/rational.js";

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** RFC-4180 compliant CSV parser handling quoted fields, escaped quotes, and multiline notes. */
function parseCsvRows(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim().length > 0)) {
    rows.push(row);
  }
  return rows;
}

function markerColorToResolveCsv(color: MarkerColor): string {
  switch (color) {
    case "yellow":
      return "Yellow";
    case "red":
      return "Red";
    case "green":
      return "Green";
    case "cyan":
      return "Cyan";
    case "orange":
      return "Sand";
    case "pink":
      return "Pink";
    case "purple":
      return "Purple";
    default:
      return "Blue";
  }
}

function resolveCsvColorToMarkerColor(raw: string): MarkerColor {
  const c = raw.trim().toLowerCase();
  if (c.includes("yellow") || c.includes("lemon") || c.includes("cream")) return "yellow";
  if (c.includes("red") || c.includes("rose")) return "red";
  if (c.includes("green") || c.includes("mint")) return "green";
  if (c.includes("cyan") || c.includes("sky")) return "cyan";
  if (c.includes("orange") || c.includes("sand") || c.includes("cocoa")) return "orange";
  if (c.includes("pink") || c.includes("fuchsia")) return "pink";
  if (c.includes("purple") || c.includes("lavender")) return "purple";
  return "blue";
}

/** Export timeline markers into DaVinci Resolve compatible Marker CSV. */
export function serializeMarkersCsv(ir: TimelineIR): string {
  const fps = ir.fps;
  const oneFrame = fromFrames(1, fps);
  const header = ["#", "Record In", "Record Out", "Color", "Name", "Notes"].join(",");
  const lines: string[] = [header];

  const sorted = [...ir.markers].sort((a, b) => compareRational(a.time, b.time));
  for (let i = 0; i < sorted.length; i++) {
    const m = sorted[i]!;
    const recIn = formatTimecode(m.time, fps);
    const dur = m.duration && compareRational(m.duration, oneFrame) > 0 ? m.duration : oneFrame;
    const recOut = formatTimecode(addRational(m.time, dur), fps);
    const cols = [
      String(i + 1),
      recIn,
      recOut,
      markerColorToResolveCsv(m.color),
      m.name,
      m.note || "",
    ].map(csvEscape);
    lines.push(cols.join(","));
  }

  return `${lines.join("\n")}\n`;
}

/** Parse DaVinci Resolve Marker CSV into `TimelineMarker[]`. */
export function parseMarkersCsv(csvContent: string, fps: FrameRate): TimelineMarker[] {
  const rows = parseCsvRows(csvContent);
  if (rows.length < 2) return [];

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const col = (...candidates: string[]): number => {
    for (const c of candidates) {
      const idx = header.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const inIdx = col("record in", "timecode", "timecode in", "start", "in");
  const outIdx = col("record out", "timecode out", "end", "out");
  const durIdx = col("duration");
  const colorIdx = col("color", "marker color");
  const nameIdx = col("name", "marker name", "title");
  const notesIdx = col("notes", "note", "comment", "comments");

  if (inIdx === -1) {
    throw new Error(
      `Invalid Resolve Marker CSV: expected a "Record In" or "Timecode" column header (found: ${rows[0]!.join(", ")}).`
    );
  }

  const markers: TimelineMarker[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const rawIn = (cells[inIdx] ?? "").trim();
    if (!rawIn) continue;

    let time;
    try {
      time = parseTimecode(rawIn, fps);
    } catch {
      continue;
    }

    let duration;
    const rawOut = outIdx >= 0 ? (cells[outIdx] ?? "").trim() : "";
    const rawDur = durIdx >= 0 ? (cells[durIdx] ?? "").trim() : "";
    if (rawOut) {
      try {
        const outTime = parseTimecode(rawOut, fps);
        if (compareRational(outTime, time) > 0) {
          duration = subRational(outTime, time);
        }
      } catch {
        // ignore invalid Record Out
      }
    } else if (rawDur) {
      try {
        const parsedDur = parseTimecode(rawDur, fps);
        if (toSeconds(parsedDur) > 0) duration = parsedDur;
      } catch {
        const frames = Number(rawDur);
        if (Number.isFinite(frames) && frames > 0) {
          duration = fromFrames(frames, fps);
        }
      }
    }

    const colorRaw = colorIdx >= 0 ? (cells[colorIdx] ?? "Blue") : "Blue";
    const name =
      (nameIdx >= 0 ? (cells[nameIdx] ?? "").trim() : "") || `Marker ${markers.length + 1}`;
    const note = notesIdx >= 0 ? (cells[notesIdx] ?? "").trim() : "";

    markers.push({
      id: `csv-m-${markers.length + 1}`,
      name,
      note,
      time,
      ...(duration ? { duration } : {}),
      color: resolveCsvColorToMarkerColor(colorRaw),
      origin: name.startsWith("[CutBridge]") ? "cutbridge-downgrade" : "user",
    });
  }

  return markers;
}

/** Import DaVinci Resolve Marker CSV into a cloned `TimelineIR`. */
export function importMarkersCsv(
  ir: TimelineIR,
  csvContent: string,
  mode: "merge" | "replace" = "merge"
): TimelineIR {
  const out = cloneTimelineIR(ir);
  const imported = parseMarkersCsv(csvContent, out.fps);

  if (mode === "replace") {
    out.markers = imported;
    return out;
  }

  const existingKeys = new Set(
    out.markers.map((m) => `${m.name}@${Math.round(toSeconds(m.time) * 100)}`)
  );
  for (const m of imported) {
    const key = `${m.name}@${Math.round(toSeconds(m.time) * 100)}`;
    if (!existingKeys.has(key)) {
      out.markers.push(m);
      existingKeys.add(key);
    }
  }
  out.markers.sort((a, b) => compareRational(a.time, b.time));
  return out;
}
