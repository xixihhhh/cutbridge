/**
 * Build the zero-upload, zero-dependency browser bundle `docs/assets/cutbridge-browser.js`.
 *
 * Uses esbuild (already in devDependencies) with pure-JS browser shims for the tiny
 * subset of `node:path`, `node:crypto`, `node:util`, and `./media-path.js` imports
 * used inside CutBridge's pure adapters and core modules.
 */
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const OUTFILE = join(ROOT, "docs", "assets", "cutbridge-browser.js");

const SHIM_PATH = `
export function basename(p, ext) {
  const norm = String(p ?? "").replace(/\\\\/g, "/").replace(/\\/+$/, "");
  const i = norm.lastIndexOf("/");
  let base = i >= 0 ? norm.slice(i + 1) : norm;
  if (ext && base.endsWith(ext)) base = base.slice(0, base.length - ext.length);
  return base;
}
export function extname(p) {
  const base = basename(p);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot) : "";
}
export function dirname(p) {
  const norm = String(p ?? "").replace(/\\\\/g, "/").replace(/\\/+$/, "");
  const i = norm.lastIndexOf("/");
  return i <= 0 ? (norm.startsWith("/") ? "/" : ".") : norm.slice(0, i);
}
export function join(...parts) {
  return parts.filter(Boolean).join("/").replace(/\\/+/, "/");
}
export function resolve(...parts) { return join(...parts); }
export const sep = "/";
export default { basename, extname, dirname, join, resolve, sep };
`;

// Minimal pure-JS synchronous SHA-256 (FIPS 180-4) + WebCrypto UUID v4 for browser dialogues/capcut
const SHIM_CRYPTO = `
const K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
function sha256Bytes(bytes) {
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 9 + 63) >> 6) << 6);
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ ((~e) & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d + t1) >>> 0; d=c; c=b; b=a; a=(t1 + t2) >>> 0;
    }
    h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0;
    h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
  }
  return [h0,h1,h2,h3,h4,h5,h6,h7].map(v => v.toString(16).padStart(8, "0")).join("");
}
export function createHash() {
  const chunks = [];
  return {
    update(data) {
      if (data instanceof Uint8Array) chunks.push(data);
      else chunks.push(new TextEncoder().encode(typeof data === "string" ? data : String(data)));
      return this;
    },
    digest() {
      let total = 0;
      for (const c of chunks) total += c.length;
      const merged = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { merged.set(c, off); off += c.length; }
      return sha256Bytes(merged);
    },
  };
}
export function randomUUID() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
export default { createHash, randomUUID };
`;

const SHIM_UTIL = `
export function isDeepStrictEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!isDeepStrictEqual(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof Date && b instanceof Date) return Object.is(a.getTime(), b.getTime());
  if (a instanceof RegExp && b instanceof RegExp) return a.source === b.source && a.flags === b.flags;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!isDeepStrictEqual(a[k], b[k])) return false;
  }
  return true;
}
export default { isDeepStrictEqual };
`;

const SHIM_MEDIA_PATH = `
export function missingLocalFile() { return false; }
`;

const sampleManifest = [
  {
    id: "fcp7-nest",
    relPath: "conformance/corpus/fcp7-nest.xml",
    fileName: "fcp7-nest.xml",
    format: "xmeml",
    titleEn: "FCP7 Nested Sequence",
    titleZh: "FCP7 XML 嵌套序列",
    badgeEn: "Nesting · Red → Green",
    badgeZh: "嵌套展平 · 红转绿",
    defaultTarget: "otio",
  },
  {
    id: "dual-overlap",
    relPath: "conformance/corpus/dual-overlap.shot-manifest.json",
    fileName: "dual-overlap.shot-manifest.json",
    format: "manifest",
    titleEn: "Bilingual Caption Overlap",
    titleZh: "中英双语字幕重叠",
    badgeEn: "Captions · S1/S2 Split",
    badgeZh: "字幕分轨 · S1/S2",
    defaultTarget: "otio",
  },
  {
    id: "speaker-overlap",
    relPath: "conformance/corpus/speaker-overlap.shot-manifest.json",
    fileName: "speaker-overlap.shot-manifest.json",
    format: "manifest",
    titleEn: "Multi-Speaker Overlap",
    titleZh: "多人对白交叠",
    badgeEn: "3 Speakers · S1/S2/S3",
    badgeZh: "3 说话人 · S1/S2/S3",
    defaultTarget: "otio",
  },
  {
    id: "mic-late",
    relPath: "conformance/corpus/mic-late.otio",
    fileName: "mic-late.otio",
    format: "otio",
    titleEn: "Mic +80ms Late",
    titleZh: "对白晚 80ms 音画偏移",
    badgeEn: "Sync · +3840 Samples",
    badgeZh: "同步 · +3840 采样",
    defaultTarget: "otio",
  },
  {
    id: "mic-swap",
    relPath: "conformance/corpus/mic-swap.otio",
    fileName: "mic-swap.otio",
    format: "otio",
    titleEn: "Wrong Mic (Cam B over A)",
    titleZh: "错麦（B 机覆 A 机）",
    badgeEn: "Sync · Swap Plan",
    badgeZh: "错麦 · 交换方案",
    defaultTarget: "otio",
  },
  {
    id: "same-stem",
    relPath: "conformance/corpus/same-stem.shot-manifest.json",
    fileName: "same-stem.shot-manifest.json",
    format: "manifest",
    titleEn: "Proxy vs Master Same Stem",
    titleZh: "代理与原片同名异后缀",
    badgeEn: "Relink · Score Disambig.",
    badgeZh: "回链 · 评分消歧",
    defaultTarget: "otio",
    suggestedCandidates: [
      {
        relativePath: "A/take.mov",
        bytes: 48200120,
        durationSec: 2.0,
        fps: 25,
        codec: "prores",
        resolution: "1920x1080",
      },
      {
        relativePath: "proxy/take.mp4",
        bytes: 2410080,
        durationSec: 2.0,
        fps: 25,
        codec: "h264",
        resolution: "1280x720",
      },
    ],
  },
  {
    id: "tail-dissolve",
    relPath: "conformance/corpus/tail-dissolve.otio",
    fileName: "tail-dissolve.otio",
    format: "otio",
    titleEn: "OTIO End Dissolve (59f)",
    titleZh: "OTIO 末尾叠化（59 帧）",
    badgeEn: "Handle · 50+9f",
    badgeZh: "余量 · 50+9 帧",
    defaultTarget: "fcpxml",
  },
  {
    id: "tail-gap",
    relPath: "conformance/corpus/tail-gap.otio",
    fileName: "tail-gap.otio",
    format: "otio",
    titleEn: "OTIO End Gap (67f)",
    titleZh: "OTIO 尾板留黑（67 帧）",
    badgeEn: "Gap · 50+17f",
    badgeZh: "留黑 · 50+17 帧",
    defaultTarget: "fcpxml",
  },
  {
    id: "capcut-sample",
    relPath: "examples/sample-capcut-draft/draft_content.json",
    fileName: "draft_content.json",
    format: "capcut",
    titleEn: "CapCut / Jianying Draft",
    titleZh: "剪映多轨样例草稿",
    badgeEn: "5 Tracks · 24s",
    badgeZh: "5 轨 · 24 秒",
    defaultTarget: "fcpxml",
  },
];

const builtInSamples = sampleManifest.map(({ relPath, ...rest }) => ({
  ...rest,
  content: readFileSync(join(ROOT, relPath), "utf8"),
}));

const browserShimPlugin = {
  name: "cutbridge-browser-shims",
  setup(b) {
    b.onResolve({ filter: /^node:path$/ }, () => ({ path: "node:path", namespace: "cb-shim" }));
    b.onResolve({ filter: /^node:crypto$/ }, () => ({ path: "node:crypto", namespace: "cb-shim" }));
    b.onResolve({ filter: /^node:util$/ }, () => ({ path: "node:util", namespace: "cb-shim" }));
    b.onResolve({ filter: /(?:^|\/)media-path(?:\.js|\.ts)?$/ }, () => ({
      path: "media-path",
      namespace: "cb-shim",
    }));
    b.onLoad({ filter: /^node:path$/, namespace: "cb-shim" }, () => ({ contents: SHIM_PATH, loader: "js" }));
    b.onLoad({ filter: /^node:crypto$/, namespace: "cb-shim" }, () => ({ contents: SHIM_CRYPTO, loader: "js" }));
    b.onLoad({ filter: /^node:util$/, namespace: "cb-shim" }, () => ({ contents: SHIM_UTIL, loader: "js" }));
    b.onLoad({ filter: /^media-path$/, namespace: "cb-shim" }, () => ({ contents: SHIM_MEDIA_PATH, loader: "js" }));
  },
};

await build({
  entryPoints: [join(ROOT, "src", "browser.ts")],
  bundle: true,
  format: "iife",
  globalName: "CutBridge",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  outfile: OUTFILE,
  define: {
    __CUTBRIDGE_BUILTIN_SAMPLES__: JSON.stringify(builtInSamples),
  },
  plugins: [browserShimPlugin],
  banner: {
    js: "/* CutBridge v0.9.0 Zero-Upload Browser Kernel — MIT License · 100% Local Execution */",
  },
});

const outCode = readFileSync(OUTFILE, "utf8");
if (/\bnode:(?:fs|path|crypto|util|child_process|os|url|http)\b/.test(outCode)) {
  throw new Error("Browser bundle still references a node:* built-in module!");
}
const kb = (statSync(OUTFILE).size / 1024).toFixed(1);
console.log(`Built ${OUTFILE} (${kb} KB, ${builtInSamples.length} embedded authentic samples, 0 Node builtins).`);
