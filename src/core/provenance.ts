/**
 * Shot Provenance & AI Compliance Verification (`src/core/provenance.ts`).
 *
 * Pure, zero-external-dependency provenance & compliance verifier shared across
 * CLI (`cutbridge verify-provenance`), MCP (`verify_provenance`), and the zero-upload
 * browser workbench (`docs/inspector.html`).
 *
 * Supports cross-verification of:
 *   - `clipforge.provenance.v1`
 *   - `nodereel.provenance.v1`
 *   - Generic C2PA-style provenance JSON (`active_manifest` / `manifests` / `assertions`)
 *
 * Audits:
 *   1. Timeline clip coverage (missing provenance for any media clip -> RED).
 *   2. Model license tier classification (`commercial-api` | `open-weights-apache2` |
 *      `open-weights-community` | `local-original` | `unknown`).
 *   3. SHA-256 digest integrity (canonical record digest, document digest, timeline digest,
 *      optional local file byte digest, malformed/conflicting hash detection -> RED).
 *   4. Platform AI disclosure compliance checklist (YouTube, TikTok, Douyin, Bilibili,
 *      Xiaohongshu, Instagram) with explicit red/yellow/green verdicts.
 */
import { createHash } from "node:crypto";
import { basename } from "node:path";
import { type TimelineClip, type TimelineIR, type TimelineTrack } from "./ir.js";
import { formatTimecode, toFrames } from "./rational.js";

export const PROVENANCE_REPORT_SCHEMA = "cutbridge.provenance-report.v1" as const;

export type ProvenanceSourceFormat =
  | "clipforge.provenance.v1"
  | "nodereel.provenance.v1"
  | "c2pa.json"
  | "unknown";

export type ProvenanceLicenseTier =
  | "commercial-api"
  | "open-weights-apache2"
  | "open-weights-community"
  | "local-original"
  | "unknown";

export type ProvenanceGrade = "green" | "yellow" | "red";

export interface NormalizedProvenanceRecord {
  recordId: string;
  clipId?: string;
  shotId?: string;
  assetId?: string;
  sourcePath?: string;
  title?: string;
  generator?: string;
  model?: string;
  provider?: string;
  rawLicense?: string;
  licenseTier: ProvenanceLicenseTier;
  aiGenerated: boolean;
  nonCommercial?: boolean;
  sha256?: string;
  declaredRecordSha256?: string;
  promptSha256?: string;
  disclosed?: boolean;
  disclosedPlatforms: string[];
  digitalSourceType?: string;
  rawRecord: Record<string, unknown>;
}

export interface ProvenanceFinding {
  severity: "red" | "yellow" | "info";
  code:
    | "missing-clip-provenance"
    | "orphan-provenance-record"
    | "malformed-sha256"
    | "record-digest-mismatch"
    | "document-digest-mismatch"
    | "timeline-digest-mismatch"
    | "media-sha256-mismatch"
    | "conflicting-digest"
    | "missing-media-sha256"
    | "unknown-license-high-risk"
    | "unknown-license-review"
    | "community-license-undisclosed"
    | "community-license-review"
    | "undisclosed-ai-content"
    | "partial-platform-disclosure"
    | "unverified-file-bytes";
  message: string;
  clipId?: string;
  trackName?: string;
  timecode?: string;
  expected?: string;
  actual?: string;
}

export interface ClipProvenanceVerdict {
  clipId: string;
  clipName: string;
  trackId: string;
  trackName: string;
  trackKind: string;
  sourcePath?: string;
  timecode: string;
  startFrame: number;
  endFrame: number;
  covered: boolean;
  status: ProvenanceGrade;
  recordId?: string;
  generator?: string;
  model?: string;
  licenseTier: ProvenanceLicenseTier;
  aiGenerated: boolean;
  disclosed: boolean | null;
  sha256?: string;
  digestStatus: "verified" | "tampered" | "malformed" | "unhashed" | "missing";
  issues: string[];
}

export interface PlatformDisclosureStatus {
  platform: string;
  displayName: string;
  requirement: string;
  required: boolean;
  disclosed: boolean;
  status: ProvenanceGrade;
}

export interface VerifyProvenanceOptions {
  /** Optional map of clip/source path (exact or basename) -> actual SHA-256 hex digest computed from local media bytes. */
  fileHashes?: Record<string, string>;
  /** Optional raw timeline content string used to verify `timeline_sha256` when declared. */
  rawTimelineContent?: string;
  /** Target platforms to evaluate in the AI disclosure checklist (default: youtube, tiktok, douyin, bilibili, xiaohongshu). */
  platforms?: string[];
  /** Include audio/voiceover/bgm clips in media coverage check (default: true; set false to audit video/overlay only). */
  includeAudioTracks?: boolean;
}

export interface ProvenanceVerificationReport {
  schema: typeof PROVENANCE_REPORT_SCHEMA;
  detectedFormat: ProvenanceSourceFormat;
  timelineName: string;
  grade: ProvenanceGrade;
  score: number;
  passed: boolean;
  coverage: {
    totalMediaClips: number;
    coveredClips: number;
    missingClips: number;
    coveragePct: number;
    orphanRecords: number;
  };
  licenseSummary: Record<ProvenanceLicenseTier, number>;
  integrity: {
    documentDigestChecked: boolean;
    documentDigestValid: boolean | null;
    timelineDigestChecked: boolean;
    timelineDigestValid: boolean | null;
    recordDigestsChecked: number;
    recordDigestsFailed: number;
    fileHashesChecked: number;
    fileHashesFailed: number;
    malformedDigests: number;
    tamperDetected: boolean;
  };
  disclosure: {
    aiClipCount: number;
    aiDisclosureRequired: boolean;
    overallDeclared: boolean | null;
    undisclosedAiClips: number;
    platforms: PlatformDisclosureStatus[];
  };
  clips: ClipProvenanceVerdict[];
  findings: ProvenanceFinding[];
  summary: {
    red: number;
    yellow: number;
    info: number;
  };
}

const DEFAULT_PLATFORMS = ["youtube", "tiktok", "douyin", "bilibili", "xiaohongshu"];

const PLATFORM_META: Record<string, { displayName: string; requirement: string }> = {
  youtube: {
    displayName: "YouTube",
    requirement: "Altered or synthetic content disclosure toggle required for realistic AI media",
  },
  tiktok: {
    displayName: "TikTok",
    requirement: "AIGC content label + C2PA metadata retention required",
  },
  douyin: {
    displayName: "Douyin (抖音)",
    requirement: "Explicit AI-generated watermark / declaration tag required (人工智能生成内容标识)",
  },
  bilibili: {
    displayName: "Bilibili (B站)",
    requirement: "AI creative declaration tag required for synthetic video/audio",
  },
  xiaohongshu: {
    displayName: "Xiaohongshu (小红书)",
    requirement: "Explicit AI synthesis disclosure label required",
  },
  instagram: {
    displayName: "Instagram / Meta",
    requirement: "AI info label required for photorealistic synthetic video/audio",
  },
};

const SHA256_RE = /^[a-f0-9]{64}$/;

function asRec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function cleanSha256(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().toLowerCase().replace(/^sha256:/, "");
  return trimmed || undefined;
}

export function isValidSha256(raw: string | undefined): boolean {
  return Boolean(raw && SHA256_RE.test(raw));
}

/** Recursively sort object keys to produce deterministic canonical JSON for SHA-256 hashing. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

/** Compute SHA-256 hex digest of a UTF-8 string (works synchronously in both Node and browser). */
export function sha256Text(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

const RECORD_DIGEST_EXCLUDED_KEYS = new Set([
  "record_sha256",
  "recordSha256",
  "recordHash",
  "record_hash",
  "signature",
]);

const DOC_DIGEST_EXCLUDED_KEYS = new Set([
  "document_sha256",
  "documentSha256",
  "manifest_sha256",
  "manifestSha256",
  "bundle_sha256",
  "bundleSha256",
  "signature",
]);

/** Compute deterministic SHA-256 digest of a single provenance record (excluding self-digest fields). */
export function computeProvenanceRecordDigest(record: Record<string, unknown>): string {
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (!RECORD_DIGEST_EXCLUDED_KEYS.has(k) && v !== undefined) {
      payload[k] = v;
    }
  }
  return sha256Text(canonicalJson(payload));
}

/** Compute deterministic SHA-256 digest of a provenance document (excluding top-level self-digest fields). */
export function computeProvenanceDocumentDigest(doc: Record<string, unknown>): string {
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (!DOC_DIGEST_EXCLUDED_KEYS.has(k) && v !== undefined) {
      payload[k] = v;
    }
  }
  return sha256Text(canonicalJson(payload));
}

/** Classify raw license tier / SPDX / model policy string into one of 5 canonical tiers. */
export function normalizeLicenseTier(
  rawTier?: unknown,
  rawLicense?: unknown,
  digitalSourceType?: string
): ProvenanceLicenseTier {
  const dst = (digitalSourceType ?? "").toLowerCase();
  const candidates = [rawTier, rawLicense]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());

  for (const token of candidates) {
    if (
      token === "commercial-api" ||
      token === "commercial_api" ||
      token === "commercial" ||
      token === "paid-api" ||
      token === "proprietary-commercial" ||
      token === "enterprise-api"
    ) {
      return "commercial-api";
    }
    if (
      token === "open-weights-apache2" ||
      token === "open_weights_apache2" ||
      token === "apache-2.0" ||
      token === "apache2" ||
      token === "mit" ||
      token === "bsd-3-clause" ||
      token === "bsd-2-clause" ||
      token === "cc0-1.0" ||
      token.includes("apache-2.0") ||
      token.includes("apache 2.0") ||
      token.includes("apache2") ||
      /\bmit\b/.test(token)
    ) {
      return "open-weights-apache2";
    }
    if (
      token === "open-weights-community" ||
      token === "open_weights_community" ||
      token === "community" ||
      token === "non-commercial" ||
      token === "noncommercial" ||
      token === "cc-by-nc" ||
      token === "cc-by-nc-4.0" ||
      token === "flux-dev-non-commercial" ||
      token === "research-only" ||
      token.includes("community") ||
      token.includes("non-commercial") ||
      token.includes("noncommercial") ||
      token.includes("nc-") ||
      token.endsWith("-nc")
    ) {
      return "open-weights-community";
    }
    if (
      token === "local-original" ||
      token === "local_original" ||
      token === "original" ||
      token === "camera" ||
      token === "camera-original" ||
      token === "human-recorded" ||
      token === "digitalcapture" ||
      token === "self-shot"
    ) {
      return "local-original";
    }
    if (token === "unknown") {
      return "unknown";
    }
  }

  if (dst.includes("digitalcapture") || dst.includes("positivefilm") || dst.includes("negativefilm")) {
    return "local-original";
  }
  return "unknown";
}

function detectAiFromDigitalSourceType(dst?: string): boolean | undefined {
  if (!dst) return undefined;
  const lower = dst.toLowerCase();
  if (
    lower.includes("trainedalgorithmicmedia") ||
    lower.includes("algorithmicmedia") ||
    lower.includes("compositewithtrainedalgorithmicmedia") ||
    lower.includes("synthetic")
  ) {
    return true;
  }
  if (lower.includes("digitalcapture")) return false;
  return undefined;
}

function normalizePlatformList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());
}

interface ParsedProvenanceDoc {
  format: ProvenanceSourceFormat;
  rawDoc: Record<string, unknown>;
  declaredDocumentSha256?: string;
  declaredTimelineSha256?: string;
  overallDeclared: boolean | null;
  overallAiGenerated: boolean | null;
  declaredPlatforms: string[];
  records: NormalizedProvenanceRecord[];
}

function parseSingleRecord(
  rec: Record<string, unknown>,
  idx: number,
  defaults: {
    overallDeclared: boolean | null;
    declaredPlatforms: string[];
  }
): NormalizedProvenanceRecord {
  const clipId =
    typeof rec.clip_id === "string"
      ? rec.clip_id.trim()
      : typeof rec.clipId === "string"
        ? rec.clipId.trim()
        : undefined;
  const shotId =
    typeof rec.shot_id === "string"
      ? rec.shot_id.trim()
      : typeof rec.shotId === "string"
        ? rec.shotId.trim()
        : typeof rec.id === "string"
          ? rec.id.trim()
          : undefined;
  const assetId =
    typeof rec.asset_id === "string"
      ? rec.asset_id.trim()
      : typeof rec.assetId === "string"
        ? rec.assetId.trim()
        : undefined;
  const sourcePath =
    typeof rec.source_uri === "string"
      ? rec.source_uri.trim()
      : typeof rec.sourcePath === "string"
        ? rec.sourcePath.trim()
        : typeof rec.path === "string"
          ? rec.path.trim()
          : typeof rec.uri === "string"
            ? rec.uri.trim()
            : typeof rec.file === "string"
              ? rec.file.trim()
              : undefined;

  const digitalSourceType =
    typeof rec.digitalSourceType === "string"
      ? rec.digitalSourceType
      : typeof rec.digital_source_type === "string"
        ? rec.digital_source_type
        : undefined;

  const licenseTier = normalizeLicenseTier(
    rec.license_tier ?? rec.licenseTier,
    rec.license ?? rec.model_license,
    digitalSourceType
  );

  const dstAi = detectAiFromDigitalSourceType(digitalSourceType);
  const explicitAi =
    typeof rec.ai_generated === "boolean"
      ? rec.ai_generated
      : typeof rec.aiGenerated === "boolean"
        ? rec.aiGenerated
        : undefined;
  const aiGenerated =
    explicitAi !== undefined
      ? explicitAi
      : dstAi !== undefined
        ? dstAi
        : licenseTier !== "local-original";

  const aiDiscObj = asRec(rec.aiDisclosure) ?? asRec(rec.disclosure);
  const disclosed =
    typeof rec.disclosed === "boolean"
      ? rec.disclosed
      : typeof aiDiscObj?.disclosed === "boolean"
        ? aiDiscObj.disclosed
        : typeof aiDiscObj?.declared === "boolean"
          ? aiDiscObj.declared
          : defaults.overallDeclared !== null
            ? defaults.overallDeclared
            : undefined;

  const disclosedPlatforms = Array.from(
    new Set([
      ...defaults.declaredPlatforms,
      ...normalizePlatformList(rec.platforms),
      ...normalizePlatformList(aiDiscObj?.platforms),
    ])
  );

  const sha256 = cleanSha256(
    rec.sha256 ?? rec.media_sha256 ?? rec.mediaSha256 ?? rec.digest ?? rec.file_sha256
  );
  const declaredRecordSha256 = cleanSha256(
    rec.record_sha256 ?? rec.recordSha256 ?? rec.recordHash ?? rec.record_hash
  );
  const promptSha256 = cleanSha256(rec.prompt_sha256 ?? rec.promptSha256);

  return {
    recordId: clipId || shotId || assetId || `record-${idx + 1}`,
    clipId: clipId || shotId,
    shotId,
    assetId,
    sourcePath,
    title: typeof rec.title === "string" ? rec.title : typeof rec.name === "string" ? rec.name : undefined,
    generator:
      typeof rec.generator === "string"
        ? rec.generator
        : typeof rec.node_type === "string"
          ? rec.node_type
          : typeof rec.softwareAgent === "string"
            ? rec.softwareAgent
            : undefined,
    model:
      typeof rec.model === "string"
        ? rec.model
        : typeof rec.model_id === "string"
          ? rec.model_id
          : typeof rec.modelId === "string"
            ? rec.modelId
            : undefined,
    provider: typeof rec.provider === "string" ? rec.provider : undefined,
    rawLicense:
      typeof rec.license === "string"
        ? rec.license
        : typeof rec.license_tier === "string"
          ? rec.license_tier
          : typeof rec.licenseTier === "string"
            ? rec.licenseTier
            : undefined,
    licenseTier,
    aiGenerated,
    nonCommercial:
      rec.non_commercial === true ||
      rec.nonCommercial === true ||
      licenseTier === "open-weights-community",
    sha256,
    declaredRecordSha256,
    promptSha256,
    disclosed,
    disclosedPlatforms,
    digitalSourceType,
    rawRecord: rec,
  };
}

function parseC2paDocument(obj: Record<string, unknown>): ParsedProvenanceDoc {
  const disclosureObj = asRec(obj.disclosure);
  const overallDeclared =
    typeof disclosureObj?.declared === "boolean"
      ? disclosureObj.declared
      : typeof disclosureObj?.disclosed === "boolean"
        ? disclosureObj.disclosed
        : null;
  const declaredPlatforms = normalizePlatformList(disclosureObj?.platforms);

  const records: NormalizedProvenanceRecord[] = [];
  const manifestsMap = asRec(obj.manifests);

  const parseManifestEntry = (key: string, entry: Record<string, unknown>, idx: number) => {
    const assertions = Array.isArray(entry.assertions)
      ? entry.assertions.map(asRec).filter((a): a is Record<string, unknown> => a !== null)
      : [];

    let digitalSourceType: string | undefined;
    let softwareAgent: string | undefined;
    let hashVal: string | undefined;
    let licenseRaw: unknown;
    let disclosedVal: boolean | undefined;
    let platforms: string[] = [...declaredPlatforms];

    for (const a of assertions) {
      const label = String(a.label ?? "").toLowerCase();
      const data = asRec(a.data) ?? {};
      if (label.includes("actions")) {
        const actions = Array.isArray(data.actions)
          ? data.actions.map(asRec).filter((x): x is Record<string, unknown> => x !== null)
          : [];
        for (const act of actions) {
          if (typeof act.digitalSourceType === "string") digitalSourceType = act.digitalSourceType;
          if (typeof act.softwareAgent === "string") softwareAgent = act.softwareAgent;
          else if (asRec(act.softwareAgent)?.name) softwareAgent = String(asRec(act.softwareAgent)!.name);
        }
      } else if (label.includes("hash")) {
        hashVal = cleanSha256(data.hash ?? data.sha256 ?? data.digest);
      } else if (label.includes("license") || label.includes("creativework") || label.includes("training")) {
        licenseRaw = data.license_tier ?? data.licenseTier ?? data.license ?? licenseRaw;
        if (typeof data.disclosed === "boolean") disclosedVal = data.disclosed;
        if (typeof data.declared === "boolean") disclosedVal = data.declared;
        platforms = Array.from(new Set([...platforms, ...normalizePlatformList(data.platforms)]));
      } else if (label.includes("disclosure")) {
        if (typeof data.disclosed === "boolean") disclosedVal = data.disclosed;
        if (typeof data.declared === "boolean") disclosedVal = data.declared;
        platforms = Array.from(new Set([...platforms, ...normalizePlatformList(data.platforms)]));
      }
    }

    const licenseTier = normalizeLicenseTier(
      entry.license_tier ?? entry.licenseTier ?? licenseRaw,
      entry.license ?? softwareAgent,
      digitalSourceType
    );
    const dstAi = detectAiFromDigitalSourceType(digitalSourceType);
    const aiGenerated =
      typeof entry.ai_generated === "boolean"
        ? entry.ai_generated
        : dstAi !== undefined
          ? dstAi
          : licenseTier !== "local-original";

    const clipId =
      typeof entry.clip_id === "string"
        ? entry.clip_id
        : typeof entry.clipId === "string"
          ? entry.clipId
          : typeof entry.shot_id === "string"
            ? entry.shot_id
            : typeof entry.instance_id === "string"
              ? entry.instance_id
              : undefined;

    const sourcePath =
      typeof entry.source_uri === "string"
        ? entry.source_uri
        : typeof entry.sourcePath === "string"
          ? entry.sourcePath
          : typeof entry.title === "string"
            ? entry.title
            : undefined;

    records.push({
      recordId: clipId || key || `c2pa-${idx + 1}`,
      clipId,
      shotId: clipId,
      sourcePath,
      title: typeof entry.title === "string" ? entry.title : key,
      generator:
        typeof entry.claim_generator === "string"
          ? entry.claim_generator
          : softwareAgent,
      model: softwareAgent,
      licenseTier,
      aiGenerated,
      nonCommercial: licenseTier === "open-weights-community",
      sha256: hashVal ?? cleanSha256(entry.sha256 ?? entry.digest),
      declaredRecordSha256: cleanSha256(entry.record_sha256 ?? entry.recordSha256),
      disclosed:
        disclosedVal !== undefined
          ? disclosedVal
          : overallDeclared !== null
            ? overallDeclared
            : undefined,
      disclosedPlatforms: platforms,
      digitalSourceType,
      rawRecord: entry,
    });
  };

  if (manifestsMap) {
    let idx = 0;
    for (const [key, val] of Object.entries(manifestsMap)) {
      const entry = asRec(val);
      if (entry) parseManifestEntry(key, entry, idx++);
    }
  } else if (Array.isArray(obj.assertions)) {
    parseManifestEntry(String(obj.instance_id ?? obj.title ?? "active"), obj, 0);
  } else if (Array.isArray(obj.claims)) {
    obj.claims.forEach((c, i) => {
      const entry = asRec(c);
      if (entry) parseManifestEntry(`claim-${i + 1}`, entry, i);
    });
  }

  return {
    format: "c2pa.json",
    rawDoc: obj,
    declaredDocumentSha256: cleanSha256(obj.document_sha256 ?? obj.manifest_sha256),
    declaredTimelineSha256: cleanSha256(obj.timeline_sha256),
    overallDeclared,
    overallAiGenerated:
      typeof disclosureObj?.ai_generated === "boolean" ? disclosureObj.ai_generated : null,
    declaredPlatforms,
    records,
  };
}

/** Parse `clipforge.provenance.v1`, `nodereel.provenance.v1`, or generic C2PA provenance JSON. */
export function parseProvenanceDocument(input: string | Record<string, unknown>): ParsedProvenanceDoc {
  const obj = typeof input === "string" ? asRec(JSON.parse(input)) : asRec(input);
  if (!obj) {
    throw new Error("Provenance input must be a valid JSON object.");
  }

  const schemaStr = typeof obj.schema === "string" ? obj.schema.trim() : "";

  if (
    schemaStr.startsWith("c2pa") ||
    typeof obj.active_manifest === "string" ||
    asRec(obj.manifests) !== null ||
    Array.isArray(obj.assertions) ||
    Array.isArray(obj.claims)
  ) {
    return parseC2paDocument(obj);
  }

  let format: ProvenanceSourceFormat = "unknown";
  if (schemaStr === "clipforge.provenance.v1") format = "clipforge.provenance.v1";
  else if (schemaStr === "nodereel.provenance.v1") format = "nodereel.provenance.v1";
  else if (Array.isArray(obj.shots)) format = "clipforge.provenance.v1";
  else if (Array.isArray(obj.assets) || Array.isArray(obj.nodes)) format = "nodereel.provenance.v1";

  const disclosureObj = asRec(obj.disclosure) ?? asRec(obj.ai_disclosure) ?? asRec(obj.aiDisclosure);
  const overallDeclared =
    typeof disclosureObj?.declared === "boolean"
      ? disclosureObj.declared
      : typeof disclosureObj?.disclosed === "boolean"
        ? disclosureObj.disclosed
        : typeof obj.disclosed === "boolean"
          ? obj.disclosed
          : null;
  const overallAiGenerated =
    typeof disclosureObj?.ai_generated === "boolean"
      ? disclosureObj.ai_generated
      : typeof disclosureObj?.aiGenerated === "boolean"
        ? disclosureObj.aiGenerated
        : null;
  const declaredPlatforms = normalizePlatformList(
    disclosureObj?.platforms ?? obj.platforms
  );

  const rawEntries: Record<string, unknown>[] = [];
  for (const key of ["shots", "assets", "clips", "records", "nodes", "entries"]) {
    const arr = obj[key];
    if (Array.isArray(arr)) {
      for (const item of arr) {
        const rec = asRec(item);
        if (rec) rawEntries.push(rec);
      }
    }
  }

  const records = rawEntries.map((rec, i) =>
    parseSingleRecord(rec, i, { overallDeclared, declaredPlatforms })
  );

  return {
    format,
    rawDoc: obj,
    declaredDocumentSha256: cleanSha256(
      obj.document_sha256 ??
        obj.documentSha256 ??
        obj.manifest_sha256 ??
        obj.manifestSha256 ??
        obj.bundle_sha256
    ),
    declaredTimelineSha256: cleanSha256(obj.timeline_sha256 ?? obj.timelineSha256),
    overallDeclared,
    overallAiGenerated,
    declaredPlatforms,
    records,
  };
}

function normPathKey(p?: string): string {
  if (!p) return "";
  return p.trim().replace(/\\/g, "/").replace(/^file:\/\//i, "").toLowerCase();
}

function matchRecordForClip(
  clip: TimelineClip,
  records: NormalizedProvenanceRecord[]
): NormalizedProvenanceRecord | undefined {
  // 1. Exact clipId / shotId match
  for (const r of records) {
    if (r.clipId && r.clipId === clip.id) return r;
    if (r.shotId && r.shotId === clip.id) return r;
  }
  // 2. Exact assetId match
  if (clip.assetId) {
    for (const r of records) {
      if (r.assetId && r.assetId === clip.assetId) return r;
    }
  }
  // 3. Exact normalized sourcePath match
  const clipPath = normPathKey(clip.sourcePath);
  if (clipPath) {
    for (const r of records) {
      if (r.sourcePath && normPathKey(r.sourcePath) === clipPath) return r;
    }
    // 4. Basename match
    const clipBase = basename(clipPath);
    for (const r of records) {
      if (r.sourcePath && basename(normPathKey(r.sourcePath)) === clipBase) return r;
    }
  }
  // 5. Title/name fallback match
  const clipName = clip.name.trim().toLowerCase();
  for (const r of records) {
    if (r.title && r.title.trim().toLowerCase() === clipName) return r;
  }
  return undefined;
}

function lookupFileHash(
  fileHashes: Record<string, string> | undefined,
  clip: TimelineClip,
  record: NormalizedProvenanceRecord
): string | undefined {
  if (!fileHashes) return undefined;
  const candidates = [
    clip.id,
    clip.sourcePath,
    clip.sourcePath ? basename(clip.sourcePath.replace(/\\/g, "/")) : undefined,
    record.sourcePath,
    record.sourcePath ? basename(record.sourcePath.replace(/\\/g, "/")) : undefined,
  ].filter((x): x is string => Boolean(x));

  for (const key of candidates) {
    if (typeof fileHashes[key] === "string") {
      return cleanSha256(fileHashes[key]);
    }
  }
  // Case-insensitive path lookup fallback
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(fileHashes)) {
    lowerMap.set(normPathKey(k), v);
    lowerMap.set(basename(normPathKey(k)), v);
  }
  for (const key of candidates) {
    const found = lowerMap.get(normPathKey(key)) ?? lowerMap.get(basename(normPathKey(key)));
    if (found) return cleanSha256(found);
  }
  return undefined;
}

/**
 * Cross-verify a timeline IR against a provenance manifest (`clipforge.provenance.v1`,
 * `nodereel.provenance.v1`, or C2PA-style JSON) and return a red/yellow/green compliance verdict.
 */
export function verifyProvenance(
  ir: TimelineIR,
  provenanceInput: string | Record<string, unknown>,
  opts?: VerifyProvenanceOptions
): ProvenanceVerificationReport {
  const parsed = parseProvenanceDocument(provenanceInput);
  const findings: ProvenanceFinding[] = [];
  const includeAudio = opts?.includeAudioTracks !== false;
  const targetPlatforms =
    opts?.platforms && opts.platforms.length > 0
      ? opts.platforms.map((p) => p.trim().toLowerCase()).filter(Boolean)
      : DEFAULT_PLATFORMS;

  // 1. Document-level & Timeline-level digest checks
  let documentDigestChecked = false;
  let documentDigestValid: boolean | null = null;
  let timelineDigestChecked = false;
  let timelineDigestValid: boolean | null = null;
  let malformedDigests = 0;
  let tamperDetected = false;

  if (parsed.declaredDocumentSha256 !== undefined) {
    documentDigestChecked = true;
    if (!isValidSha256(parsed.declaredDocumentSha256)) {
      documentDigestValid = false;
      malformedDigests++;
      tamperDetected = true;
      findings.push({
        severity: "red",
        code: "malformed-sha256",
        message: `Top-level provenance document SHA-256 "${parsed.declaredDocumentSha256}" is not a valid 64-char hex digest.`,
      });
    } else {
      const actualDocHash = computeProvenanceDocumentDigest(parsed.rawDoc);
      documentDigestValid = actualDocHash === parsed.declaredDocumentSha256;
      if (!documentDigestValid) {
        tamperDetected = true;
        findings.push({
          severity: "red",
          code: "document-digest-mismatch",
          message: "Provenance document SHA-256 mismatch — document payload has been tampered with or modified after signing.",
          expected: parsed.declaredDocumentSha256,
          actual: actualDocHash,
        });
      }
    }
  }

  if (parsed.declaredTimelineSha256 !== undefined) {
    if (!isValidSha256(parsed.declaredTimelineSha256)) {
      timelineDigestChecked = true;
      timelineDigestValid = false;
      malformedDigests++;
      tamperDetected = true;
      findings.push({
        severity: "red",
        code: "malformed-sha256",
        message: `Declared timeline_sha256 "${parsed.declaredTimelineSha256}" is not a valid 64-char hex digest.`,
      });
    } else if (typeof opts?.rawTimelineContent === "string") {
      timelineDigestChecked = true;
      const actualTlHash = sha256Text(opts.rawTimelineContent);
      timelineDigestValid = actualTlHash === parsed.declaredTimelineSha256;
      if (!timelineDigestValid) {
        tamperDetected = true;
        findings.push({
          severity: "red",
          code: "timeline-digest-mismatch",
          message: "Timeline file SHA-256 does not match provenance timeline_sha256 — timeline was modified after provenance signing.",
          expected: parsed.declaredTimelineSha256,
          actual: actualTlHash,
        });
      }
    }
  }

  // Check for conflicting digests on the same clipId/shotId inside provenance document
  const seenDigestByKey = new Map<string, string>();
  for (const r of parsed.records) {
    const k = r.clipId ?? r.shotId;
    if (k && r.sha256) {
      const prev = seenDigestByKey.get(k);
      if (prev && prev !== r.sha256) {
        tamperDetected = true;
        findings.push({
          severity: "red",
          code: "conflicting-digest",
          clipId: k,
          message: `Conflicting SHA-256 digests declared for "${k}" (${prev.slice(0, 12)}… vs ${r.sha256.slice(0, 12)}…).`,
          expected: prev,
          actual: r.sha256,
        });
      } else {
        seenDigestByKey.set(k, r.sha256);
      }
    }
  }

  // 2. Collect media clips to verify
  const mediaEntries: Array<{ track: TimelineTrack; clip: TimelineClip }> = [];
  for (const track of ir.tracks) {
    if (track.kind === "subtitle") continue;
    if (
      !includeAudio &&
      (track.kind === "audio" || track.kind === "voiceover" || track.kind === "bgm")
    ) {
      continue;
    }
    for (const clip of track.clips) {
      mediaEntries.push({ track, clip });
    }
  }

  const matchedRecordRefs = new Set<NormalizedProvenanceRecord>();
  const licenseSummary: Record<ProvenanceLicenseTier, number> = {
    "commercial-api": 0,
    "open-weights-apache2": 0,
    "open-weights-community": 0,
    "local-original": 0,
    unknown: 0,
  };

  let coveredClips = 0;
  let recordDigestsChecked = 0;
  let recordDigestsFailed = 0;
  let fileHashesChecked = 0;
  let fileHashesFailed = 0;
  let aiClipCount = 0;
  let undisclosedAiClips = 0;
  const clipVerdicts: ClipProvenanceVerdict[] = [];

  for (const { track, clip } of mediaEntries) {
    const startFrame = toFrames(clip.timelineIn, ir.fps);
    const endFrame = toFrames(clip.timelineOut, ir.fps);
    const tc = formatTimecode(clip.timelineIn, ir.fps);
    const record = matchRecordForClip(clip, parsed.records);

    if (!record) {
      licenseSummary.unknown++;
      const msg = `Clip "${clip.name}" (${clip.id}) on ${track.name} @ ${tc} has no matching provenance record.`;
      findings.push({
        severity: "red",
        code: "missing-clip-provenance",
        clipId: clip.id,
        trackName: track.name,
        timecode: tc,
        message: msg,
      });
      clipVerdicts.push({
        clipId: clip.id,
        clipName: clip.name,
        trackId: track.id,
        trackName: track.name,
        trackKind: track.kind,
        sourcePath: clip.sourcePath,
        timecode: tc,
        startFrame,
        endFrame,
        covered: false,
        status: "red",
        licenseTier: "unknown",
        aiGenerated: false,
        disclosed: null,
        digestStatus: "missing",
        issues: ["missing-clip-provenance"],
      });
      continue;
    }

    coveredClips++;
    matchedRecordRefs.add(record);
    licenseSummary[record.licenseTier]++;
    if (record.aiGenerated) aiClipCount++;

    const clipIssues: string[] = [];
    let clipStatus: ProvenanceGrade = "green";
    let digestStatus: ClipProvenanceVerdict["digestStatus"] = "unhashed";

    const escalate = (lvl: ProvenanceGrade) => {
      if (lvl === "red") clipStatus = "red";
      else if (lvl === "yellow" && clipStatus === "green") clipStatus = "yellow";
    };

    // 2a. SHA-256 format & canonical record integrity
    if (record.sha256 !== undefined) {
      if (!isValidSha256(record.sha256)) {
        malformedDigests++;
        tamperDetected = true;
        digestStatus = "malformed";
        clipIssues.push("malformed-sha256");
        escalate("red");
        findings.push({
          severity: "red",
          code: "malformed-sha256",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Clip "${clip.id}" has malformed SHA-256 "${record.sha256}".`,
        });
      } else {
        digestStatus = "verified";
      }
    } else {
      digestStatus = "unhashed";
      clipIssues.push("missing-media-sha256");
      escalate("yellow");
      findings.push({
        severity: "yellow",
        code: "missing-media-sha256",
        clipId: clip.id,
        trackName: track.name,
        timecode: tc,
        message: `Clip "${clip.id}" provenance record omits a media SHA-256 digest.`,
      });
    }

    if (record.declaredRecordSha256 !== undefined) {
      recordDigestsChecked++;
      if (!isValidSha256(record.declaredRecordSha256)) {
        recordDigestsFailed++;
        malformedDigests++;
        tamperDetected = true;
        digestStatus = "malformed";
        clipIssues.push("malformed-sha256");
        escalate("red");
        findings.push({
          severity: "red",
          code: "malformed-sha256",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Clip "${clip.id}" has malformed record_sha256 "${record.declaredRecordSha256}".`,
        });
      } else {
        const expectedRecHash = computeProvenanceRecordDigest(record.rawRecord);
        if (expectedRecHash !== record.declaredRecordSha256) {
          recordDigestsFailed++;
          tamperDetected = true;
          digestStatus = "tampered";
          clipIssues.push("record-digest-mismatch");
          escalate("red");
          findings.push({
            severity: "red",
            code: "record-digest-mismatch",
            clipId: clip.id,
            trackName: track.name,
            timecode: tc,
            message: `Clip "${clip.id}" provenance record_sha256 mismatch — record fields were tampered with.`,
            expected: record.declaredRecordSha256,
            actual: expectedRecHash,
          });
        }
      }
    }

    // 2b. Optional actual media file SHA-256 verification
    const actualFileHash = lookupFileHash(opts?.fileHashes, clip, record);
    if (actualFileHash && record.sha256 && isValidSha256(record.sha256)) {
      fileHashesChecked++;
      if (actualFileHash !== record.sha256) {
        fileHashesFailed++;
        tamperDetected = true;
        digestStatus = "tampered";
        clipIssues.push("media-sha256-mismatch");
        escalate("red");
        findings.push({
          severity: "red",
          code: "media-sha256-mismatch",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Media file SHA-256 mismatch for "${clip.id}" — source media does not match provenance digest.`,
          expected: record.sha256,
          actual: actualFileHash,
        });
      }
    }

    // 2c. License tier risk evaluation
    if (record.licenseTier === "unknown") {
      if (record.aiGenerated || record.disclosed !== true) {
        clipIssues.push("unknown-license-high-risk");
        escalate("red");
        findings.push({
          severity: "red",
          code: "unknown-license-high-risk",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Clip "${clip.id}" uses an unknown model/media license without verified safe clearance.`,
        });
      } else {
        clipIssues.push("unknown-license-review");
        escalate("yellow");
        findings.push({
          severity: "yellow",
          code: "unknown-license-review",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Clip "${clip.id}" has license tier "unknown" and requires manual rights review.`,
        });
      }
    } else if (record.licenseTier === "open-weights-community") {
      if (record.disclosed === false) {
        clipIssues.push("community-license-undisclosed");
        escalate("red");
        findings.push({
          severity: "red",
          code: "community-license-undisclosed",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Clip "${clip.id}" uses restricted open-weights-community license and AI disclosure is disabled.`,
        });
      } else {
        clipIssues.push("community-license-review");
        escalate("yellow");
        findings.push({
          severity: "yellow",
          code: "community-license-review",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `Clip "${clip.id}" (${record.model ?? "community weights"}) uses open-weights-community license — confirm commercial rights before publishing.`,
        });
      }
    }

    // 2d. AI disclosure check per clip
    if (record.aiGenerated) {
      if (record.disclosed !== true) {
        undisclosedAiClips++;
        clipIssues.push("undisclosed-ai-content");
        escalate("red");
        findings.push({
          severity: "red",
          code: "undisclosed-ai-content",
          clipId: clip.id,
          trackName: track.name,
          timecode: tc,
          message: `AI-generated clip "${clip.id}" (${record.model ?? record.licenseTier}) is missing required AI disclosure.`,
        });
      }
    }

    clipVerdicts.push({
      clipId: clip.id,
      clipName: clip.name,
      trackId: track.id,
      trackName: track.name,
      trackKind: track.kind,
      sourcePath: clip.sourcePath,
      timecode: tc,
      startFrame,
      endFrame,
      covered: true,
      status: clipStatus,
      recordId: record.recordId,
      generator: record.generator,
      model: record.model,
      licenseTier: record.licenseTier,
      aiGenerated: record.aiGenerated,
      disclosed: record.disclosed ?? null,
      sha256: record.sha256,
      digestStatus,
      issues: clipIssues,
    });
  }

  // 3. Orphan provenance records (present in JSON, absent from timeline)
  const orphanRecords = parsed.records.filter((r) => !matchedRecordRefs.has(r));
  if (orphanRecords.length > 0) {
    findings.push({
      severity: "yellow",
      code: "orphan-provenance-record",
      message: `${orphanRecords.length} provenance record(s) do not match any clip in the timeline (${orphanRecords.map((r) => r.recordId).join(", ")}).`,
    });
  }

  // 4. Platform AI Disclosure Checklist
  const aiDisclosureRequired = aiClipCount > 0 || parsed.overallAiGenerated === true;
  const allDisclosedPlatforms = new Set<string>(parsed.declaredPlatforms);
  for (const r of matchedRecordRefs) {
    for (const p of r.disclosedPlatforms) allDisclosedPlatforms.add(p);
  }

  const platformStatuses: PlatformDisclosureStatus[] = targetPlatforms.map((platform) => {
    const meta = PLATFORM_META[platform] ?? {
      displayName: platform,
      requirement: "Platform synthetic media disclosure policy",
    };
    if (!aiDisclosureRequired) {
      return {
        platform,
        displayName: meta.displayName,
        requirement: meta.requirement,
        required: false,
        disclosed: true,
        status: "green",
      };
    }
    const explicitlyListed = allDisclosedPlatforms.has(platform);
    const clipAllDisclosed = undisclosedAiClips === 0 && parsed.overallDeclared !== false;
    const disclosed = clipAllDisclosed && (explicitlyListed || allDisclosedPlatforms.size === 0);
    const status: ProvenanceGrade =
      undisclosedAiClips > 0 || parsed.overallDeclared === false
        ? "red"
        : explicitlyListed
          ? "green"
          : "yellow";

    return {
      platform,
      displayName: meta.displayName,
      requirement: meta.requirement,
      required: true,
      disclosed,
      status,
    };
  });

  if (
    aiDisclosureRequired &&
    undisclosedAiClips === 0 &&
    parsed.overallDeclared !== false &&
    platformStatuses.some((p) => p.status === "yellow")
  ) {
    const missingPlats = platformStatuses.filter((p) => p.status === "yellow").map((p) => p.platform);
    findings.push({
      severity: "yellow",
      code: "partial-platform-disclosure",
      message: `AI disclosure is enabled, but explicit platform checklist entries are missing for: ${missingPlats.join(", ")}.`,
    });
  }

  // 5. Compute overall traffic-light grade & deterministic score
  const redCount = findings.filter((f) => f.severity === "red").length;
  const yellowCount = findings.filter((f) => f.severity === "yellow").length;
  const infoCount = findings.filter((f) => f.severity === "info").length;

  const grade: ProvenanceGrade = redCount > 0 ? "red" : yellowCount > 0 ? "yellow" : "green";
  const score = Math.max(0, 100 - redCount * 25 - yellowCount * 8);
  const totalMediaClips = mediaEntries.length;
  const missingClips = totalMediaClips - coveredClips;
  const coveragePct =
    totalMediaClips === 0 ? 100 : Math.round((coveredClips / totalMediaClips) * 1000) / 10;

  return {
    schema: PROVENANCE_REPORT_SCHEMA,
    detectedFormat: parsed.format,
    timelineName: ir.name,
    grade,
    score,
    passed: grade !== "red",
    coverage: {
      totalMediaClips,
      coveredClips,
      missingClips,
      coveragePct,
      orphanRecords: orphanRecords.length,
    },
    licenseSummary,
    integrity: {
      documentDigestChecked,
      documentDigestValid,
      timelineDigestChecked,
      timelineDigestValid,
      recordDigestsChecked,
      recordDigestsFailed,
      fileHashesChecked,
      fileHashesFailed,
      malformedDigests,
      tamperDetected,
    },
    disclosure: {
      aiClipCount,
      aiDisclosureRequired,
      overallDeclared: parsed.overallDeclared,
      undisclosedAiClips,
      platforms: platformStatuses,
    },
    clips: clipVerdicts,
    findings,
    summary: {
      red: redCount,
      yellow: yellowCount,
      info: infoCount,
    },
  };
}

/** Format a crisp terminal report for `cutbridge verify-provenance`. */
export function formatProvenanceTerminal(
  report: ProvenanceVerificationReport,
  useColor = false
): string {
  const c = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const badge =
    report.grade === "green"
      ? c("32", "GREEN")
      : report.grade === "yellow"
        ? c("33", "YELLOW")
        : c("31", "RED");

  const lines = [
    `Provenance Verification (${report.detectedFormat}): ${badge} ${report.score}/100`,
    `  Timeline:  ${report.timelineName}`,
    `  Coverage:  ${report.coverage.coveredClips}/${report.coverage.totalMediaClips} media clip(s) (${report.coverage.coveragePct}%), ${report.coverage.orphanRecords} orphan`,
    `  Licenses:  commercial-api=${report.licenseSummary["commercial-api"]} · apache2=${report.licenseSummary["open-weights-apache2"]} · community=${report.licenseSummary["open-weights-community"]} · local=${report.licenseSummary["local-original"]} · unknown=${report.licenseSummary.unknown}`,
    `  Integrity: tamper=${report.integrity.tamperDetected ? "YES" : "NO"} · recordDigests=${report.integrity.recordDigestsChecked} (${report.integrity.recordDigestsFailed} failed) · fileHashes=${report.integrity.fileHashesChecked} (${report.integrity.fileHashesFailed} failed)`,
    `  AI Label:  ${report.disclosure.aiClipCount} AI clip(s) · undisclosed=${report.disclosure.undisclosedAiClips} · platforms=${report.disclosure.platforms.map((p) => `${p.platform}:${p.status.toUpperCase()}`).join(", ")}`,
  ];

  if (report.findings.length === 0) {
    lines.push(`  ${c("32", "●")} All clips covered, SHA-256 digests intact, licenses cleared, and platform AI disclosures satisfied.`);
  } else {
    for (const f of report.findings) {
      const icon = f.severity === "red" ? c("31", "✖") : f.severity === "yellow" ? c("33", "▲") : c("36", "i");
      lines.push(`  ${icon} [${f.code}] ${f.message}`);
    }
  }

  return lines.join("\n");
}
