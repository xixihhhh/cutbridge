/**
 * Zero-dependency Local Visual Timeline Inspector, Fidelity Doctor & Converter Web Studio (`cutbridge ui`).
 *
 * Serves an interactive NLE-grade web application on `http://127.0.0.1:7878` with:
 * - Drag-and-drop (or file picker / sample loader) for CapCut, FCPXML, Premiere xmeml, OTIO, EDL, shot-manifest, SRT/VTT
 * - Interactive multi-track timeline canvas with proportional clips, speed badges, marker pins & clip inspector
 * - Live Conversion Fidelity Doctor (Green / Yellow / Red score + auto-downgrade marker preview)
 * - 1-click download/export to all 8 NLE formats
 * - Built-in Cross-Format Visual Diff tab
 */
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { diffTimelines } from "../core/diff.js";
import { auditConversionFidelity } from "../core/fidelity.js";
import {
  type FormatAlias,
  convertTimeline,
  normalizeFormat,
  parseTimelineString,
  readTimelineFile,
} from "../core/formats.js";
import { type TimelineIR, computeTimelineDuration, getSubtitleClips } from "../core/ir.js";
import { formatTimecode, frameRateToNumber, toSeconds } from "../core/rational.js";

export interface UiServerOptions {
  port?: number;
  host?: string;
  preloadPath?: string;
}

export interface RunningUiServer {
  url: string;
  port: number;
  close: () => Promise<void>;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const MAX_BYTES = 25 * 1024 * 1024;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BYTES) {
        reject(new Error("Request payload exceeds 25 MB limit"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolvePromise(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function serializeIrForUi(ir: TimelineIR, targetFormat: FormatAlias = "fcpxml") {
  const fmt = normalizeFormat(targetFormat);
  const report = auditConversionFidelity(ir, fmt);
  const dur = computeTimelineDuration(ir);
  const fpsDec = Math.round(frameRateToNumber(ir.fps) * 1000) / 1000;

  return {
    summary: {
      name: ir.name,
      sourceFormat: ir.sourceFormat,
      fps: fpsDec,
      fpsRational: `${ir.fps.num}/${ir.fps.den}`,
      dropFrame: Boolean(ir.fps.dropFrame),
      width: ir.width,
      height: ir.height,
      durationSec: Math.round(toSeconds(dur) * 1000) / 1000,
      durationTimecode: formatTimecode(dur, ir.fps),
      assetCount: ir.assets.length,
      subtitleCount: getSubtitleClips(ir).length,
      markerCount: ir.markers.length,
    },
    tracks: ir.tracks.map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      index: t.index,
      clips: t.clips.map((c) => ({
        id: c.id,
        name: c.name,
        sourcePath: c.sourcePath ?? "",
        startSec: Math.round(toSeconds(c.timelineIn) * 1000) / 1000,
        endSec: Math.round(toSeconds(c.timelineOut) * 1000) / 1000,
        sourceInSec: Math.round(toSeconds(c.sourceIn) * 1000) / 1000,
        sourceOutSec: Math.round(toSeconds(c.sourceOut) * 1000) / 1000,
        timecodeIn: formatTimecode(c.timelineIn, ir.fps),
        timecodeOut: formatTimecode(c.timelineOut, ir.fps),
        speed: c.speed,
        volumeDb: c.volumeDb,
        opacity: c.opacity,
        enabled: c.enabled,
        transform: c.transform,
        text: c.text,
        effects: c.effects ?? [],
      })),
    })),
    markers: [
      ...ir.markers.map((m) => ({
        id: m.id,
        name: m.name,
        note: m.note,
        timeSec: Math.round(toSeconds(m.time) * 1000) / 1000,
        timecode: formatTimecode(m.time, ir.fps),
        color: m.color,
        origin: m.origin ?? "user",
      })),
      ...report.generatedMarkers.map((m) => ({
        id: m.id,
        name: m.name,
        note: m.note,
        timeSec: Math.round(toSeconds(m.time) * 1000) / 1000,
        timecode: formatTimecode(m.time, ir.fps),
        color: m.color,
        origin: "cutbridge-downgrade" as const,
      })),
    ],
    report,
  };
}

function findBundledExamplesDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), "examples"),
    resolve(here, "..", "..", "examples"),
    resolve(here, "..", "examples"),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, "sample-capcut-draft", "draft_content.json"))) {
      return dir;
    }
  }
  return null;
}

function buildUiHtml(initialPayload: unknown): string {
  const safeInit = JSON.stringify(initialPayload ?? null).replace(/<\//g, "<\\/");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>CutBridge — Local Visual Timeline Inspector & NLE Converter</title>
<style>
  :root {
    --bg: #080b11;
    --panel: #0f1420;
    --panel-2: #151c2c;
    --panel-3: #1b2438;
    --border: #232e45;
    --text: #ebf1fa;
    --muted: #8b9cb6;
    --accent: #38bdf8;
    --indigo: #6366f1;
    --violet: #a855f7;
    --green: #10b981;
    --amber: #f59e0b;
    --red: #f43f5e;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: var(--sans);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 13px 22px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
    gap: 16px;
    flex-wrap: wrap;
  }
  .brand { display: flex; align-items: center; gap: 11px; }
  .logo {
    width: 34px; height: 34px; border-radius: 9px;
    background: linear-gradient(135deg, #38bdf8 0%, #6366f1 55%, #ec4899 100%);
    display: grid; place-items: center; font-weight: 800; font-size: 15px; color: #fff;
    box-shadow: 0 4px 18px rgba(99, 102, 241, 0.35);
  }
  .brand h1 { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: -0.02em; }
  .brand .tag { font-size: 11px; color: var(--muted); font-family: var(--mono); }
  .tabs { display: flex; gap: 6px; background: var(--bg); padding: 4px; border-radius: 10px; border: 1px solid var(--border); }
  .tab {
    background: transparent; color: var(--muted); border: none; border-radius: 7px;
    padding: 6px 14px; font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .tab.active { background: var(--panel-3); color: #fff; }
  .actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .btn {
    background: var(--panel-2); color: var(--text); border: 1px solid var(--border);
    border-radius: 8px; padding: 7px 12px; font-size: 12.5px; font-weight: 600;
    cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
  }
  .btn:hover { background: var(--panel-3); border-color: #354769; }
  .btn.primary {
    background: linear-gradient(135deg, #2563eb, #6366f1);
    border-color: rgba(99, 102, 241, 0.7); color: #fff;
  }
  .btn.primary:hover { filter: brightness(1.08); }
  main { flex: 1; padding: 18px 22px 28px; max-width: 1460px; width: 100%; margin: 0 auto; }
  .metrics-bar {
    display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; margin-bottom: 16px;
  }
  .metric {
    background: var(--panel); border: 1px solid var(--border); border-radius: 11px; padding: 11px 13px;
  }
  .metric .k { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-family: var(--mono); }
  .metric .v { font-size: 16px; font-weight: 700; margin-top: 3px; font-family: var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .workspace-grid {
    display: grid; grid-template-columns: 1fr 370px; gap: 16px; align-items: start;
  }
  .card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 13px; overflow: hidden;
  }
  .card-head {
    display: flex; justify-content: space-between; align-items: center;
    padding: 11px 15px; background: var(--panel-2); border-bottom: 1px solid var(--border); gap: 10px; flex-wrap: wrap;
  }
  .card-head h2 { margin: 0; font-size: 12.5px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #cbd8ec; }
  .drop-strip {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 10px 15px; background: #0c111b; border-bottom: 1px solid var(--border);
    font-size: 12px; color: var(--muted); flex-wrap: wrap;
  }
  .drop-strip.dragover { background: rgba(56, 189, 248, 0.12); color: #fff; }
  .timeline-canvas { padding: 14px 16px 18px; position: relative; }
  .ruler-wrap { display: flex; margin-left: 144px; position: relative; height: 26px; border-bottom: 1px solid var(--border); margin-bottom: 8px; }
  .tick { position: absolute; bottom: 4px; transform: translateX(-50%); font-family: var(--mono); font-size: 10px; color: var(--muted); }
  .marker-pin {
    position: absolute; top: 0; width: 10px; height: 10px; transform: translateX(-50%) rotate(45deg);
    border-radius: 2px; cursor: pointer; z-index: 4;
  }
  .marker-pin.yellow { background: #f59e0b; box-shadow: 0 0 8px rgba(245,158,11,0.7); }
  .marker-pin.green { background: #10b981; }
  .marker-pin.blue { background: #38bdf8; }
  .marker-pin.red { background: #f43f5e; }
  .track-row { display: flex; align-items: center; margin-bottom: 8px; }
  .track-meta {
    width: 144px; flex-shrink: 0; padding-right: 10px;
    display: flex; align-items: center; gap: 7px; font-size: 11.5px; font-family: var(--mono); color: #b7c6de;
  }
  .track-pill {
    font-size: 9.5px; padding: 2px 5px; border-radius: 4px; font-weight: 700; text-transform: uppercase;
  }
  .track-pill.video { background: rgba(59,130,246,0.22); color: #93c5fd; }
  .track-pill.overlay { background: rgba(168,85,247,0.22); color: #d8b4fe; }
  .track-pill.voiceover, .track-pill.audio { background: rgba(16,185,129,0.22); color: #6ee7b7; }
  .track-pill.bgm { background: rgba(20,184,166,0.22); color: #5eead4; }
  .track-pill.subtitle { background: rgba(245,158,11,0.22); color: #fcd34d; }
  .lane {
    flex: 1; height: 38px; background: #0a0e17; border: 1px solid #1b2436; border-radius: 8px; position: relative; overflow: hidden;
  }
  .clip {
    position: absolute; top: 3px; bottom: 3px; border-radius: 6px; padding: 0 8px;
    display: flex; align-items: center; justify-content: space-between; gap: 5px;
    font-size: 11.5px; font-weight: 600; cursor: pointer; overflow: hidden; white-space: nowrap;
    border: 1px solid transparent; transition: transform 0.1s ease, filter 0.1s ease;
  }
  .clip:hover { filter: brightness(1.16); }
  .clip.selected { outline: 2px solid #fff; outline-offset: -1px; z-index: 3; }
  .clip.video { background: linear-gradient(180deg, #1d4ed8, #1e3a8a); border-color: #3b82f6; color: #eff6ff; }
  .clip.overlay { background: linear-gradient(180deg, #7e22ce, #581c87); border-color: #a855f7; color: #faf5ff; }
  .clip.voiceover, .clip.audio { background: linear-gradient(180deg, #047857, #064e3b); border-color: #10b981; color: #ecfdf5; }
  .clip.bgm { background: linear-gradient(180deg, #0f766e, #134e4a); border-color: #14b8a6; color: #f0fdfa; }
  .clip.subtitle { background: linear-gradient(180deg, #b45309, #78350f); border-color: #f59e0b; color: #fffbeb; }
  .chip {
    font-family: var(--mono); font-size: 9.5px; padding: 1px 5px; border-radius: 4px;
    background: rgba(0,0,0,0.38); flex-shrink: 0;
  }
  .chip.fx { background: rgba(245,158,11,0.92); color: #111; font-weight: 800; }
  .inspector-body { padding: 14px 16px; font-size: 12.5px; }
  .score-box {
    display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 11px;
    background: var(--panel-2); border: 1px solid var(--border); margin-bottom: 12px;
  }
  .score-ring {
    width: 54px; height: 54px; border-radius: 50%; display: grid; place-items: center;
    font-family: var(--mono); font-weight: 800; font-size: 17px; flex-shrink: 0;
    border: 3px solid var(--green); color: var(--green);
  }
  .score-ring.yellow { border-color: var(--amber); color: var(--amber); }
  .score-ring.red { border-color: var(--red); color: var(--red); }
  .audit-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
  .audit-item {
    padding: 9px 11px; border-radius: 9px; border: 1px solid var(--border); background: #0c111b;
    font-size: 12px;
  }
  .audit-item.green { border-left: 3px solid var(--green); }
  .audit-item.yellow { border-left: 3px solid var(--amber); }
  .audit-item.red { border-left: 3px solid var(--red); }
  .audit-item .ft { font-weight: 700; margin-bottom: 2px; }
  .audit-item .msg { color: var(--muted); font-size: 11.5px; }
  .export-grid {
    display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; margin-top: 10px;
  }
  .export-btn {
    background: var(--panel-2); border: 1px solid var(--border); color: var(--text);
    border-radius: 8px; padding: 8px 10px; font-size: 11.5px; font-weight: 650; cursor: pointer;
    text-align: left; display: flex; justify-content: space-between; align-items: center;
  }
  .export-btn:hover { background: #1e2a42; border-color: #3b82f6; }
  .export-btn span { font-family: var(--mono); font-size: 10px; color: var(--accent); }
  .detail-kv { display: grid; grid-template-columns: 95px 1fr; gap: 6px 10px; font-family: var(--mono); font-size: 11.5px; }
  .detail-kv .k { color: var(--muted); }
  .hidden { display: none !important; }
  select {
    background: var(--bg); color: var(--text); border: 1px solid var(--border);
    border-radius: 7px; padding: 5px 9px; font-family: var(--mono); font-size: 12px;
  }
  .marker-strip {
    margin-top: 14px; border-top: 1px solid var(--border); padding-top: 12px;
  }
  .marker-row {
    display: grid; grid-template-columns: 92px minmax(220px, max-content) 1fr; gap: 10px; align-items: baseline; padding: 5px 0; font-size: 12px;
  }
  .marker-badge {
    font-family: var(--mono); font-size: 10.5px; padding: 1px 6px; border-radius: 5px;
    background: rgba(245,158,11,0.18); color: #fcd34d; border: 1px solid rgba(245,158,11,0.38);
  }
  .diff-drop-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
  .diff-slot {
    background: var(--panel); border: 1px dashed #334155; border-radius: 12px; padding: 14px 16px;
    display: flex; justify-content: space-between; align-items: center; gap: 10px;
  }
  @media (max-width: 1020px) {
    .metrics-bar { grid-template-columns: repeat(3, 1fr); }
    .workspace-grid { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="logo">CB</div>
    <div>
      <h1>CutBridge Studio</h1>
      <div class="tag">Pandoc + git diff for Video Timelines · 100% Local</div>
    </div>
  </div>
  <div class="tabs">
    <button class="tab active" data-tab="inspector">Timeline Inspector & Converter</button>
    <button class="tab" data-tab="diff">Cross-Format Visual Diff</button>
  </div>
  <div class="actions">
    <input type="file" id="file-input" class="hidden" accept=".json,.fcpxml,.xml,.otio,.edl,.srt,.vtt" />
    <button class="btn" id="btn-open">Open Timeline File</button>
    <button class="btn primary" id="btn-sample">Load Sample CapCut Draft</button>
  </div>
</header>

<main>
  <section id="view-inspector">
    <div class="metrics-bar" id="metrics-bar"></div>
    <div class="workspace-grid">
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="card">
          <div class="card-head">
            <h2>Multi-Track Timeline Canvas</h2>
            <div style="display:flex;gap:10px;align-items:center;">
              <span style="font-size:11.5px;color:var(--muted);font-family:var(--mono);">Audit target:</span>
              <select id="target-select">
                <option value="fcpxml">DaVinci Resolve / FCP (FCPXML v1.10)</option>
                <option value="xmeml">Adobe Premiere Pro (xmeml v4)</option>
                <option value="otio">OpenTimelineIO (.otio)</option>
                <option value="manifest">shot-manifest.json v1.0</option>
                <option value="edl">CMX 3600 EDL (.edl)</option>
                <option value="capcut">CapCut / Jianying Draft</option>
                <option value="srt">SubRip Subtitles (.srt)</option>
              </select>
            </div>
          </div>
          <div class="drop-strip" id="drop-zone">
            <span>Drop any <strong>draft_content.json</strong>, <strong>.fcpxml</strong>, <strong>.xml</strong>, <strong>.otio</strong>, <strong>.edl</strong>, <strong>shot-manifest.json</strong>, or <strong>.srt</strong> here</span>
            <span id="source-badge" style="font-family:var(--mono);color:var(--accent);"></span>
          </div>
          <div class="timeline-canvas" id="timeline-canvas"></div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <div class="card">
            <div class="card-head">
              <h2>Selected Clip & Marker Inspector</h2>
              <span id="clip-id-tag" style="font-family:var(--mono);font-size:11px;color:var(--muted);">Click any clip block above</span>
            </div>
            <div class="inspector-body" id="clip-inspector"></div>
          </div>

          <div class="card">
            <div class="card-head">
              <h2>1-Click NLE Export</h2>
              <span style="font-family:var(--mono);font-size:11px;color:var(--muted);">Lossless Rational Math</span>
            </div>
            <div class="inspector-body">
              <div style="color:var(--muted);font-size:12px;margin-bottom:8px;">
                Downgraded proprietary effects are automatically embedded as named timecoded NLE markers.
              </div>
              <div class="export-grid" id="export-grid">
                <button class="export-btn" data-fmt="fcpxml">DaVinci / FCP<span>.fcpxml</span></button>
                <button class="export-btn" data-fmt="xmeml">Premiere Pro<span>.xml</span></button>
                <button class="export-btn" data-fmt="otio">OpenTimelineIO<span>.otio</span></button>
                <button class="export-btn" data-fmt="manifest">shot-manifest v1.0<span>.json</span></button>
                <button class="export-btn" data-fmt="capcut">CapCut / Jianying<span>draft.json</span></button>
                <button class="export-btn" data-fmt="edl">CMX 3600 EDL<span>.edl</span></button>
                <button class="export-btn" data-fmt="srt">SubRip Captions<span>.srt</span></button>
                <button class="export-btn" data-fmt="vtt">WebVTT Captions<span>.vtt</span></button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="card">
          <div class="card-head">
            <h2>Conversion Fidelity Doctor</h2>
            <span id="grade-pill" style="font-family:var(--mono);font-size:11px;"></span>
          </div>
          <div class="inspector-body">
            <div class="score-box" id="score-box"></div>
            <div class="audit-list" id="audit-list"></div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section id="view-diff" class="hidden">
    <div class="diff-drop-grid">
      <div class="diff-slot">
        <div>
          <div style="font-size:11px;color:var(--muted);font-family:var(--mono);">BASE TIMELINE (---)</div>
          <div id="diff-old-name" style="font-weight:700;margin-top:2px;">Not loaded</div>
        </div>
        <input type="file" id="diff-old-input" class="hidden" />
        <button class="btn" id="btn-diff-old">Choose Base</button>
      </div>
      <div class="diff-slot">
        <div>
          <div style="font-size:11px;color:var(--muted);font-family:var(--mono);">REVISED TIMELINE (+++)</div>
          <div id="diff-new-name" style="font-weight:700;margin-top:2px;">Not loaded</div>
        </div>
        <input type="file" id="diff-new-input" class="hidden" />
        <div style="display:flex;gap:8px;">
          <button class="btn" id="btn-diff-new">Choose Revised</button>
          <button class="btn primary" id="btn-diff-sample">Load CapCut vs Resolve Demo</button>
        </div>
      </div>
    </div>
    <div id="diff-output-frame"></div>
  </section>
</main>

<script>
let STATE = {
  rawContent: null,
  fileName: "",
  data: ${safeInit},
  selectedClip: null,
  diffOldText: null,
  diffOldName: "",
  diffNewText: null,
  diffNewName: ""
};

function esc(s) {
  return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function renderInspector() {
  const d = STATE.data;
  if (!d) {
    document.getElementById("metrics-bar").innerHTML = "";
    document.getElementById("timeline-canvas").innerHTML = '<div style="padding:36px;text-align:center;color:var(--muted);">Click <strong>Load Sample CapCut Draft</strong> or drop any timeline file to begin.</div>';
    return;
  }
  const s = d.summary;
  document.getElementById("source-badge").textContent = s.sourceFormat.toUpperCase() + " · " + s.name;
  document.getElementById("metrics-bar").innerHTML = [
    ["Source Format", s.sourceFormat.toUpperCase()],
    ["Duration", s.durationTimecode + " (" + s.durationSec.toFixed(2) + "s)"],
    ["Exact Frame Rate", s.fps + " fps (" + s.fpsRational + ")"],
    ["Resolution", s.width + "×" + s.height],
    ["Tracks / Assets", d.tracks.length + " tracks · " + s.assetCount + " assets"],
    ["Captions / Markers", s.subtitleCount + " subs · " + d.markers.length + " markers"]
  ].map(([k,v]) => '<div class="metric"><div class="k">'+esc(k)+'</div><div class="v">'+esc(v)+'</div></div>').join("");

  const maxDur = Math.max(s.durationSec, 1);
  let ruler = '<div class="ruler-wrap">';
  for (let i = 0; i <= 6; i++) {
    const pct = (i / 6) * 100;
    ruler += '<span class="tick" style="left:'+pct.toFixed(2)+'%">'+((maxDur*i)/6).toFixed(1)+'s</span>';
  }
  for (const m of d.markers) {
    const left = Math.min(99.2, Math.max(0.5, (m.timeSec / maxDur) * 100));
    ruler += '<span class="marker-pin '+esc(m.color)+'" style="left:'+left.toFixed(2)+'%" title="'+esc(m.name + ' @ ' + m.timecode + ' — ' + m.note)+'"></span>';
  }
  ruler += '</div>';

  let tracksHtml = "";
  for (const t of d.tracks) {
    tracksHtml += '<div class="track-row"><div class="track-meta"><span class="track-pill '+esc(t.kind)+'">'+esc(t.kind)+'</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(t.name)+'</span></div><div class="lane">';
    for (const c of t.clips) {
      const left = (c.startSec / maxDur) * 100;
      const width = Math.max(1.8, ((c.endSec - c.startSec) / maxDur) * 100);
      const label = c.text ? c.text : c.name;
      const sel = STATE.selectedClip && STATE.selectedClip.id === c.id ? " selected" : "";
      const badges = [];
      if (Math.abs(c.speed - 1) > 0.01) badges.push('<span class="chip">'+c.speed+'x</span>');
      if (Math.abs(c.volumeDb) > 0.5) badges.push('<span class="chip">'+c.volumeDb+'dB</span>');
      if (c.effects && c.effects.length > 0) badges.push('<span class="chip fx">FX×'+c.effects.length+'</span>');
      tracksHtml += '<div class="clip '+esc(t.kind)+sel+'" data-clip-id="'+esc(c.id)+'" style="left:'+left.toFixed(2)+'%;width:'+width.toFixed(2)+'%">'
        + '<span style="overflow:hidden;text-overflow:ellipsis;">'+esc(label)+'</span>'
        + '<span style="display:flex;gap:3px;">'+badges.join("")+'</span></div>';
    }
    tracksHtml += '</div></div>';
  }

  let markersHtml = "";
  if (d.markers.length > 0) {
    markersHtml = '<div class="marker-strip"><div style="font-size:11px;font-family:var(--mono);color:var(--muted);margin-bottom:6px;">TIMELINE & AUTO-DOWNGRADE MARKERS ('+d.markers.length+')</div>'
      + d.markers.map((m) => '<div class="marker-row"><span class="marker-badge">'+esc(m.timecode)+'</span><strong>'+esc(m.name)+'</strong><span style="color:var(--muted);font-size:11.5px;">'+esc(m.note)+'</span></div>').join("")
      + '</div>';
  }

  document.getElementById("timeline-canvas").innerHTML = ruler + tracksHtml + markersHtml;

  // Bind clip selection
  document.querySelectorAll(".clip[data-clip-id]").forEach((node) => {
    node.addEventListener("click", () => {
      const cid = node.dataset.clipId;
      for (const t of d.tracks) {
        const found = t.clips.find((c) => c.id === cid);
        if (found) { STATE.selectedClip = { ...found, trackName: t.name, trackKind: t.kind }; break; }
      }
      renderInspector();
    });
  });

  // Render clip detail drawer
  const activeClip = STATE.selectedClip || (d.tracks[0] && d.tracks[0].clips[0] ? { ...d.tracks[0].clips[0], trackName: d.tracks[0].name, trackKind: d.tracks[0].kind } : null);
  if (activeClip) {
    document.getElementById("clip-id-tag").textContent = activeClip.trackName + " · " + activeClip.id;
    const fxStr = (activeClip.effects && activeClip.effects.length > 0)
      ? activeClip.effects.map((e) => e.category + ": " + e.name).join(", ")
      : "None";
    document.getElementById("clip-inspector").innerHTML = '<div class="detail-kv">'
      + '<div class="k">Name</div><div>'+esc(activeClip.name)+'</div>'
      + '<div class="k">Timeline</div><div>'+esc(activeClip.timecodeIn)+' → '+esc(activeClip.timecodeOut)+' ('+activeClip.startSec+'s – '+activeClip.endSec+'s)</div>'
      + '<div class="k">Source</div><div>'+activeClip.sourceInSec+'s → '+activeClip.sourceOutSec+'s · '+esc(activeClip.sourcePath || "(text/generated)")+'</div>'
      + '<div class="k">Speed / Gain</div><div>'+activeClip.speed+'x · '+activeClip.volumeDb+' dB · Opacity '+Math.round(activeClip.opacity*100)+'%</div>'
      + '<div class="k">Proprietary FX</div><div style="color:'+(activeClip.effects?.length ? '#fcd34d' : 'var(--muted)')+'">'+esc(fxStr)+'</div>'
      + (activeClip.text ? '<div class="k">Caption</div><div>'+esc(activeClip.text)+'</div>' : '')
      + '</div>';
  }

  // Render Fidelity Doctor
  const rep = d.report;
  document.getElementById("grade-pill").textContent = rep.sourceFormat.toUpperCase() + " → " + rep.targetFormat.toUpperCase();
  document.getElementById("score-box").innerHTML =
    '<div class="score-ring '+esc(rep.grade)+'">'+rep.score+'</div>'
    + '<div><div style="font-weight:700;font-size:13.5px;">Fidelity Score: '+rep.score+'/100 ('+rep.grade.toUpperCase()+')</div>'
    + '<div style="font-size:11.5px;color:var(--muted);margin-top:2px;">'
    + rep.summary.green + ' preserved · ' + rep.summary.yellow + ' downgraded to markers · ' + rep.summary.red + ' critical</div></div>';

  document.getElementById("audit-list").innerHTML = rep.items.map((it) =>
    '<div class="audit-item '+esc(it.level)+'"><div class="ft">'+esc(it.feature)+'</div><div class="msg">'+esc(it.message)+'</div></div>'
  ).join("");
}

async function inspectText(content, fileName) {
  STATE.rawContent = content;
  STATE.fileName = fileName || "timeline";
  const targetFormat = document.getElementById("target-select").value;
  const res = await fetch("/api/inspect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, fileName, targetFormat })
  });
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Failed to inspect timeline"); return; }
  STATE.data = json;
  STATE.selectedClip = null;
  renderInspector();
}

async function loadSample() {
  const targetFormat = document.getElementById("target-select").value;
  const res = await fetch("/api/sample?targetFormat=" + encodeURIComponent(targetFormat));
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Sample unavailable"); return; }
  STATE.rawContent = json.rawContent;
  STATE.fileName = "draft_content.json";
  STATE.data = json.inspected;
  STATE.selectedClip = null;
  renderInspector();
}

document.getElementById("target-select").addEventListener("change", () => {
  if (STATE.rawContent) inspectText(STATE.rawContent, STATE.fileName);
  else loadSample();
});

document.getElementById("btn-sample").addEventListener("click", loadSample);
document.getElementById("btn-open").addEventListener("click", () => document.getElementById("file-input").click());
document.getElementById("file-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  await inspectText(text, file.name);
});

const dz = document.getElementById("drop-zone");
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", async (e) => {
  e.preventDefault();
  dz.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (!file) return;
  const text = await file.text();
  await inspectText(text, file.name);
});

document.getElementById("export-grid").addEventListener("click", async (e) => {
  const btn = e.target.closest(".export-btn");
  if (!btn || !STATE.rawContent) return;
  const fmt = btn.dataset.fmt;
  const res = await fetch("/api/convert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: STATE.rawContent, fileName: STATE.fileName, to: fmt })
  });
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Conversion failed"); return; }
  const blob = new Blob([json.content], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (STATE.data?.summary?.name || "timeline").replace(/[^a-zA-Z0-9_-]+/g, "_") + json.defaultExtension;
  a.click();
});

// Tabs
document.querySelectorAll(".tab").forEach((t) => {
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    t.classList.add("active");
    const isDiff = t.dataset.tab === "diff";
    document.getElementById("view-inspector").classList.toggle("hidden", isDiff);
    document.getElementById("view-diff").classList.toggle("hidden", !isDiff);
  });
});

async function runDiff() {
  if (!STATE.diffOldText || !STATE.diffNewText) return;
  const res = await fetch("/api/diff", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      oldContent: STATE.diffOldText,
      oldFileName: STATE.diffOldName,
      newContent: STATE.diffNewText,
      newFileName: STATE.diffNewName
    })
  });
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Diff failed"); return; }
  const iframe = document.createElement("iframe");
  iframe.style.width = "100%";
  iframe.style.height = "820px";
  iframe.style.border = "1px solid var(--border)";
  iframe.style.borderRadius = "14px";
  iframe.srcdoc = json.html;
  const mount = document.getElementById("diff-output-frame");
  mount.innerHTML = "";
  mount.appendChild(iframe);
}

document.getElementById("btn-diff-old").addEventListener("click", () => document.getElementById("diff-old-input").click());
document.getElementById("btn-diff-new").addEventListener("click", () => document.getElementById("diff-new-input").click());
document.getElementById("diff-old-input").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  STATE.diffOldText = await f.text(); STATE.diffOldName = f.name;
  document.getElementById("diff-old-name").textContent = f.name;
  await runDiff();
});
document.getElementById("diff-new-input").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  STATE.diffNewText = await f.text(); STATE.diffNewName = f.name;
  document.getElementById("diff-new-name").textContent = f.name;
  await runDiff();
});
document.getElementById("btn-diff-sample").addEventListener("click", async () => {
  const res = await fetch("/api/sample-diff");
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Sample diff unavailable"); return; }
  STATE.diffOldText = json.oldContent; STATE.diffOldName = json.oldName;
  STATE.diffNewText = json.newContent; STATE.diffNewName = json.newName;
  document.getElementById("diff-old-name").textContent = json.oldName;
  document.getElementById("diff-new-name").textContent = json.newName;
  await runDiff();
});

if (!STATE.data) {
  loadSample().catch(() => renderInspector());
} else {
  renderInspector();
}
</script>
</body>
</html>
`;
}

/** Start the local CutBridge Visual Timeline Inspector & Converter HTTP server. */
export async function startUiServer(opts?: UiServerOptions): Promise<RunningUiServer> {
  const host = opts?.host ?? "127.0.0.1";
  const requestedPort = opts?.port ?? 7878;
  const examplesDir = findBundledExamplesDir();

  let preloadedRaw: string | null = null;
  let preloadedData: ReturnType<typeof serializeIrForUi> | null = null;
  if (opts?.preloadPath) {
    const { ir, resolvedFilePath } = readTimelineFile(opts.preloadPath);
    preloadedRaw = readFileSync(resolvedFilePath, "utf8");
    preloadedData = serializeIrForUi(ir, "fcpxml");
  }

  const server = createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? "/", `http://${host}:${requestedPort}`);
      const pathname = reqUrl.pathname;

      if (req.method === "GET" && pathname === "/api/health") {
        sendJson(res, 200, { ok: true, service: "cutbridge-ui" });
        return;
      }

      if (req.method === "GET" && pathname === "/") {
        const html = buildUiHtml(preloadedData);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }

      if (req.method === "GET" && pathname === "/api/sample") {
        const targetFormat = (reqUrl.searchParams.get("targetFormat") ?? "fcpxml") as FormatAlias;
        if (preloadedRaw && preloadedData) {
          const ir = parseTimelineString(preloadedRaw);
          sendJson(res, 200, {
            rawContent: preloadedRaw,
            inspected: serializeIrForUi(ir, targetFormat),
          });
          return;
        }
        if (!examplesDir) {
          sendJson(res, 404, { error: "Bundled sample CapCut draft not found." });
          return;
        }
        const samplePath = join(examplesDir, "sample-capcut-draft", "draft_content.json");
        const rawContent = readFileSync(samplePath, "utf8");
        const { ir } = readTimelineFile(join(examplesDir, "sample-capcut-draft"));
        sendJson(res, 200, {
          rawContent,
          inspected: serializeIrForUi(ir, targetFormat),
        });
        return;
      }

      if (req.method === "GET" && pathname === "/api/sample-diff") {
        if (!examplesDir) {
          sendJson(res, 404, { error: "Bundled sample diff fixtures not found." });
          return;
        }
        const oldPath = join(examplesDir, "sample-capcut-draft", "draft_content.json");
        const newPath = join(examplesDir, "sample-edited.fcpxml");
        sendJson(res, 200, {
          oldName: "sample-capcut-draft/draft_content.json",
          oldContent: readFileSync(oldPath, "utf8"),
          newName: "sample-edited.fcpxml",
          newContent: readFileSync(newPath, "utf8"),
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/inspect") {
        const body = await readJsonBody(req);
        const content = typeof body.content === "string" ? body.content : "";
        const fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        const targetFormat = (typeof body.targetFormat === "string" ? body.targetFormat : "fcpxml") as FormatAlias;
        if (!content) {
          sendJson(res, 400, { error: "Missing timeline content" });
          return;
        }
        const ir = parseTimelineString(content, { filePath: fileName });
        sendJson(res, 200, serializeIrForUi(ir, targetFormat));
        return;
      }

      if (req.method === "POST" && pathname === "/api/convert") {
        const body = await readJsonBody(req);
        const content = typeof body.content === "string" ? body.content : "";
        const fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        const to = (typeof body.to === "string" ? body.to : "fcpxml") as FormatAlias;
        if (!content) {
          sendJson(res, 400, { error: "Missing timeline content" });
          return;
        }
        const ir = parseTimelineString(content, { filePath: fileName });
        const result = convertTimeline(ir, { to, injectDowngradeMarkers: true });
        sendJson(res, 200, {
          format: result.output.format,
          defaultExtension: result.output.defaultExtension,
          content: result.output.content,
          report: result.report,
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/diff") {
        const body = await readJsonBody(req);
        const oldContent = typeof body.oldContent === "string" ? body.oldContent : "";
        const newContent = typeof body.newContent === "string" ? body.newContent : "";
        const oldFileName = typeof body.oldFileName === "string" ? body.oldFileName : undefined;
        const newFileName = typeof body.newFileName === "string" ? body.newFileName : undefined;
        if (!oldContent || !newContent) {
          sendJson(res, 400, { error: "Both oldContent and newContent are required" });
          return;
        }
        const oldIr = parseTimelineString(oldContent, { filePath: oldFileName });
        const newIr = parseTimelineString(newContent, { filePath: newFileName });
        const diff = diffTimelines(oldIr, newIr);
        const { renderDiffHtml } = await import("../core/diff.js");
        sendJson(res, 200, { diff, html: renderDiffHtml(diff) });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise<void>((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => resolvePromise());
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;

  return {
    url: `http://${host}:${actualPort}`,
    port: actualPort,
    close: () =>
      new Promise<void>((resolvePromise, reject) => {
        server.close((err) => (err ? reject(err) : resolvePromise()));
      }),
  };
}
