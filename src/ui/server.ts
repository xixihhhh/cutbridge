/**
 * Zero-dependency Local Cinema Grading Suite Timeline Studio (`cutbridge ui`).
 *
 * 2026 Cinema Grading Suite aesthetic (DaVinci Resolve Studio × Linear):
 * - Pure Graphite `#09090B` canvas, `#101013` recessed timeline well, `#16161A` panels,
 *   `1px` machined hairlines `#232329`, single Film-Stock Burnt Tangerine `#F97316` playhead/accent.
 * - Desaturated cinema NLE clip blocks: dark tinted body + `1px` subtle border + crisp `2px`
 *   color-coded top film strip (steel blue video, warm stone overlay, forest pine audio, dark amber subtitle).
 * - Interactive zoomable timeline ruler (25%–400%), draggable playhead scrubber with live SMPTE
 *   timecode readout, per-track Mute/Solo/Visibility toggles, live Lint Warnings Overlay,
 *   editable Subtitle Table with real-time CPS meter, Fidelity Doctor, Visual Diff, and
 *   1-click multi-format export (FCPXML, Premiere, OTIO, manifest, CapCut, EDL, SRT, VTT, ASS, Markers CSV).
 */
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportChapters } from "../core/chapters.js";
import { serializeMarkersCsv } from "../adapters/markers-csv.js";
import { diffTimelines, renderDiffHtml } from "../core/diff.js";
import { auditConversionFidelity } from "../core/fidelity.js";
import {
  type FormatAlias,
  convertTimeline,
  normalizeFormat,
  parseTimelineString,
  readTimelineFile,
  serializeTimeline,
} from "../core/formats.js";
import {
  type TimelineClip,
  type TimelineIR,
  cloneTimelineIR,
  computeTimelineDuration,
  countClipKeyframes,
  getSubtitleClips,
  hasAudioFade,
  isNonIdentityCrop,
} from "../core/ir.js";
import { lintTimeline } from "../core/linter.js";
import {
  formatTimecode,
  frameRateToNumber,
  fromSeconds,
  subRational,
  toSeconds,
  zeroTime,
} from "../core/rational.js";
import { type ReframeMode, transformTimeline } from "../core/transform.js";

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
  const lintReport = lintTimeline(ir);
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
      muted: Boolean(t.muted),
      clips: t.clips.map((c) => ({
        id: c.id,
        name: c.name,
        reelName: c.reelName ?? "",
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
        crop: isNonIdentityCrop(c.crop) ? c.crop : undefined,
        keyframeCount: countClipKeyframes(c.keyframes),
        hasFade: hasAudioFade(c.audioFade),
        fadeInSec: c.audioFade?.fadeIn ? Math.round(toSeconds(c.audioFade.fadeIn) * 1000) / 1000 : 0,
        fadeOutSec: c.audioFade?.fadeOut ? Math.round(toSeconds(c.audioFade.fadeOut) * 1000) / 1000 : 0,
        text: c.text,
        speaker: c.textStyle?.speaker ?? "",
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
    lintReport,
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

const BRAND_MARK_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <rect x="2.25" y="5.25" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75"/>
  <rect x="14.5" y="5.25" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75"/>
  <rect x="2.25" y="13.75" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75" stroke-opacity="0.5"/>
  <rect x="14.5" y="13.75" width="7.25" height="5" rx="1" stroke="currentColor" stroke-width="1.75" stroke-opacity="0.5"/>
  <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="#F97316" stroke-width="1.75" stroke-linecap="round"/>
  <circle cx="12" cy="3.25" r="1.4" fill="#F97316"/>
</svg>`;

function buildUiHtml(initialPayload: unknown, raw: string | null, filename: string): string {
  const safeInit = JSON.stringify(initialPayload ?? null).replace(/<\//g, "<\\/");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>CutBridge Studio — Cinema Grading Suite Timeline Inspector</title>
<style>
  :root {
    --bg: #09090B;
    --well: #101013;
    --panel: #16161A;
    --panel-2: #1C1C22;
    --lane: #0B0B0E;
    --border: #232329;
    --border-soft: #1B1B21;
    --ink: #FAFAFA;
    --ink-2: #D4D4D8;
    --muted: #82828B;
    --accent: #F97316;
    --green: #3A9E78;
    --amber: #D9822B;
    --red: #D95353;
    --steel: #60A5FA;
    --stone: #C8B89E;
    --pine: #3A9370;
    --sub-amber: #C97A2B;
    --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: var(--sans);
    -webkit-font-smoothing: antialiased;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 22px;
    height: 52px;
    background: var(--well);
    border-bottom: 1px solid var(--border);
    gap: 14px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink);
  }
  .brand-title {
    font-size: 14px;
    font-weight: 650;
    letter-spacing: -0.02em;
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .brand-sep { color: #32323B; }
  .brand-sub {
    font-family: var(--mono);
    font-size: 10.5px;
    color: var(--muted);
    letter-spacing: 0.04em;
  }
  .tabs {
    display: flex;
    height: 52px;
    gap: 2px;
  }
  .tab {
    background: transparent;
    color: var(--muted);
    border: none;
    border-bottom: 2px solid transparent;
    padding: 0 14px;
    font-size: 12.5px;
    font-weight: 550;
    cursor: pointer;
    letter-spacing: -0.01em;
    display: flex;
    align-items: center;
    gap: 6px;
    transition: color 0.12s ease;
  }
  .tab:hover { color: var(--ink); }
  .tab.active {
    color: var(--ink);
    border-bottom-color: var(--accent);
  }
  .tab-count {
    font-family: var(--mono);
    font-size: 10px;
    padding: 1px 5px;
    border-radius: 3px;
    background: var(--panel);
    border: 1px solid var(--border);
    color: var(--ink-2);
  }
  .actions { display: flex; gap: 8px; align-items: center; }
  .btn {
    background: transparent;
    color: var(--ink);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 6px 11px;
    font-size: 11.5px;
    font-weight: 550;
    cursor: pointer;
    letter-spacing: -0.01em;
    transition: background 0.1s ease, border-color 0.1s ease;
  }
  .btn:hover { background: var(--panel-2); border-color: #363640; }
  .btn.primary {
    background: #FAFAFA;
    color: #09090B;
    border-color: #FAFAFA;
    font-weight: 600;
  }
  .btn.primary:hover { background: #E4E4E7; border-color: #E4E4E7; }
  .btn.sm { padding: 3px 8px; font-size: 11px; font-family: var(--mono); }
  .btn.active-toggle {
    border-color: rgba(249, 115, 22, 0.55);
    background: rgba(249, 115, 22, 0.12);
    color: #FDBA74;
  }

  main {
    flex: 1;
    padding: 16px 22px 24px;
    max-width: 1460px;
    width: 100%;
    margin: 0 auto;
  }

  /* Shared 1px hairline KPI strip */
  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 1px;
    background: var(--border);
    border: 1px solid var(--border);
    border-radius: 7px;
    overflow: hidden;
    margin-bottom: 14px;
  }
  .kpi-cell {
    background: var(--panel);
    padding: 9px 13px;
  }
  .kpi-k {
    font-family: var(--mono);
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.09em;
    color: var(--muted);
  }
  .kpi-v {
    margin-top: 3px;
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .kpi-v .dim { color: var(--muted); font-weight: 400; }

  .workspace-grid {
    display: grid;
    grid-template-columns: 1fr 358px;
    gap: 14px;
    align-items: start;
  }
  .col-left { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .col-right { display: flex; flex-direction: column; gap: 14px; }
  .sub-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 14px; }

  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 7px;
    overflow: hidden;
    position: relative;
  }
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 9px 14px;
    background: var(--well);
    border-bottom: 1px solid var(--border);
    gap: 10px;
    flex-wrap: wrap;
  }
  .card-head h2 {
    margin: 0;
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  /* Transport + Zoom + Lint Overlay Bar */
  .studio-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 14px;
    background: #0D0D10;
    border-bottom: 1px solid var(--border-soft);
    flex-wrap: wrap;
  }
  .tc-readout {
    display: flex;
    align-items: center;
    gap: 9px;
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
  }
  .tc-badge {
    font-size: 13px;
    font-weight: 700;
    color: var(--accent);
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 3px 9px;
    letter-spacing: 0.04em;
  }
  .tc-sub {
    font-size: 11px;
    color: var(--muted);
  }
  .zoom-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: var(--mono);
    font-size: 11px;
    color: var(--muted);
  }
  .zoom-slider {
    width: 96px;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .zoom-val {
    min-width: 38px;
    text-align: right;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }

  .drop-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 14px;
    background: #0B0B0E;
    border-bottom: 1px solid var(--border-soft);
    font-size: 11px;
    color: var(--muted);
  }
  .drop-strip strong { color: var(--ink-2); font-weight: 550; }
  .drop-strip.dragover { background: rgba(249, 115, 22, 0.12); color: var(--ink); }

  /* Zoomable Timeline Well with Sticky Track Headers & Draggable Playhead */
  .timeline-well {
    background: var(--well);
    overflow-x: auto;
    position: relative;
  }
  .timeline-canvas {
    padding: 12px 14px 14px;
    min-width: 100%;
    position: relative;
  }
  .timeline-grid-row {
    display: flex;
    align-items: center;
  }
  .track-header-col {
    width: 184px;
    flex-shrink: 0;
    padding-right: 10px;
    position: sticky;
    left: 0;
    z-index: 6;
    background: var(--well);
  }
  .timeline-lanes-col {
    flex: 1;
    position: relative;
    min-width: 0;
  }

  .ruler-wrap {
    position: relative;
    height: 30px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 8px;
    cursor: ew-resize;
    user-select: none;
  }
  .tick {
    position: absolute;
    bottom: 4px;
    transform: translateX(-50%);
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 9.5px;
    color: var(--muted);
    pointer-events: none;
  }
  .tick.tick-first { transform: translateX(0); }
  .tick.tick-last { transform: translateX(-100%); }
  .tick::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: -4px;
    width: 1px;
    height: 4px;
    background: #32323B;
  }
  .tick.tick-first::after { left: 1px; }
  .tick.tick-last::after { left: auto; right: 1px; }
  .marker-pin {
    position: absolute;
    top: 2px;
    width: 7px;
    height: 7px;
    transform: translateX(-50%) rotate(45deg);
    border-radius: 1px;
    cursor: pointer;
    z-index: 5;
  }
  .marker-pin.yellow, .marker-pin.orange { background: var(--accent); }
  .marker-pin.cyan, .marker-pin.blue { background: var(--steel); }
  .marker-pin.green { background: var(--green); }
  .marker-pin.red { background: var(--red); }

  /* Playhead Scrubber Blade */
  .playhead-line {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1.5px;
    background: var(--accent);
    z-index: 8;
    pointer-events: none;
  }
  .playhead-head {
    position: absolute;
    top: -1px;
    left: -5.5px;
    width: 12px;
    height: 11px;
    background: var(--accent);
    clip-path: polygon(0 0, 100% 0, 100% 58%, 50% 100%, 0 58%);
    cursor: ew-resize;
    pointer-events: auto;
  }

  .track-row {
    display: flex;
    align-items: center;
    margin-bottom: 6px;
    transition: opacity 0.12s ease;
  }
  .track-row.track-dimmed { opacity: 0.36; }
  .track-row.track-hidden .lane-clips { display: none; }

  .track-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
    font-size: 11px;
    font-family: var(--mono);
    color: var(--ink-2);
    height: 36px;
  }
  .track-name-group {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }
  .track-code {
    font-size: 9px;
    font-weight: 650;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    padding: 2px 4px;
    border-radius: 3px;
    border: 1px solid var(--border);
    background: var(--panel);
    flex-shrink: 0;
  }
  .track-code.video { color: #93C5FD; border-color: #27374D; }
  .track-code.overlay { color: #D6C8B0; border-color: #3F3931; }
  .track-code.voiceover, .track-code.audio, .track-code.bgm { color: #6EC4A3; border-color: #1F3D33; }
  .track-code.subtitle { color: #E5A76B; border-color: #46311E; }

  .track-toggles {
    display: flex;
    gap: 2px;
    flex-shrink: 0;
  }
  .trk-btn {
    width: 19px;
    height: 19px;
    padding: 0;
    border: 1px solid var(--border);
    background: var(--panel);
    color: var(--muted);
    border-radius: 3px;
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 650;
    cursor: pointer;
    display: grid;
    place-items: center;
    transition: background 0.1s ease, color 0.1s ease;
  }
  .trk-btn:hover { color: var(--ink); border-color: #3A3A44; }
  .trk-btn.m-on { background: rgba(217, 83, 83, 0.22); color: #FCA5A5; border-color: rgba(217, 83, 83, 0.55); }
  .trk-btn.s-on { background: rgba(249, 115, 22, 0.22); color: #FDBA74; border-color: rgba(249, 115, 22, 0.6); }
  .trk-btn.v-off { background: #141418; color: #52525B; border-color: #222228; }

  .lane {
    height: 36px;
    background: var(--lane);
    border: 1px solid var(--border-soft);
    border-radius: 4px;
    position: relative;
    overflow: hidden;
  }
  .lane-clips { position: absolute; inset: 0; }

  /* Desaturated cinema NLE clip blocks: dark tinted body + 1px border + crisp 2px color-coded top strip */
  .clip {
    position: absolute;
    top: 2px;
    bottom: 2px;
    border-radius: 3px;
    padding: 0 7px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    overflow: hidden;
    white-space: nowrap;
    color: #F4F4F5;
    transition: filter 0.1s ease;
  }
  .clip:hover { filter: brightness(1.15); }
  .clip.selected { outline: 1.5px solid #FAFAFA; outline-offset: -1px; z-index: 4; }
  .clip.under-playhead { filter: brightness(1.1); }
  .clip.video {
    background: #161C26;
    border: 1px solid #293548;
    border-top: 2px solid var(--steel);
  }
  .clip.overlay {
    background: #1E1C19;
    border: 1px solid #39342D;
    border-top: 2px solid var(--stone);
  }
  .clip.voiceover, .clip.audio, .clip.bgm {
    background: #111E1A;
    border: 1px solid #213D33;
    border-top: 2px solid var(--pine);
  }
  .clip.subtitle {
    background: #201A13;
    border: 1px solid #3D2E1E;
    border-top: 2px solid var(--sub-amber);
  }
  .clip.has-lint-warn { box-shadow: inset 0 0 0 1px rgba(249, 115, 22, 0.75); }
  .clip.has-lint-err { box-shadow: inset 0 0 0 1px rgba(217, 83, 83, 0.9); }

  .lint-band {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 5;
    pointer-events: auto;
    cursor: pointer;
    min-width: 4px;
  }
  .lint-band.warning {
    background: rgba(249, 115, 22, 0.28);
    border-left: 1px solid rgba(249, 115, 22, 0.85);
    border-right: 1px solid rgba(249, 115, 22, 0.85);
  }
  .lint-band.error {
    background: rgba(217, 83, 83, 0.34);
    border-left: 1px solid rgba(217, 83, 83, 0.95);
    border-right: 1px solid rgba(217, 83, 83, 0.95);
  }

  .chip {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 9px;
    padding: 1px 4px;
    border-radius: 2px;
    background: rgba(9, 9, 11, 0.65);
    color: #D4D4D8;
    flex-shrink: 0;
  }
  .chip.fx {
    background: rgba(249, 115, 22, 0.2);
    border: 1px solid rgba(249, 115, 22, 0.55);
    color: #FDBA74;
    font-weight: 600;
  }
  .chip.lint-dot {
    background: rgba(217, 83, 83, 0.25);
    border: 1px solid rgba(217, 83, 83, 0.65);
    color: #FCA5A5;
    font-weight: 700;
  }

  .marker-strip {
    padding: 11px 14px 12px;
    background: var(--well);
    border-top: 1px solid var(--border);
  }
  .marker-head {
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--muted);
    text-transform: uppercase;
    margin-bottom: 6px;
  }
  .marker-row {
    display: grid;
    grid-template-columns: 84px minmax(215px, max-content) 1fr;
    gap: 10px;
    align-items: baseline;
    padding: 5px 0;
    border-bottom: 1px solid var(--border-soft);
    font-size: 11.5px;
    cursor: pointer;
  }
  .marker-row:hover { background: rgba(255,255,255,0.02); }
  .marker-row:last-child { border-bottom: none; }
  .marker-tc {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    color: var(--accent);
  }
  .marker-title { color: var(--ink); font-weight: 550; white-space: nowrap; }
  .marker-note { color: var(--muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .inspector-body { padding: 13px 14px; font-size: 12px; }
  .detail-kv {
    display: grid;
    grid-template-columns: 88px 1fr;
    gap: 6px 10px;
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
  }
  .detail-kv .k { color: var(--muted); }
  .detail-kv .v { color: var(--ink); word-break: break-all; }

  /* Right Sidebar Tabs: Fidelity Doctor / Pre-Delivery Lint */
  .side-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1px;
    background: var(--border);
    border-bottom: 1px solid var(--border);
  }
  .side-tab {
    background: var(--well);
    color: var(--muted);
    border: none;
    padding: 9px 10px;
    font-family: var(--mono);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .side-tab.active {
    background: var(--panel);
    color: var(--ink);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .score-box {
    display: flex;
    align-items: center;
    gap: 13px;
    padding: 11px 12px;
    background: var(--well);
    border: 1px solid var(--border);
    border-radius: 6px;
    margin-bottom: 11px;
  }
  .score-svg { width: 50px; height: 50px; flex-shrink: 0; }
  .audit-list {
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    background: var(--well);
  }
  .audit-item {
    display: grid;
    grid-template-columns: 10px 1fr;
    gap: 9px;
    align-items: start;
    padding: 8px 11px;
    border-bottom: 1px solid var(--border-soft);
  }
  .audit-item:last-child { border-bottom: none; }
  .audit-item.clickable { cursor: pointer; }
  .audit-item.clickable:hover { background: var(--panel-2); }
  .audit-dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 5px; }
  .audit-dot.green { background: var(--green); }
  .audit-dot.yellow, .audit-dot.warning { background: var(--accent); }
  .audit-dot.red, .audit-dot.error { background: var(--red); }
  .audit-ft { font-size: 11.5px; font-weight: 600; color: var(--ink); }
  .audit-msg { font-size: 11px; color: var(--muted); margin-top: 2px; line-height: 1.4; }

  .export-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 1px;
    background: var(--border);
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    margin-top: 9px;
  }
  .export-btn {
    background: var(--well);
    border: none;
    color: var(--ink);
    padding: 8px 10px;
    font-size: 11px;
    font-weight: 550;
    cursor: pointer;
    text-align: left;
    display: flex;
    justify-content: space-between;
    align-items: center;
    transition: background 0.1s ease;
  }
  .export-btn:hover { background: var(--panel-2); }
  .export-btn span {
    font-family: var(--mono);
    font-size: 10px;
    color: var(--muted);
  }
  .export-btn:hover span { color: var(--accent); }

  /* Editable Subtitle Table View */
  .sub-table-wrap { overflow-x: auto; }
  .sub-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .sub-table th {
    text-align: left;
    padding: 9px 12px;
    background: var(--well);
    border-bottom: 1px solid var(--border);
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .sub-table td {
    padding: 7px 12px;
    border-bottom: 1px solid var(--border-soft);
    vertical-align: middle;
  }
  .sub-input {
    width: 100%;
    background: var(--well);
    color: var(--ink);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 6px 9px;
    font-family: var(--sans);
    font-size: 12px;
  }
  .sub-input:focus { outline: none; border-color: var(--accent); }
  .sub-num {
    width: 76px;
    background: var(--well);
    color: var(--ink);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 5px 7px;
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
  }
  .cps-pill {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 3px;
    border: 1px solid var(--border);
    display: inline-block;
  }
  .cps-pill.ok { color: var(--green); border-color: #214537; background: rgba(58,158,120,0.12); }
  .cps-pill.warn { color: #FDBA74; border-color: #4A3520; background: rgba(249,115,22,0.14); }
  .cps-pill.bad { color: #FCA5A5; border-color: #4A2426; background: rgba(217,83,83,0.16); }

  select {
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 4px 8px;
    font-family: var(--mono);
    font-size: 11px;
  }
  .hidden { display: none !important; }
  .diff-drop-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
  .diff-slot {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 12px 15px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  @media (max-width: 1080px) {
    .kpi-strip { grid-template-columns: repeat(3, 1fr); }
    .workspace-grid, .sub-grid { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<header>
  <div class="brand">
    ${BRAND_MARK_SVG}
    <div class="brand-title">
      <span>CutBridge</span>
      <span class="brand-sep">/</span>
      <span class="brand-sub">CINEMA GRADING SUITE · v0.6.0 · 100% LOCAL</span>
    </div>
  </div>
  <div class="tabs">
    <button class="tab active" data-tab="inspector">Timeline Studio</button>
    <button class="tab" data-tab="subtitles">Subtitles <span class="tab-count" id="tab-sub-count">0</span></button>
    <button class="tab" data-tab="diff">Visual Diff</button>
  </div>
  <div class="actions">
    <input type="file" id="file-input" class="hidden" accept=".json,.fcpxml,.xml,.otio,.edl,.srt,.vtt,.ass" />
    <button class="btn" id="btn-open">Open File…</button>
    <button class="btn primary" id="btn-sample">Load Sample Draft</button>
  </div>
</header>

<main>
  <section id="view-inspector">
    <div class="kpi-strip" id="metrics-bar"></div>
    <div class="workspace-grid">
      <div class="col-left">
        <div class="card">
          <div class="card-head">
            <h2>Multi-Track Timeline Canvas</h2>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button class="btn sm active-toggle" id="btn-lint-overlay" type="button">Lint Overlay: ON</button>
              <span style="font-size:10px;color:var(--muted);font-family:var(--mono);text-transform:uppercase;letter-spacing:0.06em;">Target</span>
              <select id="target-select">
                <option value="fcpxml">DaVinci Resolve / FCP (FCPXML v1.10)</option>
                <option value="xmeml">Adobe Premiere Pro (xmeml v4)</option>
                <option value="otio">OpenTimelineIO (.otio)</option>
                <option value="manifest">shot-manifest.json v1.0</option>
                <option value="edl">CMX 3600 EDL (.edl)</option>
                <option value="capcut">CapCut / Jianying Draft</option>
                <option value="srt">SubRip Subtitles (.srt)</option>
                <option value="ass">ASS Styled Captions (.ass)</option>
              </select>
            </div>
          </div>

          <div class="studio-toolbar">
            <div class="tc-readout">
              <span class="tc-badge" id="playhead-tc">00:00:05:15</span>
              <span class="tc-sub" id="playhead-meta">5.50s · F165 · Drag ruler to scrub</span>
            </div>
            <div class="zoom-controls">
              <button class="btn sm" id="btn-zoom-out" type="button">−</button>
              <input type="range" class="zoom-slider" id="zoom-slider" min="25" max="400" step="25" value="100" />
              <button class="btn sm" id="btn-zoom-in" type="button">+</button>
              <span class="zoom-val" id="zoom-label">100%</span>
              <button class="btn sm" id="btn-zoom-fit" type="button">Fit</button>
            </div>
          </div>

          <div class="drop-strip" id="drop-zone">
            <span>Drop <strong>draft_content.json</strong>, <strong>.fcpxml</strong>, <strong>.xml</strong>, <strong>.otio</strong>, <strong>.edl</strong>, <strong>shot-manifest.json</strong>, or <strong>.srt/.vtt/.ass</strong></span>
            <span id="source-badge" style="font-family:var(--mono);color:var(--ink-2);"></span>
          </div>

          <div class="timeline-well" id="timeline-well">
            <div class="timeline-canvas" id="timeline-canvas"></div>
          </div>
          <div id="markers-mount"></div>
        </div>

        <div class="sub-grid">
          <div class="card">
            <div class="card-head">
              <h2>Selected Clip Inspector</h2>
              <span id="clip-id-tag" style="font-family:var(--mono);font-size:10px;color:var(--muted);">Click any clip block</span>
            </div>
            <div class="inspector-body" id="clip-inspector"></div>
          </div>

          <div class="card">
            <div class="card-head">
              <h2>1-Click Multi-Format Export</h2>
              <span style="font-family:var(--mono);font-size:10px;color:var(--muted);">Exact Rational + Reel Names</span>
            </div>
            <div class="inspector-body">
              <div style="color:var(--muted);font-size:11px;line-height:1.45;">
                Auto-synthesizes DaVinci Reel Names &amp; embeds <span style="color:var(--ink-2);font-family:var(--mono);">[CutBridge]</span> downgrade markers.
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
                <button class="export-btn" data-fmt="ass">ASS Styled Subs<span>.ass</span></button>
                <button class="export-btn" data-fmt="youtube">YouTube chapters<span>.txt</span></button>
                <button class="export-btn" data-fmt="bilibili">Bilibili timestamps<span>.txt</span></button>
                <button class="export-btn" data-fmt="markers-csv">Resolve Markers<span>.csv</span></button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="col-right">
        <div class="card">
          <div class="side-tabs">
            <button class="side-tab active" data-side="fidelity">Fidelity Doctor</button>
            <button class="side-tab" data-side="lint" id="side-tab-lint">Pre-Delivery Lint</button>
          </div>
          <div class="inspector-body" id="side-fidelity">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;">
              <span style="font-family:var(--mono);font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:0.06em;">Conversion Audit</span>
              <span id="grade-pill" style="font-family:var(--mono);font-size:10.5px;color:var(--ink-2);"></span>
            </div>
            <div class="score-box" id="score-box"></div>
            <div class="audit-list" id="audit-list"></div>
          </div>
          <div class="inspector-body hidden" id="side-lint">
            <div class="score-box" id="lint-summary-box"></div>
            <div class="audit-list" id="lint-issue-list"></div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section id="view-subtitles" class="hidden">
    <div class="card">
      <div class="card-head">
        <h2>Editable Subtitle Table · Live CPS &amp; Flash-Caption Guard</h2>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button class="btn sm" id="btn-add-sub" type="button">+ Add Cue</button>
          <button class="btn sm" data-sub-export="srt" type="button">Export .srt</button>
          <button class="btn sm" data-sub-export="vtt" type="button">Export .vtt</button>
          <button class="btn sm" data-sub-export="ass" type="button">Export .ass</button>
          <button class="btn primary sm" id="btn-apply-subs" type="button">Apply to Timeline</button>
        </div>
      </div>
      <div class="sub-table-wrap">
        <table class="sub-table">
          <thead>
            <tr>
              <th style="width:44px;">#</th>
              <th style="width:104px;">In (s)</th>
              <th style="width:104px;">Out (s)</th>
              <th style="width:82px;">Dur</th>
              <th style="width:94px;">CPS</th>
              <th>Caption Text</th>
              <th style="width:66px;"></th>
            </tr>
          </thead>
          <tbody id="subtitle-table-body"></tbody>
        </table>
      </div>
    </div>
  </section>

  <section id="view-diff" class="hidden">
    <div class="diff-drop-grid">
      <div class="diff-slot">
        <div>
          <div style="font-size:10px;color:var(--muted);font-family:var(--mono);letter-spacing:0.06em;">BASE TIMELINE (---)</div>
          <div id="diff-old-name" style="font-weight:600;font-size:13px;margin-top:3px;">Not loaded</div>
        </div>
        <input type="file" id="diff-old-input" class="hidden" />
        <button class="btn" id="btn-diff-old">Choose Base</button>
      </div>
      <div class="diff-slot">
        <div>
          <div style="font-size:10px;color:var(--muted);font-family:var(--mono);letter-spacing:0.06em;">REVISED TIMELINE (+++)</div>
          <div id="diff-new-name" style="font-weight:600;font-size:13px;margin-top:3px;">Not loaded</div>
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
  rawContent: ${JSON.stringify(raw).replace(/</g, "\\u003c")},
  fileName: ${JSON.stringify(filename).replace(/</g, "\\u003c")},
  data: ${safeInit},
  selectedClip: null,
  zoomPct: 100,
  playheadSec: 5.5,
  showLintOverlay: true,
  mutedTracks: {},
  soloTracks: {},
  hiddenTracks: {},
  editableSubs: [],
  diffOldText: null,
  diffOldName: "",
  diffNewText: null,
  diffNewName: ""
};

function esc(s) {
  return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function formatSmpte(sec, fps, dropFrame) {
  const safeSec = Math.max(0, Number(sec) || 0);
  const nominal = Math.round(fps || 30);
  const totalFrames = Math.round(safeSec * (fps || 30));
  const ff = totalFrames % nominal;
  const totalSec = Math.floor(totalFrames / nominal);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  const p = (n) => String(n).padStart(2, "0");
  return p(hh) + ":" + p(mm) + ":" + p(ss) + (dropFrame ? ";" : ":") + p(ff);
}

function renderScoreSvg(score, grade) {
  const stroke = grade === "green" ? "#3A9E78" : grade === "red" ? "#D95353" : "#F97316";
  const r = 20;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, score)) / 100);
  return '<svg class="score-svg" viewBox="0 0 50 50">'
    + '<circle cx="25" cy="25" r="' + r + '" fill="none" stroke="#232329" stroke-width="3"/>'
    + '<circle cx="25" cy="25" r="' + r + '" fill="none" stroke="' + stroke + '" stroke-width="3" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '" transform="rotate(-90 25 25)"/>'
    + '<text x="25" y="29" text-anchor="middle" fill="#FAFAFA" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" font-weight="700">' + score + '</text>'
    + '</svg>';
}

function syncEditableSubsFromData() {
  const d = STATE.data;
  if (!d) { STATE.editableSubs = []; return; }
  const subs = [];
  for (const t of d.tracks) {
    if (t.kind !== "subtitle") continue;
    for (const c of t.clips) {
      subs.push({ id: c.id, startSec: c.startSec, endSec: c.endSec, text: c.text || "", speaker: c.speaker || "" });
    }
  }
  subs.sort((a, b) => a.startSec - b.startSec);
  STATE.editableSubs = subs;
  document.getElementById("tab-sub-count").textContent = String(subs.length);
}

function updatePlayheadDisplay() {
  const d = STATE.data;
  if (!d) return;
  const s = d.summary;
  const maxDur = Math.max(s.durationSec, 1);
  STATE.playheadSec = Math.max(0, Math.min(maxDur, STATE.playheadSec));
  const frameNum = Math.round(STATE.playheadSec * s.fps);
  document.getElementById("playhead-tc").textContent = formatSmpte(STATE.playheadSec, s.fps, s.dropFrame);
  document.getElementById("playhead-meta").textContent =
    STATE.playheadSec.toFixed(2) + "s · F" + frameNum + " · Drag ruler or ←/→ keys";

  const pct = (STATE.playheadSec / maxDur) * 100;
  document.querySelectorAll(".playhead-line").forEach((el) => {
    el.style.left = pct.toFixed(3) + "%";
  });
  document.querySelectorAll(".clip[data-start]").forEach((el) => {
    const st = Number(el.dataset.start);
    const en = Number(el.dataset.end);
    el.classList.toggle("under-playhead", STATE.playheadSec >= st && STATE.playheadSec <= en);
  });
}

function renderSubtitleTable() {
  const tbody = document.getElementById("subtitle-table-body");
  if (!STATE.editableSubs.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:28px;">No subtitle cues in timeline. Click <strong>+ Add Cue</strong> to create captions.</td></tr>';
    return;
  }
  tbody.innerHTML = STATE.editableSubs.map((sub, idx) => {
    const dur = Math.max(0.01, (Number(sub.endSec) || 0) - (Number(sub.startSec) || 0));
    const chars = Array.from(String(sub.text || "").replace(/\s+/g, " ").trim()).length;
    const cps = chars / dur;
    const cpsClass = cps > 25 || dur < 0.6 ? "bad" : cps > 20 ? "warn" : "ok";
    const durWarn = dur < 0.6 ? ' style="color:#FCA5A5;" title="Flash caption (<0.6s)"' : ' style="color:var(--ink-2);"';
    return '<tr data-sub-idx="' + idx + '">'
      + '<td style="font-family:var(--mono);color:var(--muted);">' + (idx + 1) + '</td>'
      + '<td><input class="sub-num" type="number" step="0.1" min="0" data-field="startSec" value="' + Number(sub.startSec).toFixed(2) + '" /></td>'
      + '<td><input class="sub-num" type="number" step="0.1" min="0.1" data-field="endSec" value="' + Number(sub.endSec).toFixed(2) + '" /></td>'
      + '<td style="font-family:var(--mono);font-variant-numeric:tabular-nums;"' + durWarn + '>' + dur.toFixed(2) + 's</td>'
      + '<td><span class="cps-pill ' + cpsClass + '">' + cps.toFixed(1) + ' cps</span></td>'
      + '<td><input class="sub-input" type="text" data-field="text" value="' + esc(sub.text) + '" /></td>'
      + '<td><button class="btn sm" data-del-sub="' + idx + '" type="button">Del</button></td>'
      + '</tr>';
  }).join("");
}

function renderInspector() {
  const d = STATE.data;
  if (!d) {
    document.getElementById("metrics-bar").innerHTML = "";
    document.getElementById("timeline-canvas").innerHTML = '<div style="padding:36px;text-align:center;color:var(--muted);">Click <strong>Load Sample Draft</strong> or drop any timeline file.</div>';
    return;
  }
  const s = d.summary;
  const lint = d.lintReport || { errorCount: 0, warningCount: 0, issues: [] };
  if (STATE.playheadSec > s.durationSec) STATE.playheadSec = Math.min(5.5, s.durationSec * 0.25);

  document.getElementById("source-badge").textContent = s.sourceFormat.toUpperCase() + " · " + s.name;
  document.getElementById("metrics-bar").innerHTML = [
    ["Source Format", esc(s.sourceFormat.toUpperCase())],
    ["Duration", esc(s.durationTimecode) + ' <span class="dim">(' + s.durationSec.toFixed(2) + 's)</span>'],
    ["Rational Rate", esc(s.fps + " fps") + ' <span class="dim">(' + esc(s.fpsRational) + ')</span>'],
    ["Canvas", esc(s.width + "×" + s.height)],
    ["Topology", esc(d.tracks.length + " tracks") + ' <span class="dim">· ' + s.assetCount + ' assets</span>'],
    ["Pre-Delivery Lint", lint.errorCount > 0
      ? '<span style="color:#FCA5A5;">' + lint.errorCount + ' err</span> <span class="dim">· ' + lint.warningCount + ' warn</span>'
      : lint.warningCount > 0
        ? '<span style="color:#FDBA74;">0 err · ' + lint.warningCount + ' warn</span>'
        : '<span style="color:#6EC4A3;">PASS · 0 issues</span>']
  ].map(([k,v]) => '<div class="kpi-cell"><div class="kpi-k">'+esc(k)+'</div><div class="kpi-v">'+v+'</div></div>').join("");

  document.getElementById("side-tab-lint").textContent =
    "Lint (" + lint.errorCount + "E / " + lint.warningCount + "W)";

  const maxDur = Math.max(s.durationSec, 1);
  const zoom = STATE.zoomPct;
  document.getElementById("zoom-label").textContent = zoom + "%";
  document.getElementById("zoom-slider").value = String(zoom);

  const canvasEl = document.getElementById("timeline-canvas");
  canvasEl.style.width = zoom > 100 ? (zoom + "%") : "100%";
  const laneScalePct = zoom < 100 ? zoom : 100;

  const tickCount = Math.max(4, Math.min(24, Math.round(6 * (zoom / 100))));
  let rulerInner = "";
  for (let i = 0; i <= tickCount; i++) {
    const pct = (i / tickCount) * 100;
    const sec = (maxDur * i) / tickCount;
    const cls = i === 0 ? "tick tick-first" : i === tickCount ? "tick tick-last" : "tick";
    rulerInner += '<span class="' + cls + '" style="left:' + pct.toFixed(2) + '%">' + sec.toFixed(1) + 's</span>';
  }
  for (const m of d.markers) {
    const left = Math.min(99.2, Math.max(0.8, (m.timeSec / maxDur) * 100));
    rulerInner += '<span class="marker-pin ' + esc(m.color) + '" data-jump-sec="' + m.timeSec + '" style="left:' + left.toFixed(2) + '%" title="' + esc(m.name + ' @ ' + m.timecode + ' — ' + m.note) + '"></span>';
  }
  const phPct = (STATE.playheadSec / maxDur) * 100;
  rulerInner += '<div class="playhead-line" style="left:' + phPct.toFixed(3) + '%"><div class="playhead-head" id="playhead-handle"></div></div>';

  const rulerRow = '<div class="timeline-grid-row">'
    + '<div class="track-header-col" style="font-family:var(--mono);font-size:9.5px;color:var(--muted);letter-spacing:0.08em;text-transform:uppercase;">Tracks (M / S / V)</div>'
    + '<div class="timeline-lanes-col"><div style="width:' + laneScalePct + '%;"><div class="ruler-wrap" id="timeline-ruler">' + rulerInner + '</div></div></div>'
    + '</div>';

  // Index lint issues by trackId / clipId for overlay
  const issuesByClip = new Map();
  const issuesByTrack = new Map();
  for (const iss of lint.issues || []) {
    if (iss.clipId) {
      if (!issuesByClip.has(iss.clipId)) issuesByClip.set(iss.clipId, []);
      issuesByClip.get(iss.clipId).push(iss);
    }
    if (iss.trackId) {
      if (!issuesByTrack.has(iss.trackId)) issuesByTrack.set(iss.trackId, []);
      issuesByTrack.get(iss.trackId).push(iss);
    }
  }

  const anySolo = Object.values(STATE.soloTracks).some(Boolean);
  const shortKind = { video: "VID", overlay: "OVR", voiceover: "VO", audio: "AUD", bgm: "BGM", subtitle: "SUB" };

  let tracksHtml = "";
  for (const t of d.tracks) {
    const isMuted = STATE.mutedTracks[t.id] !== undefined ? STATE.mutedTracks[t.id] : Boolean(t.muted);
    const isSolo = Boolean(STATE.soloTracks[t.id]);
    const isHidden = Boolean(STATE.hiddenTracks[t.id]);
    const isDimmed = isMuted || (anySolo && !isSolo);

    let clipsHtml = "";
    for (const c of t.clips) {
      const left = (c.startSec / maxDur) * 100;
      const width = Math.max(1.8, ((c.endSec - c.startSec) / maxDur) * 100);
      const label = c.text ? c.text : c.name;
      const sel = STATE.selectedClip && STATE.selectedClip.id === c.id ? " selected" : "";
      const clipIssues = STATE.showLintOverlay ? (issuesByClip.get(c.id) || []) : [];
      const hasErr = clipIssues.some((x) => x.severity === "error");
      const hasWarn = clipIssues.some((x) => x.severity === "warning");
      const lintCls = hasErr ? " has-lint-err" : hasWarn ? " has-lint-warn" : "";

      const badges = [];
      if (Math.abs(c.speed - 1) > 0.01) badges.push('<span class="chip">' + c.speed + 'x</span>');
      if (Math.abs(c.volumeDb) > 0.5) badges.push('<span class="chip">' + c.volumeDb + 'dB</span>');
      if (c.keyframeCount > 0) badges.push('<span class="chip">KF:' + c.keyframeCount + '</span>');
      if (c.effects && c.effects.length > 0) badges.push('<span class="chip fx">FX</span>');
      if (clipIssues.length > 0) badges.push('<span class="chip lint-dot">!</span>');

      clipsHtml += '<div class="clip ' + esc(t.kind) + sel + lintCls + '" data-clip-id="' + esc(c.id) + '" data-start="' + c.startSec + '" data-end="' + c.endSec + '" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%">'
        + '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc(label) + '</span>'
        + '<span style="display:flex;gap:3px;">' + badges.join("") + '</span></div>';
    }

    // Track-level lint bands (flash gaps / overlaps)
    let lintBandsHtml = "";
    if (STATE.showLintOverlay) {
      for (const iss of issuesByTrack.get(t.id) || []) {
        if (iss.timeSec !== undefined && (iss.ruleId === "flash-gap" || iss.ruleId === "clip-overlap")) {
          const left = (iss.timeSec / maxDur) * 100;
          const endS = iss.endSec !== undefined && iss.endSec > iss.timeSec ? iss.endSec : iss.timeSec + 0.15;
          const width = Math.max(0.6, ((endS - iss.timeSec) / maxDur) * 100);
          lintBandsHtml += '<div class="lint-band ' + esc(iss.severity) + '" data-jump-sec="' + iss.timeSec + '" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%" title="' + esc('[' + iss.ruleId + '] ' + iss.message) + '"></div>';
        }
      }
    }

    tracksHtml += '<div class="track-row' + (isDimmed ? ' track-dimmed' : '') + (isHidden ? ' track-hidden' : '') + '">'
      + '<div class="track-header-col"><div class="track-meta">'
      + '<div class="track-name-group"><span class="track-code ' + esc(t.kind) + '">' + esc(shortKind[t.kind] || t.kind) + '</span>'
      + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(t.name) + '">' + esc(t.name) + '</span></div>'
      + '<div class="track-toggles">'
      + '<button class="trk-btn' + (isMuted ? ' m-on' : '') + '" data-trk-action="mute" data-trk-id="' + esc(t.id) + '" title="Mute track">M</button>'
      + '<button class="trk-btn' + (isSolo ? ' s-on' : '') + '" data-trk-action="solo" data-trk-id="' + esc(t.id) + '" title="Solo track">S</button>'
      + '<button class="trk-btn' + (isHidden ? ' v-off' : '') + '" data-trk-action="vis" data-trk-id="' + esc(t.id) + '" title="Toggle visibility">V</button>'
      + '</div></div></div>'
      + '<div class="timeline-lanes-col"><div style="width:' + laneScalePct + '%;"><div class="lane">'
      + '<div class="lane-clips">' + clipsHtml + lintBandsHtml + '</div>'
      + '<div class="playhead-line" style="left:' + phPct.toFixed(3) + '%"></div>'
      + '</div></div></div></div>';
  }

  canvasEl.innerHTML = rulerRow + tracksHtml;

  // Markers strip outside scroll well so marker titles never clip awkwardly
  let markersHtml = "";
  if (d.markers.length > 0) {
    markersHtml = '<div class="marker-strip"><div class="marker-head">Timeline &amp; Auto-Downgrade Markers (' + d.markers.length + ')</div>'
      + d.markers.map((m) => '<div class="marker-row" data-jump-sec="' + m.timeSec + '"><span class="marker-tc">' + esc(m.timecode) + '</span><span class="marker-title">' + esc(m.name) + '</span><span class="marker-note" title="' + esc(m.note) + '">' + esc(m.note) + '</span></div>').join("")
      + '</div>';
  }
  document.getElementById("markers-mount").innerHTML = markersHtml;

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

  // Bind track Mute/Solo/Visibility buttons
  document.querySelectorAll(".trk-btn[data-trk-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.trkId;
      const act = btn.dataset.trkAction;
      if (act === "mute") {
        const cur = STATE.mutedTracks[id] !== undefined ? STATE.mutedTracks[id] : false;
        STATE.mutedTracks[id] = !cur;
      } else if (act === "solo") {
        STATE.soloTracks[id] = !STATE.soloTracks[id];
      } else if (act === "vis") {
        STATE.hiddenTracks[id] = !STATE.hiddenTracks[id];
      }
      renderInspector();
    });
  });

  // Bind ruler scrubbing & playhead drag
  const rulerEl = document.getElementById("timeline-ruler");
  if (rulerEl) {
    const scrubFromEvent = (ev) => {
      const rect = rulerEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      STATE.playheadSec = ratio * maxDur;
      updatePlayheadDisplay();
    };
    rulerEl.addEventListener("mousedown", (ev) => {
      scrubFromEvent(ev);
      const onMove = (e) => scrubFromEvent(e);
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  // Bind jump-to-timecode elements
  document.querySelectorAll("[data-jump-sec]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      STATE.playheadSec = Number(el.dataset.jumpSec) || 0;
      updatePlayheadDisplay();
    });
  });

  updatePlayheadDisplay();

  // Selected Clip Inspector
  const activeClip = STATE.selectedClip || (d.tracks[0] && d.tracks[0].clips[0] ? { ...d.tracks[0].clips[0], trackName: d.tracks[0].name, trackKind: d.tracks[0].kind } : null);
  if (activeClip) {
    document.getElementById("clip-id-tag").textContent = activeClip.trackName + " · " + activeClip.id;
    const fxStr = (activeClip.effects && activeClip.effects.length > 0)
      ? activeClip.effects.map((e) => e.category + ": " + e.name).join(", ")
      : "None";
    const kfFadeParts = [];
    if (activeClip.keyframeCount > 0) kfFadeParts.push(activeClip.keyframeCount + " keyframes");
    if (activeClip.hasFade) kfFadeParts.push("Fade " + activeClip.fadeInSec + "s / " + activeClip.fadeOutSec + "s");
    if (activeClip.crop) kfFadeParts.push("Cropped");
    document.getElementById("clip-inspector").innerHTML = '<div class="detail-kv">'
      + '<div class="k">Clip</div><div class="v">' + esc(activeClip.name) + '</div>'
      + (activeClip.reelName ? '<div class="k">Resolve Reel</div><div class="v" style="color:#93C5FD;">' + esc(activeClip.reelName) + '</div>' : '')
      + '<div class="k">Timeline</div><div class="v">' + esc(activeClip.timecodeIn) + ' → ' + esc(activeClip.timecodeOut) + ' <span style="color:var(--muted)">(' + activeClip.startSec + 's–' + activeClip.endSec + 's)</span></div>'
      + '<div class="k">Source</div><div class="v">' + activeClip.sourceInSec + 's → ' + activeClip.sourceOutSec + 's · <span style="color:var(--ink-2)">' + esc(activeClip.sourcePath || "(caption)") + '</span></div>'
      + '<div class="k">Speed / Gain</div><div class="v">' + activeClip.speed + 'x · ' + activeClip.volumeDb + ' dB · ' + Math.round(activeClip.opacity * 100) + '% opacity</div>'
      + '<div class="k">Curves / Crop</div><div class="v" style="color:var(--ink-2);">' + esc(kfFadeParts.length ? kfFadeParts.join(" · ") : "Static") + '</div>'
      + '<div class="k">Native FX</div><div class="v" style="color:' + (activeClip.effects?.length ? '#FDBA74' : 'var(--muted)') + '">' + esc(fxStr) + '</div>'
      + (activeClip.text ? '<div class="k">Caption</div><div class="v">' + esc(activeClip.text) + '</div>' : '')
      + '</div>';
  }

  // Fidelity Doctor Sidebar
  const rep = d.report;
  document.getElementById("grade-pill").textContent = rep.sourceFormat.toUpperCase() + " → " + rep.targetFormat.toUpperCase();
  document.getElementById("score-box").innerHTML =
    renderScoreSvg(rep.score, rep.grade)
    + '<div><div style="font-weight:600;font-size:13px;color:var(--ink);">Fidelity Score ' + rep.score + '/100</div>'
    + '<div style="font-family:var(--mono);font-size:10.5px;color:var(--muted);margin-top:3px;">'
    + rep.summary.green + ' preserved · ' + rep.summary.yellow + ' marked · ' + rep.summary.red + ' critical</div></div>';

  document.getElementById("audit-list").innerHTML = rep.items.map((it) =>
    '<div class="audit-item"><span class="audit-dot ' + esc(it.level) + '"></span><div><div class="audit-ft">' + esc(it.feature) + '</div><div class="audit-msg">' + esc(it.message) + '</div></div></div>'
  ).join("");

  // Pre-Delivery Lint Sidebar
  const lintGrade = lint.errorCount > 0 ? "red" : lint.warningCount > 0 ? "yellow" : "green";
  const lintScore = Math.max(0, 100 - lint.errorCount * 25 - lint.warningCount * 8);
  document.getElementById("lint-summary-box").innerHTML =
    renderScoreSvg(lintScore, lintGrade)
    + '<div><div style="font-weight:600;font-size:13px;color:var(--ink);">'
    + (lint.errorCount === 0 && lint.warningCount === 0 ? "Pre-Delivery Clean" : lint.errorCount + " Error · " + lint.warningCount + " Warning")
    + '</div><div style="font-family:var(--mono);font-size:10.5px;color:var(--muted);margin-top:3px;">8 deterministic NLE delivery checks</div></div>';

  document.getElementById("lint-issue-list").innerHTML = (lint.issues && lint.issues.length > 0)
    ? lint.issues.map((iss) =>
        '<div class="audit-item clickable" data-jump-sec="' + (iss.timeSec ?? 0) + '"><span class="audit-dot ' + esc(iss.severity) + '"></span><div>'
        + '<div class="audit-ft">[' + esc(iss.ruleId) + '] ' + (iss.timecode ? '<span style="color:var(--accent);font-family:var(--mono);font-size:10.5px;">' + esc(iss.timecode) + '</span>' : '') + '</div>'
        + '<div class="audit-msg">' + esc(iss.message) + '</div>'
        + (iss.suggestion ? '<div class="audit-msg" style="color:var(--ink-2);">↳ ' + esc(iss.suggestion) + '</div>' : '')
        + '</div></div>'
      ).join("")
    : '<div class="audit-item"><span class="audit-dot green"></span><div><div class="audit-ft">Zero pre-delivery defects</div><div class="audit-msg">No flash gaps, same-track overlaps, source trim overflows, muted master tracks, or fast (>25 CPS) / flash (&lt;0.6s) captions detected.</div></div></div>';

  document.querySelectorAll("#lint-issue-list [data-jump-sec]").forEach((el) => {
    el.addEventListener("click", () => {
      STATE.playheadSec = Number(el.dataset.jumpSec) || 0;
      updatePlayheadDisplay();
    });
  });

  renderSubtitleTable();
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
  STATE.mutedTracks = {};
  STATE.soloTracks = {};
  STATE.hiddenTracks = {};
  syncEditableSubsFromData();
  renderInspector();
}

async function loadSample() {
  const targetFormat = document.getElementById("target-select").value;
  const res = await fetch("/api/sample?targetFormat=" + encodeURIComponent(targetFormat));
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Sample unavailable"); return; }
  STATE.rawContent = json.rawContent;
  STATE.fileName = json.fileName || "draft_content.json";
  STATE.data = json.inspected;
  STATE.selectedClip = null;
  STATE.mutedTracks = {};
  STATE.soloTracks = {};
  STATE.hiddenTracks = {};
  syncEditableSubsFromData();
  renderInspector();
}

// Toolbar & keyboard bindings
document.getElementById("zoom-slider").addEventListener("input", (e) => {
  STATE.zoomPct = Number(e.target.value) || 100;
  renderInspector();
});
document.getElementById("btn-zoom-in").addEventListener("click", () => {
  STATE.zoomPct = Math.min(400, STATE.zoomPct + 25);
  renderInspector();
});
document.getElementById("btn-zoom-out").addEventListener("click", () => {
  STATE.zoomPct = Math.max(25, STATE.zoomPct - 25);
  renderInspector();
});
document.getElementById("btn-zoom-fit").addEventListener("click", () => {
  STATE.zoomPct = 100;
  renderInspector();
});
document.getElementById("btn-lint-overlay").addEventListener("click", (e) => {
  STATE.showLintOverlay = !STATE.showLintOverlay;
  e.target.textContent = "Lint Overlay: " + (STATE.showLintOverlay ? "ON" : "OFF");
  e.target.classList.toggle("active-toggle", STATE.showLintOverlay);
  renderInspector();
});

window.addEventListener("keydown", (e) => {
  if (!STATE.data || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
  const step = 1 / (STATE.data.summary.fps || 30);
  if (e.key === "ArrowRight") {
    e.preventDefault();
    STATE.playheadSec += e.shiftKey ? step * 10 : step;
    updatePlayheadDisplay();
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    STATE.playheadSec -= e.shiftKey ? step * 10 : step;
    updatePlayheadDisplay();
  }
});

// Right sidebar tab switching
document.querySelectorAll(".side-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".side-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const isLint = btn.dataset.side === "lint";
    document.getElementById("side-fidelity").classList.toggle("hidden", isLint);
    document.getElementById("side-lint").classList.toggle("hidden", !isLint);
  });
});

// Editable subtitle table interactions
document.getElementById("subtitle-table-body").addEventListener("input", (e) => {
  const row = e.target.closest("tr[data-sub-idx]");
  if (!row) return;
  const idx = Number(row.dataset.subIdx);
  const field = e.target.dataset.field;
  if (!STATE.editableSubs[idx] || !field) return;
  STATE.editableSubs[idx][field] = field === "text" ? e.target.value : Number(e.target.value);
  if (field === "text") {
    // Update CPS pill live without losing focus
    const sub = STATE.editableSubs[idx];
    const dur = Math.max(0.01, (Number(sub.endSec) || 0) - (Number(sub.startSec) || 0));
    const chars = Array.from(String(sub.text || "").replace(/\s+/g, " ").trim()).length;
    const cps = chars / dur;
    const pill = row.querySelector(".cps-pill");
    if (pill) {
      pill.textContent = cps.toFixed(1) + " cps";
      pill.className = "cps-pill " + (cps > 25 || dur < 0.6 ? "bad" : cps > 20 ? "warn" : "ok");
    }
  }
});
document.getElementById("subtitle-table-body").addEventListener("click", (e) => {
  const del = e.target.closest("[data-del-sub]");
  if (!del) return;
  STATE.editableSubs.splice(Number(del.dataset.delSub), 1);
  document.getElementById("tab-sub-count").textContent = String(STATE.editableSubs.length);
  renderSubtitleTable();
});
document.getElementById("btn-add-sub").addEventListener("click", () => {
  const last = STATE.editableSubs[STATE.editableSubs.length - 1];
  const st = last ? Number(last.endSec) + 0.2 : 0;
  STATE.editableSubs.push({ id: "sub-new-" + Date.now(), startSec: st, endSec: st + 2.5, text: "New subtitle cue" });
  document.getElementById("tab-sub-count").textContent = String(STATE.editableSubs.length);
  renderSubtitleTable();
});
document.getElementById("btn-apply-subs").addEventListener("click", async () => {
  if (!STATE.rawContent) return;
  const targetFormat = document.getElementById("target-select").value;
  const res = await fetch("/api/update-subtitles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: STATE.rawContent,
      fileName: STATE.fileName,
      targetFormat,
      subtitles: STATE.editableSubs
    })
  });
  const json = await res.json();
  if (!res.ok) { alert(json.error || "Failed to update subtitles"); return; }
  STATE.rawContent = json.updatedContent;
  STATE.fileName = json.updatedFileName || STATE.fileName;
  STATE.data = json.inspected;
  syncEditableSubsFromData();
  renderInspector();
});

async function triggerExport(fmt) {
  if (!STATE.rawContent) return;
  if (fmt === "youtube" || fmt === "bilibili") {
    const fromClips = !STATE.data?.summary?.markerCount;
    const response = await fetch("/api/chapters", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: STATE.rawContent, fileName: STATE.fileName, format: fmt, fromClips })
    });
    const result = await response.json();
    if (!response.ok) { alert(result.error || "Chapter export failed"); return; }
    if (!result.chapters.length) { alert(result.warnings[0]); return; }
    if (!result.valid && !confirm(result.warnings.join("\\n") + "\\nDownload a draft anyway?")) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([result.text], { type: "text/plain;charset=utf-8" }));
    a.download = fmt + "-chapters.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  if (fmt === "markers-csv") {
    const res = await fetch("/api/markers-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: STATE.rawContent, fileName: STATE.fileName })
    });
    const json = await res.json();
    if (!res.ok) { alert(json.error || "Marker export failed"); return; }
    const blob = new Blob([json.csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (STATE.data?.summary?.name || "timeline").replace(/[^a-zA-Z0-9_-]+/g, "_") + "_markers.csv";
    a.click();
    return;
  }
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
}

document.querySelectorAll("[data-sub-export]").forEach((b) => {
  b.addEventListener("click", () => triggerExport(b.dataset.subExport));
});
document.getElementById("export-grid").addEventListener("click", (e) => {
  const btn = e.target.closest(".export-btn");
  if (btn) triggerExport(btn.dataset.fmt);
});

document.getElementById("target-select").addEventListener("change", () => {
  if (STATE.rawContent) inspectText(STATE.rawContent, STATE.fileName);
  else loadSample();
});
document.getElementById("btn-sample").addEventListener("click", loadSample);
document.getElementById("btn-open").addEventListener("click", () => document.getElementById("file-input").click());
document.getElementById("file-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await inspectText(await file.text(), file.name);
});

const dz = document.getElementById("drop-zone");
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", async (e) => {
  e.preventDefault();
  dz.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (!file) return;
  await inspectText(await file.text(), file.name);
});

document.querySelectorAll(".tab").forEach((t) => {
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    t.classList.add("active");
    const active = t.dataset.tab;
    document.getElementById("view-inspector").classList.toggle("hidden", active !== "inspector");
    document.getElementById("view-subtitles").classList.toggle("hidden", active !== "subtitles");
    document.getElementById("view-diff").classList.toggle("hidden", active !== "diff");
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
  iframe.style.height = "840px";
  iframe.style.border = "1px solid var(--border)";
  iframe.style.borderRadius = "7px";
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
  syncEditableSubsFromData();
  renderInspector();
}
</script>
</body>
</html>
`;
}

/** Start the local CutBridge Cinema Grading Suite Timeline Studio HTTP server. */
export async function startUiServer(opts?: UiServerOptions): Promise<RunningUiServer> {
  const host = opts?.host ?? "127.0.0.1";
  const requestedPort = opts?.port ?? 7878;
  const examplesDir = findBundledExamplesDir();

  let preloadedRaw: string | null = null;
  let preloadedFilename = "";
  let preloadedData: ReturnType<typeof serializeIrForUi> | null = null;
  if (opts?.preloadPath) {
    const { ir, resolvedFilePath } = readTimelineFile(opts.preloadPath);
    preloadedRaw = readFileSync(resolvedFilePath, "utf8");
    preloadedFilename = basename(resolvedFilePath);
    preloadedData = serializeIrForUi(ir, "fcpxml");
  }

  const server = createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? "/", `http://${host}:${requestedPort}`);
      const pathname = reqUrl.pathname;

      if (req.method === "GET" && pathname === "/api/health") {
        sendJson(res, 200, { ok: true, service: "cutbridge-ui", version: "0.6.0" });
        return;
      }

      if (req.method === "GET" && pathname === "/") {
        const html = buildUiHtml(preloadedData, preloadedRaw, preloadedFilename);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }

      if (req.method === "GET" && pathname === "/api/sample") {
        const targetFormat = (reqUrl.searchParams.get("targetFormat") ?? "fcpxml") as FormatAlias;
        if (preloadedRaw && preloadedData) {
          const ir = parseTimelineString(preloadedRaw, { filePath: preloadedFilename });
          sendJson(res, 200, {
            rawContent: preloadedRaw,
            fileName: preloadedFilename,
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

      if (req.method === "POST" && pathname === "/api/lint") {
        const body = await readJsonBody(req);
        const content = typeof body.content === "string" ? body.content : "";
        const fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        if (!content) {
          sendJson(res, 400, { error: "Missing timeline content" });
          return;
        }
        const ir = parseTimelineString(content, { filePath: fileName });
        sendJson(res, 200, lintTimeline(ir));
        return;
      }

      if (req.method === "POST" && pathname === "/api/update-subtitles") {
        const body = await readJsonBody(req);
        const content = typeof body.content === "string" ? body.content : "";
        const fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        const targetFormat = (typeof body.targetFormat === "string" ? body.targetFormat : "fcpxml") as FormatAlias;
        const rawSubs = Array.isArray(body.subtitles) ? body.subtitles : [];
        if (!content) {
          sendJson(res, 400, { error: "Missing timeline content" });
          return;
        }
        const ir = cloneTimelineIR(parseTimelineString(content, { filePath: fileName }));
        const newSubClips: TimelineClip[] = [];
        for (let i = 0; i < rawSubs.length; i++) {
          const item = rawSubs[i] as Record<string, unknown>;
          const startSec = Number(item?.startSec ?? 0);
          const endSec = Number(item?.endSec ?? startSec + 1);
          const text = typeof item?.text === "string" ? item.text.trim() : "";
          if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
            continue;
          }
          const tlIn = fromSeconds(Math.max(0, startSec), ir.fps);
          const tlOut = fromSeconds(endSec, ir.fps);
          newSubClips.push({
            id: typeof item?.id === "string" && item.id ? item.id : `sub-ed-${i + 1}`,
            name: text.split("\n")[0]!.slice(0, 40),
            sourceIn: zeroTime(ir.fps.num),
            sourceOut: subRational(tlOut, tlIn),
            timelineIn: tlIn,
            timelineOut: tlOut,
            speed: 1,
            volumeDb: 0,
            opacity: 1,
            enabled: true,
            text,
          });
        }

        ir.tracks = ir.tracks.filter((t) => t.kind !== "subtitle");
        if (newSubClips.length > 0) {
          ir.tracks.push({
            id: "t1",
            name: "T1 Subtitles",
            kind: "subtitle",
            index: 0,
            clips: newSubClips,
          });
        }

        const reserialized = serializeTimeline(ir, ir.sourceFormat);
        sendJson(res, 200, {
          updatedContent: reserialized.content,
          updatedFileName:
            ir.sourceFormat === "capcut" ? "draft_content.json" : `edited${reserialized.defaultExtension}`,
          inspected: serializeIrForUi(ir, targetFormat),
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/chapters") {
        const body = await readJsonBody(req);
        const ir = parseTimelineString(String(body.content ?? ""), { filePath: String(body.fileName ?? "") });
        sendJson(res, 200, exportChapters(ir, body.format === "bilibili" ? "bilibili" : "youtube", body.fromClips === true));
        return;
      }

      if (req.method === "POST" && pathname === "/api/transform") {
        const body = await readJsonBody(req);
        const content = typeof body.content === "string" ? body.content : "";
        const fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        const targetFormat = (typeof body.targetFormat === "string" ? body.targetFormat : "fcpxml") as FormatAlias;
        if (!content) {
          sendJson(res, 400, { error: "Missing timeline content" });
          return;
        }
        const ir = parseTimelineString(content, { filePath: fileName });
        const result = transformTimeline(ir, {
          targetFps: typeof body.targetFps === "string" ? body.targetFps : undefined,
          aspectRatio: typeof body.aspectRatio === "string" ? body.aspectRatio : undefined,
          reframeMode: body.reframeMode === "letterbox" ? "letterbox" : ("fill" as ReframeMode),
          rippleGaps: Boolean(body.rippleGaps),
        });
        const reserialized = serializeTimeline(result.ir, result.ir.sourceFormat);
        sendJson(res, 200, {
          changes: result.changes,
          stats: result.stats,
          updatedContent: reserialized.content,
          inspected: serializeIrForUi(result.ir, targetFormat),
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/markers-csv") {
        const body = await readJsonBody(req);
        const content = typeof body.content === "string" ? body.content : "";
        const fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        if (!content) {
          sendJson(res, 400, { error: "Missing timeline content" });
          return;
        }
        const ir = parseTimelineString(content, { filePath: fileName });
        sendJson(res, 200, { csv: serializeMarkersCsv(ir), count: ir.markers.length });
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
