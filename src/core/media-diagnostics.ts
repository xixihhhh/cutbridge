import { spawnSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { frameRateToNumber } from "./rational.js";
import type { MediaAsset, TimelineIR } from "./ir.js";

type Risk = "vfr" | "mixed-frame-rates" | "mixed-color-spaces" | "mixed-sample-rates";
export interface MediaEvidence {
  id: string;
  name: string;
  source: "timeline" | "ffprobe";
  probe: "read" | "not-requested" | "outside-project" | "unavailable" | "skipped";
  frameRates: number[];
  colorSpaces: string[];
  sampleRates: number[];
  vfr: "suspected" | "no-variation-observed" | "unknown";
  observedFrames: number;
}
export interface MediaDiagnostics {
  assets: MediaEvidence[];
  warnings: { code: Risk; message: string; assetIds: string[] }[];
}
interface Stream {
  index: number;
  codec_type: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  color_space?: string;
  color_primaries?: string;
  color_transfer?: string;
  sample_rate?: string;
  time_base?: string;
}
interface Probe {
  streams: Stream[];
  packets?: { stream_index: number; pts_time?: string }[];
}
function positive(value?: string) {
  const [n, d = 1] = (value ?? "").split("/").map(Number);
  return n && d && Number.isFinite(n / d) && n / d > 0 ? n / d : 0;
}
function probe(file: string): Probe | undefined {
  // Bound work per local file. Do not allow ffprobe to follow playlists or remote references.
  const p = spawnSync("ffprobe", [
    "-v", "error", "-protocol_whitelist", "file",
    "-format_whitelist", "mov,matroska,webm,avi,wav,mp3,flac,ogg,aac,mpeg,mpegts,mxf,aiff,caf",
    "-read_intervals", "%+#512", "-show_entries",
    "stream=index,codec_type,r_frame_rate,avg_frame_rate,time_base,color_space,color_primaries,color_transfer,sample_rate:packet=stream_index,pts_time",
    "-of", "json", "-i", file,
  ], { encoding: "utf8", timeout: 8000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (p.error || p.status !== 0) return;
  return JSON.parse(p.stdout) as Probe;
}

function mergeProbe(row: MediaEvidence, info: Probe) {
  const rates = new Set<number>(), colors = new Set<string>(), audio = new Set<number>();
  for (const str of info.streams) {
    if (str.codec_type === "audio") {
      const hz = positive(str.sample_rate);
      if (hz) audio.add(hz);
    }
    if (str.codec_type !== "video") continue;
    const avg = positive(str.avg_frame_rate), nominal = positive(str.r_frame_rate);
    if (avg || nominal) rates.add(avg || nominal);
    const color = [str.color_primaries, str.color_transfer, str.color_space]
      .map(x => !x || x === "unknown" || x === "unspecified" ? "?" : x).join("/");
    if (color !== "?/?/?") colors.add(color);
    // Sort presentation timestamps to avoid flagging B-frame decode order as variable cadence.
    const pts = (info.packets ?? []).filter(p => p.stream_index === str.index)
      .map(p => Number(p.pts_time)).filter(Number.isFinite).sort((a, b) => a - b);
    row.observedFrames += pts.length;
    const steps = pts.slice(1).map((t, i) => t - pts[i]!);
    const rounding = positive(str.time_base) + 0.000003;
    if ((steps.length >= 3 && Math.max(...steps) - Math.min(...steps) > rounding) ||
        (nominal && avg && Math.abs(nominal - avg) / nominal > 0.005))
      row.vfr = "suspected";
    else if (steps.length >= 3 && row.vfr === "unknown") row.vfr = "no-variation-observed";
  }
  if (rates.size) row.frameRates = [...rates];
  if (colors.size) row.colorSpaces = [...colors];
  if (audio.size) row.sampleRates = [...audio];
  row.source = "ffprobe";
  row.probe = "read";
}

export function diagnoseMedia(ir: Pick<TimelineIR, "assets">, options: {
  /** Probe regular files inside this directory. Without a root, use metadata only. */
  root?: string;
  external?: boolean;
} = {}): MediaDiagnostics {
  const cache = new Map<string, Probe | undefined>();
  const root = options.root && realpathSync(options.root);
  const assets = ir.assets.map((asset): MediaEvidence => {
    const row: MediaEvidence = {
      id: asset.id, name: asset.name, source: "timeline", probe: "not-requested",
      frameRates: asset.fps && asset.mediaType === "video" ? [frameRateToNumber(asset.fps)] : [],
      colorSpaces: asset.colorSpace ? [asset.colorSpace] : [],
      sampleRates: asset.sampleRate ? [asset.sampleRate] : [],
      vfr: asset.variableFrameRate ? "suspected" : "unknown", observedFrames: 0,
    };
    if (!root) return row;
    row.probe = "skipped";
    if (!asset.path || asset.mediaType === "image" || /^[a-z][\w+.-]+:|^[\\/]{2}/i.test(asset.path)) return row;
    try {
      const file = resolve(root, asset.path);
      const outside = (path: string) => {
        const rel = relative(root, path);
        return isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel);
      };
      if (!options.external && outside(file)) { row.probe = "outside-project"; return row; }
      row.probe = "unavailable";
      if (!lstatSync(file).isFile()) return row;
      const target = realpathSync(file);
      if (!options.external && outside(target)) { row.probe = "outside-project"; return row; }
      if (!cache.has(target)) {
        if (cache.size >= 256) { row.probe = "skipped"; return row; }
        cache.set(target, probe(target));
      }
      const info = cache.get(target);
      if (info?.streams?.length) mergeProbe(row, info);
    } catch { row.probe = "unavailable"; }
    return row;
  });
  const warnings: MediaDiagnostics["warnings"] = [];
  const warn = (code: Risk, message: string, rows: MediaEvidence[]) =>
    warnings.push({ code, message, assetIds: rows.map(a => a.id) });
  const variable = assets.filter(a => a.vfr === "suspected");
  if (variable.length) warn("vfr", "Possible variable frame rate. Check sync or make a constant-rate intermediate.", variable);
  const rates = assets.flatMap(a => a.frameRates);
  if (rates.some(r => Math.abs(r - rates[0]!) > 0.002))
    warn("mixed-frame-rates", "Source frame rates differ. Review motion cadence at cuts.", assets.filter(a => a.frameRates.length));
  const colors = assets.flatMap(a => a.colorSpaces);
  const colorVaries = [0, 1, 2].some(i =>
    new Set(colors.map(c => c.split("/")[i]).filter(x => x && x !== "?")).size > 1);
  if (colorVaries) warn("mixed-color-spaces", "Color tags differ. Check the input transforms and HDR mapping.", assets.filter(a => a.colorSpaces.length));
  if (new Set(assets.flatMap(a => a.sampleRates)).size > 1)
    warn("mixed-sample-rates", "Audio sample rates differ. Resample once and verify the result.", assets.filter(a => a.sampleRates.length));
  return { assets, warnings };
}

export function inspectMediaFile(path: string) {
  if (!/\.(mp4|mov|m4v|mkv|webm|avi|mxf|ts|wav|m4a|mp3|flac|ogg|aiff|caf|aac)$/i.test(path)) return;
  const name = basename(path);
  const asset: MediaAsset = { id: "media-1", path: name, name, mediaType: "video", duration: { value: 0, rate: 1 } };
  const mediaDiagnostics = diagnoseMedia({ assets: [asset] }, { root: dirname(resolve(path)) });
  if (mediaDiagnostics.assets[0]?.probe !== "read") throw new Error("Cannot inspect this file. Check the media and install ffprobe.");
  return { file: resolve(path), name, sourceFormat: "media", mediaDiagnostics };
}
