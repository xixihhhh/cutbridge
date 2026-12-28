/**
 * Exact rational-frame timecode & arithmetic engine for NLE timelines.
 *
 * Uses BigInt numerator/denominator arithmetic internally so 23.976 (24000/1001),
 * 29.97 (30000/1001), 59.94 (60000/1001), 24, 25, 30, 50, and 60 fps calculations
 * never accumulate IEEE 754 floating-point drift across multi-hour timelines.
 */

export interface RationalTime {
  /** Integer tick count in units of `1 / rate` seconds. */
  value: number;
  /** Positive integer ticks per second (e.g. 30, 24000, 30000, 1_000_000). */
  rate: number;
}

export interface FrameRate {
  /** Numerator of frames per second (e.g. 24000, 30000, 30, 60). */
  num: number;
  /** Denominator of frames per second (e.g. 1001 or 1). */
  den: number;
  /** True for SMPTE Drop-Frame timecode (valid for 29.97 and 59.94 fps). */
  dropFrame?: boolean;
}

export const FPS_PRESETS: Record<string, FrameRate> = {
  "23.976": { num: 24000, den: 1001, dropFrame: false },
  "24": { num: 24, den: 1, dropFrame: false },
  "25": { num: 25, den: 1, dropFrame: false },
  "29.97": { num: 30000, den: 1001, dropFrame: true },
  "29.97ndf": { num: 30000, den: 1001, dropFrame: false },
  "30": { num: 30, den: 1, dropFrame: false },
  "50": { num: 50, den: 1, dropFrame: false },
  "59.94": { num: 60000, den: 1001, dropFrame: true },
  "59.94ndf": { num: 60000, den: 1001, dropFrame: false },
  "60": { num: 60, den: 1, dropFrame: false },
};

const MAX_SAFE_DEN = 10_000_000_000n;

function absBig(n: bigint): bigint {
  return n < 0n ? -n : n;
}

export function gcdBig(a: bigint, b: bigint): bigint {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

/** Normalize a rational time into reduced lowest terms with positive `rate`. */
export function simplifyRational(rt: RationalTime): RationalTime {
  if (!Number.isFinite(rt.value) || !Number.isFinite(rt.rate) || rt.rate === 0) {
    throw new Error(`Invalid RationalTime: ${JSON.stringify(rt)}`);
  }
  const sign = rt.rate < 0 ? -1n : 1n;
  let num = BigInt(Math.round(rt.value)) * sign;
  let den = BigInt(Math.round(Math.abs(rt.rate)));
  if (den === 0n) {
    throw new Error(`RationalTime rate cannot be 0`);
  }
  if (num === 0n) {
    return { value: 0, rate: Number(den <= MAX_SAFE_DEN ? den : 1n) };
  }
  const g = gcdBig(num, den);
  num /= g;
  den /= g;

  if (den > MAX_SAFE_DEN) {
    // Fallback to exact microsecond precision only if denominator exceeds 10^10
    const scaled = (num * 1_000_000n + (num >= 0n ? den / 2n : -(den / 2n))) / den;
    return simplifyRational({ value: Number(scaled), rate: 1_000_000 });
  }
  return { value: Number(num), rate: Number(den) };
}

export function rational(value: number, rate: number): RationalTime {
  return simplifyRational({ value, rate });
}

export function zeroTime(rate = 30): RationalTime {
  return { value: 0, rate };
}

/** Convert decimal fps (e.g. 23.976, 29.97, 30, 59.94, 60) into exact rational FrameRate. */
export function frameRateFromNumber(fps: number, dropFrame?: boolean): FrameRate {
  if (!Number.isFinite(fps) || fps <= 0) {
    return { num: 30, den: 1, dropFrame: false };
  }
  if (Math.abs(fps - 24000 / 1001) < 0.01) {
    return { num: 24000, den: 1001, dropFrame: false };
  }
  if (Math.abs(fps - 30000 / 1001) < 0.01) {
    return { num: 30000, den: 1001, dropFrame: dropFrame ?? true };
  }
  if (Math.abs(fps - 60000 / 1001) < 0.02) {
    return { num: 60000, den: 1001, dropFrame: dropFrame ?? true };
  }
  const rounded = Math.round(fps);
  if (Math.abs(fps - rounded) < 0.001) {
    return { num: rounded, den: 1, dropFrame: false };
  }
  const num = Math.round(fps * 1000);
  const g = Number(gcdBig(BigInt(num), 1000n));
  return { num: num / g, den: 1000 / g, dropFrame: false };
}

export function frameRateToNumber(fps: FrameRate): number {
  return fps.num / fps.den;
}

export function isNtscFrameRate(fps: FrameRate): boolean {
  return fps.den === 1001;
}

/** Duration of a single frame as a RationalTime (`den / num` seconds). */
export function frameDuration(fps: FrameRate): RationalTime {
  return simplifyRational({ value: fps.den, rate: fps.num });
}

/** Convert integer frame count at `fps` into exact RationalTime. */
export function fromFrames(frames: number, fps: FrameRate): RationalTime {
  const f = BigInt(Math.round(frames));
  const num = f * BigInt(fps.den);
  const den = BigInt(fps.num);
  const g = gcdBig(num, den);
  return { value: Number(num / g), rate: Number(den / g) };
}

/** Convert RationalTime to nearest integer frame count at `fps` using exact BigInt rounding. */
export function toFrames(rt: RationalTime, fps: FrameRate): number {
  const num = BigInt(Math.round(rt.value)) * BigInt(fps.num);
  const den = BigInt(Math.round(rt.rate)) * BigInt(fps.den);
  if (den === 0n) return 0;
  const half = den / 2n;
  const rounded = num >= 0n ? (num + half) / den : (num - half) / den;
  return Number(rounded);
}

/** Snap a RationalTime to the nearest exact frame boundary at `fps`. */
export function snapToFrame(rt: RationalTime, fps: FrameRate): RationalTime {
  return fromFrames(toFrames(rt, fps), fps);
}

/** Convert microseconds (CapCut / Jianying timebase = 1_000_000) to RationalTime. */
export function fromMicroseconds(us: number): RationalTime {
  return simplifyRational({ value: Math.round(us), rate: 1_000_000 });
}

/** Convert RationalTime to integer microseconds (CapCut / Jianying timebase). */
export function toMicroseconds(rt: RationalTime): number {
  const num = BigInt(Math.round(rt.value)) * 1_000_000n;
  const den = BigInt(Math.round(rt.rate));
  const half = den / 2n;
  return Number(num >= 0n ? (num + half) / den : (num - half) / den);
}

/** Convert floating-point seconds to RationalTime (millisecond or frame-snapped). */
export function fromSeconds(seconds: number, fps?: FrameRate): RationalTime {
  if (!Number.isFinite(seconds)) return zeroTime(fps?.num ?? 1000);
  if (fps) {
    const frames = Math.round(seconds * (fps.num / fps.den));
    return fromFrames(frames, fps);
  }
  return simplifyRational({ value: Math.round(seconds * 1_000_000), rate: 1_000_000 });
}

export function toSeconds(rt: RationalTime): number {
  return rt.value / rt.rate;
}

export function toMilliseconds(rt: RationalTime): number {
  return (rt.value * 1000) / rt.rate;
}

export function addRational(a: RationalTime, b: RationalTime): RationalTime {
  const aNum = BigInt(Math.round(a.value));
  const aDen = BigInt(Math.round(a.rate));
  const bNum = BigInt(Math.round(b.value));
  const bDen = BigInt(Math.round(b.rate));
  const g = gcdBig(aDen, bDen);
  const den = (aDen / g) * bDen;
  const num = aNum * (bDen / g) + bNum * (aDen / g);
  const g2 = gcdBig(num, den);
  const rNum = num / g2;
  const rDen = den / g2;
  if (rDen > MAX_SAFE_DEN) {
    const scaled = (rNum * 1_000_000n + (rNum >= 0n ? rDen / 2n : -(rDen / 2n))) / rDen;
    return simplifyRational({ value: Number(scaled), rate: 1_000_000 });
  }
  return { value: Number(rNum), rate: Number(rDen) };
}

export function subRational(a: RationalTime, b: RationalTime): RationalTime {
  return addRational(a, { value: -b.value, rate: b.rate });
}

export function mulRationalByRatio(rt: RationalTime, numFactor: number, denFactor: number): RationalTime {
  const num = BigInt(Math.round(rt.value)) * BigInt(Math.round(numFactor));
  const den = BigInt(Math.round(rt.rate)) * BigInt(Math.round(denFactor));
  const g = gcdBig(num, den);
  const rNum = num / g;
  const rDen = den / g;
  if (rDen > MAX_SAFE_DEN) {
    const scaled = (rNum * 1_000_000n + (rNum >= 0n ? rDen / 2n : -(rDen / 2n))) / rDen;
    return simplifyRational({ value: Number(scaled), rate: 1_000_000 });
  }
  return { value: Number(rNum), rate: Number(rDen) };
}

/** Scale a RationalTime by a positive float speed/factor accurately (milliprecision). */
export function scaleRational(rt: RationalTime, factor: number): RationalTime {
  if (!Number.isFinite(factor) || factor === 1) return simplifyRational(rt);
  const scaled = Math.round(factor * 10000);
  return mulRationalByRatio(rt, scaled, 10000);
}

/** Compare two RationalTimes: returns -1, 0, or 1. */
export function compareRational(a: RationalTime, b: RationalTime): -1 | 0 | 1 {
  const lhs = BigInt(Math.round(a.value)) * BigInt(Math.round(b.rate));
  const rhs = BigInt(Math.round(b.value)) * BigInt(Math.round(a.rate));
  if (lhs < rhs) return -1;
  if (lhs > rhs) return 1;
  return 0;
}

export function maxRational(a: RationalTime, b: RationalTime): RationalTime {
  return compareRational(a, b) >= 0 ? a : b;
}

export function minRational(a: RationalTime, b: RationalTime): RationalTime {
  return compareRational(a, b) <= 0 ? a : b;
}

/** Parse FCPXML rational time strings such as `"1001/30000s"`, `"12s"`, `"0s"`, or `"1.5s"`. */
export function parseFcpxmlTime(raw: string | undefined | null): RationalTime {
  if (!raw) return zeroTime(30);
  const s = raw.trim().replace(/s$/i, "");
  if (!s) return zeroTime(30);
  if (s.split("/").some(part => Math.abs(Number(part)) > Number.MAX_SAFE_INTEGER)) {
    throw new Error("Unsafe time value in FCPXML. Use a smaller numerator or denominator.");
  }
  if (s.includes("/")) {
    const [numStr, denStr] = s.split("/");
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return simplifyRational({ value: Math.round(num), rate: Math.round(den) });
    }
  }
  const sec = Number(s);
  if (!Number.isFinite(sec)) {
    throw new Error(`Cannot parse FCPXML time string: "${raw}"`);
  }
  if (Number.isInteger(sec)) {
    return { value: sec, rate: 1 };
  }
  return fromSeconds(sec);
}

/** Format RationalTime into an FCPXML rational time string (e.g. `"0s"`, `"3s"`, `"9009/30000s"`). */
export function formatFcpxmlTime(rt: RationalTime, snapFps?: FrameRate): string {
  const normalized = snapFps ? snapToFrame(rt, snapFps) : simplifyRational(rt);
  if (normalized.value === 0) return "0s";
  if (normalized.rate === 1) return `${normalized.value}s`;
  return `${normalized.value}/${normalized.rate}s`;
}

/** Parse an FCPXML frameDuration attribute (e.g. `"1001/30000s"`) into a FrameRate. */
export function frameRateFromFcpxmlDuration(frameDurStr: string): FrameRate {
  const dur = parseFcpxmlTime(frameDurStr);
  if (dur.value <= 0) return { num: 30, den: 1, dropFrame: false };
  const dropFrame = dur.value === 1001 && (dur.rate === 30000 || dur.rate === 60000);
  return { num: dur.rate, den: dur.value, dropFrame };
}

/** Format FrameRate as FCPXML `frameDuration` attribute (e.g. `"1001/30000s"` or `"1/30s"`). */
export function formatFcpxmlFrameDuration(fps: FrameRate): string {
  const fd = frameDuration(fps);
  return `${fd.value}/${fd.rate}s`;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, "0");
}

function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, "0");
}

/**
 * Format a RationalTime as SMPTE timecode (`HH:MM:SS:FF` for NDF, `HH:MM:SS;FF` for DF).
 * Implements the exact SMPTE 12M drop-frame formula for 29.97 and 59.94 fps.
 */
export function formatTimecode(rt: RationalTime, fps: FrameRate): string {
  const totalFrames = Math.max(0, toFrames(rt, fps));
  const nominalFps = Math.round(fps.num / fps.den);
  const useDf = Boolean(fps.dropFrame && fps.den === 1001 && (nominalFps === 30 || nominalFps === 60));

  if (useDf) {
    const dropFrames = nominalFps === 60 ? 4 : 2;
    const framesPerMin = nominalFps * 60 - dropFrames;
    const framesPer10Min = framesPerMin * 10 + dropFrames;

    const d = Math.floor(totalFrames / framesPer10Min);
    const m = totalFrames % framesPer10Min;

    let displayFrame = totalFrames;
    if (m >= dropFrames) {
      displayFrame += dropFrames * 9 * d + dropFrames * Math.floor((m - dropFrames) / framesPerMin);
    } else {
      displayFrame += dropFrames * 9 * d;
    }

    const ff = displayFrame % nominalFps;
    const totalSec = Math.floor(displayFrame / nominalFps);
    const ss = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const mm = totalMin % 60;
    const hh = Math.floor(totalMin / 60);
    return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)};${pad2(ff)}`;
  }

  const ff = totalFrames % nominalFps;
  const totalSec = Math.floor(totalFrames / nominalFps);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}:${pad2(ff)}`;
}

/**
 * Parse SMPTE timecode (`HH:MM:SS:FF` or `HH:MM:SS;FF`) into exact RationalTime at `fps`.
 * Exact inverse of `formatTimecode` for both NDF and Drop-Frame 29.97 / 59.94 fps.
 */
export function parseTimecode(tc: string, fps: FrameRate): RationalTime {
  const match = tc.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})([:;])(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid SMPTE timecode: "${tc}"`);
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = Number(match[3]);
  const sep = match[4];
  const ff = Number(match[5]);
  const nominalFps = Math.round(fps.num / fps.den);
  const isDf = sep === ";" || Boolean(fps.dropFrame && fps.den === 1001 && (nominalFps === 30 || nominalFps === 60));

  let totalFrames = ((hh * 3600 + mm * 60 + ss) * nominalFps) + ff;
  if (isDf && (nominalFps === 30 || nominalFps === 60)) {
    const dropFrames = nominalFps === 60 ? 4 : 2;
    const totalMinutes = hh * 60 + mm;
    const dropped = dropFrames * (totalMinutes - Math.floor(totalMinutes / 10));
    totalFrames -= dropped;
  }

  return fromFrames(Math.max(0, totalFrames), fps);
}

/** Format RationalTime as SRT timestamp (`HH:MM:SS,mmm`) or WebVTT timestamp (`HH:MM:SS.mmm`). */
export function formatSubtitleTime(rt: RationalTime, separator: "," | "." = ","): string {
  const totalMs = Math.max(0, Math.round(toMilliseconds(rt)));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}${separator}${pad3(ms)}`;
}

/** Parse SRT/WebVTT timestamp (`HH:MM:SS,mmm` or `MM:SS.mmm`) into RationalTime. */
export function parseSubtitleTime(raw: string): RationalTime {
  const s = raw.trim();
  const full = s.match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (full) {
    const ms = Number(full[4]!.padEnd(3, "0"));
    const totalMs = (Number(full[1]) * 3600 + Number(full[2]) * 60 + Number(full[3])) * 1000 + ms;
    return simplifyRational({ value: totalMs, rate: 1000 });
  }
  const short = s.match(/^(\d{1,2}):(\d{2})[,.](\d{1,3})$/);
  if (short) {
    const ms = Number(short[3]!.padEnd(3, "0"));
    const totalMs = (Number(short[1]) * 60 + Number(short[2])) * 1000 + ms;
    return simplifyRational({ value: totalMs, rate: 1000 });
  }
  throw new Error(`Invalid subtitle timestamp: "${raw}"`);
}

/** Format RationalTime as ASS timestamp (`H:MM:SS.cc`, centisecond precision). */
export function formatAssTime(rt: RationalTime): string {
  const totalCs = Math.max(0, Math.round(toMilliseconds(rt) / 10));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return `${hh}:${pad2(mm)}:${pad2(ss)}.${pad2(cs)}`;
}

/** Parse ASS timestamp (`H:MM:SS.cc`) into exact RationalTime (1/100s ticks). */
export function parseAssTime(raw: string): RationalTime {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})\.(\d{1,3})$/);
  if (!m) {
    throw new Error(`Invalid ASS timestamp: "${raw}"`);
  }
  const frac = m[4]!;
  const cs = frac.length === 3 ? Math.round(Number(frac) / 10) : Number(frac.padEnd(2, "0"));
  const totalCs = (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 100 + cs;
  return simplifyRational({ value: totalCs, rate: 100 });
}

/** Parse a user-provided FPS string (e.g. "29.97", "24", "24000/1001", "1001/24000s", "29.97ndf") into FrameRate. */
export function parseFrameRateString(input: string): FrameRate {
  const clean = input.trim().toLowerCase();
  if (clean === "23.98") return { ...FPS_PRESETS["23.976"]! };
  const preset = FPS_PRESETS[clean];
  if (preset) return { ...preset };
  // Support FCPXML rational frameDuration strings such as "1001/24000s", "1001/30000s", "1001/60000s", "1/24s"
  if (clean.endsWith("s") && clean.includes("/")) {
    const dur = parseFcpxmlTime(clean);
    if (dur.value > 0 && dur.rate > 0) {
      return frameRateFromFcpxmlDuration(clean);
    }
    throw new Error(`Invalid frame duration "${input}". Expected e.g. 1001/24000s, 1001/30000s, 1/24s.`);
  }
  if (clean.includes("/")) {
    const [nStr, dStr] = clean.split("/");
    const num = Number(nStr);
    const den = Number(dStr);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      return {
        num: Math.round(num),
        den: Math.round(den),
        dropFrame: den === 1001 && (num === 30000 || num === 60000),
      };
    }
  }
  const val = Number(clean.replace(/fps$/i, "").trim());
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error(`Invalid frame rate "${input}". Expected e.g. 23.976, 24, 25, 29.97, 30, 50, 59.94, 60.`);
  }
  return frameRateFromNumber(val);
}

/** Convert linear amplitude gain (e.g. 0.25, 1.0, 2.0) to decibels. */
export function gainToDb(gain: number): number {
  if (!Number.isFinite(gain) || gain <= 0) return -96;
  const db = 20 * Math.log10(gain);
  return Math.max(-96, Math.round(db * 100) / 100);
}

/** Convert decibels (e.g. -12, 0, +6) to linear amplitude gain. */
export function dbToGain(db: number): number {
  if (!Number.isFinite(db) || db <= -96) return 0;
  return Math.round(Math.pow(10, db / 20) * 10000) / 10000;
}
