import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { readTimelineFile } from "../src/core/formats.js";
import { flattenTrackClips } from "../src/core/ir.js";
import {
  computeProvenanceDocumentDigest,
  computeProvenanceRecordDigest,
  sha256Text,
  verifyProvenance,
} from "../src/core/provenance.js";

const SAMPLE_CAPCUT = resolve("examples/sample-capcut-draft");

function buildGreenClipForgeProvenance(timelinePath: string) {
  const { ir, resolvedFilePath } = readTimelineFile(timelinePath);
  const rawTimeline = readFileSync(resolvedFilePath, "utf8");
  const mediaClips = flattenTrackClips(ir).filter(({ track }) => track.kind !== "subtitle");

  const shots = mediaClips.map(({ clip }, idx) => {
    const rec: Record<string, unknown> = {
      shot_id: clip.id,
      clip_id: clip.id,
      title: clip.name,
      source_uri: clip.sourcePath ?? `${clip.id}.mp4`,
      generator: "clipforge-0.20",
      model: idx % 2 === 0 ? "kling-v2.1-pro" : "wan2.1-14b",
      license_tier: idx % 2 === 0 ? "commercial-api" : "open-weights-apache2",
      ai_generated: true,
      disclosed: true,
      sha256: sha256Text(`bytes:${clip.id}`),
    };
    rec.record_sha256 = computeProvenanceRecordDigest(rec);
    return rec;
  });

  const doc: Record<string, unknown> = {
    schema: "clipforge.provenance.v1",
    project_id: ir.id,
    timeline_sha256: sha256Text(rawTimeline),
    disclosure: {
      ai_generated: true,
      declared: true,
      platforms: ["youtube", "tiktok", "douyin", "bilibili", "xiaohongshu"],
    },
    shots,
  };
  doc.document_sha256 = computeProvenanceDocumentDigest(doc);
  return { ir, rawTimeline, doc };
}

describe("Shot Provenance & AI Compliance Verification (`cutbridge verify-provenance`)", () => {
  it("1. passes GREEN when clipforge.provenance.v1 covers 100% clips with intact SHA-256 & full platform AI disclosure", () => {
    const { ir, rawTimeline, doc } = buildGreenClipForgeProvenance(SAMPLE_CAPCUT);
    const report = verifyProvenance(ir, doc, { rawTimelineContent: rawTimeline });

    expect(report.detectedFormat).toBe("clipforge.provenance.v1");
    expect(report.grade).toBe("green");
    expect(report.score).toBe(100);
    expect(report.passed).toBe(true);
    expect(report.coverage.coveragePct).toBe(100);
    expect(report.coverage.missingClips).toBe(0);
    expect(report.integrity.tamperDetected).toBe(false);
    expect(report.integrity.documentDigestValid).toBe(true);
    expect(report.integrity.timelineDigestValid).toBe(true);
    expect(report.integrity.recordDigestsFailed).toBe(0);
    expect(report.disclosure.platforms.every((p) => p.status === "green")).toBe(true);
  });

  it("2. flags YELLOW for nodereel.provenance.v1 using open-weights-community license (with AI disclosed)", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT);
    const mediaClips = flattenTrackClips(ir).filter(({ track }) => track.kind !== "subtitle");
    const assets = mediaClips.map(({ clip }, idx) => {
      const rec: Record<string, unknown> = {
        id: `nr-${idx + 1}`,
        clipId: clip.id,
        path: clip.sourcePath ?? `${clip.id}.mp4`,
        model_id: idx === 0 ? "flux-dev-non-commercial" : "wan2.1-14b",
        license: idx === 0 ? "open-weights-community" : "apache-2.0",
        aiGenerated: true,
        sha256: sha256Text(`nr:${clip.id}`),
        aiDisclosure: {
          disclosed: true,
          platforms: ["youtube", "tiktok", "douyin", "bilibili", "xiaohongshu"],
        },
      };
      rec.recordHash = computeProvenanceRecordDigest(rec);
      return rec;
    });
    const doc: Record<string, unknown> = {
      schema: "nodereel.provenance.v1",
      workflow_id: "wf-demo",
      disclosure: {
        ai_generated: true,
        declared: true,
        platforms: ["youtube", "tiktok", "douyin", "bilibili", "xiaohongshu"],
      },
      assets,
    };
    doc.document_sha256 = computeProvenanceDocumentDigest(doc);

    const report = verifyProvenance(ir, doc);
    expect(report.detectedFormat).toBe("nodereel.provenance.v1");
    expect(report.grade).toBe("yellow");
    expect(report.passed).toBe(true);
    expect(report.licenseSummary["open-weights-community"]).toBe(1);
    expect(report.findings.some((f) => f.code === "community-license-review")).toBe(true);
  });

  it("3. parses and verifies generic C2PA-style provenance JSON (`active_manifest` + `manifests` + `assertions`)", () => {
    const { ir } = readTimelineFile(SAMPLE_CAPCUT);
    const mediaClips = flattenTrackClips(ir).filter(({ track }) => track.kind !== "subtitle");
    const manifests: Record<string, unknown> = {};
    for (const { clip } of mediaClips) {
      manifests[`urn:uuid:${clip.id}`] = {
        claim_generator: "ClipForge/0.20.0",
        instance_id: clip.id,
        title: clip.name,
        source_uri: clip.sourcePath,
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType:
                    "http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture",
                  softwareAgent: "Sony FX3 Camera",
                },
              ],
            },
          },
          {
            label: "c2pa.hash.data",
            data: { alg: "sha256", hash: sha256Text(`c2pa:${clip.id}`) },
          },
        ],
      };
    }

    const report = verifyProvenance(ir, {
      active_manifest: `urn:uuid:${mediaClips[0]!.clip.id}`,
      manifests,
    });
    expect(report.detectedFormat).toBe("c2pa.json");
    expect(report.grade).toBe("green");
    expect(report.licenseSummary["local-original"]).toBe(mediaClips.length);
    expect(report.disclosure.aiDisclosureRequired).toBe(false);
  });

  it("4. rejects RED on tampered record_sha256, document_sha256, missing clip coverage, malformed hash & undisclosed unknown license", () => {
    const { ir, rawTimeline, doc } = buildGreenClipForgeProvenance(SAMPLE_CAPCUT);
    const shots = doc.shots as Array<Record<string, unknown>>;

    // Tamper shot 0 model AFTER signing record_sha256 + document_sha256
    shots[0]!.model = "forged-model-name";
    // Corrupt shot 1 to unknown license & undisclosed AI
    shots[1]!.license_tier = "unknown";
    shots[1]!.disclosed = false;
    shots[1]!.sha256 = "not-a-valid-sha256";
    // Remove last shot to break coverage
    shots.pop();

    const report = verifyProvenance(ir, doc, { rawTimelineContent: rawTimeline });
    expect(report.grade).toBe("red");
    expect(report.passed).toBe(false);
    expect(report.integrity.tamperDetected).toBe(true);
    expect(report.integrity.documentDigestValid).toBe(false);
    expect(report.integrity.recordDigestsFailed).toBeGreaterThanOrEqual(1);
    expect(report.coverage.missingClips).toBe(1);

    const codes = new Set(report.findings.map((f) => f.code));
    expect(codes.has("document-digest-mismatch")).toBe(true);
    expect(codes.has("record-digest-mismatch")).toBe(true);
    expect(codes.has("malformed-sha256")).toBe(true);
    expect(codes.has("unknown-license-high-risk")).toBe(true);
    expect(codes.has("undisclosed-ai-content")).toBe(true);
    expect(codes.has("missing-clip-provenance")).toBe(true);
  });

  it("5. detects local media file byte tampering via CLI `cutbridge verify-provenance --check-files --fail-on-red`", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-prov-cli-"));
    try {
      const mediaFile = join(dir, "shot_a.mp4");
      writeFileSync(mediaFile, "authentic-video-bytes-v1");
      const realSha = createHash("sha256").update(readFileSync(mediaFile)).digest("hex");

      const manifestPath = join(dir, "edit.shot-manifest.json");
      writeFileSync(
        manifestPath,
        JSON.stringify(
          {
            schema_version: "1.0",
            source_tool: "clipforge",
            fps: 30,
            aspect_ratio: "16:9",
            tracks: [{ id: "v1", kind: "video", name: "V1" }],
            shots: [
              {
                id: "shot-001",
                title: "Shot A",
                source_uri: "shot_a.mp4",
                source_in_s: 0,
                source_out_s: 3,
                timeline_in_s: 0,
                timeline_out_s: 3,
                speed: 1,
                transition_in: null,
                transition_out: null,
                prompt: null,
                hook: null,
                score: null,
                subtitles: [],
              },
            ],
          },
          null,
          2
        )
      );

      const provRec: Record<string, unknown> = {
        shot_id: "shot-001",
        source_uri: "shot_a.mp4",
        model: "wan2.1-14b",
        license_tier: "open-weights-apache2",
        ai_generated: true,
        disclosed: true,
        sha256: realSha,
      };
      provRec.record_sha256 = computeProvenanceRecordDigest(provRec);
      const provDoc: Record<string, unknown> = {
        schema: "clipforge.provenance.v1",
        disclosure: {
          ai_generated: true,
          declared: true,
          platforms: ["youtube", "tiktok", "douyin", "bilibili", "xiaohongshu"],
        },
        shots: [provRec],
      };
      provDoc.document_sha256 = computeProvenanceDocumentDigest(provDoc);
      const provPath = join(dir, "provenance.json");
      writeFileSync(provPath, JSON.stringify(provDoc, null, 2));

      // Intact file -> exit 0 with --check-files --fail-on-red
      expect(
        await runCli([
          "verify-provenance",
          manifestPath,
          "--provenance",
          provPath,
          "--check-files",
          "--fail-on-red",
          "--json",
        ])
      ).toBe(0);

      // Tamper the local media file on disk -> exit 1 with --check-files --fail-on-red
      writeFileSync(mediaFile, "TAMPERED-VIDEO-BYTES-V2");
      expect(
        await runCli([
          "verify-provenance",
          manifestPath,
          "--provenance",
          provPath,
          "--check-files",
          "--fail-on-red",
          "--json",
        ])
      ).toBe(1);

      // Without --fail-on-red, completed audit exits 0
      expect(
        await runCli([
          "verify-provenance",
          manifestPath,
          "--provenance",
          provPath,
          "--check-files",
        ])
      ).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("6. matches Node SHA-256 identically inside isolated browser bundle VM (`verifyProvenance`)", () => {
    const code = readFileSync(resolve("docs/assets/cutbridge-browser.js"), "utf8");
    const sandbox: Record<string, unknown> = {
      TextEncoder,
      TextDecoder,
      URL,
      structuredClone,
      crypto: globalThis.crypto,
      Int16Array,
      Float32Array,
      Float64Array,
      Uint32Array,
      Uint8Array,
      DataView,
      ArrayBuffer,
      Math,
      Date,
      JSON,
      RegExp,
      Map,
      Set,
      BigInt,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Error,
      SyntaxError,
      TypeError,
      RangeError,
    };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    vm.runInNewContext(code, sandbox);

    const CB = sandbox.CutBridge as {
      BUILTIN_SAMPLES: Array<{ id: string; fileName: string; content: string }>;
      parseTimeline: (c: string, o?: Record<string, unknown>) => unknown;
      sha256Text: (s: string) => string;
      buildSampleProvenance: (ir: unknown, preset: string) => Record<string, unknown>;
      verifyProvenance: (ir: unknown, prov: Record<string, unknown>) => { grade: string; integrity: { tamperDetected: boolean } };
    };

    // Byte-exact SHA-256 parity between browser pure-JS shim and Node node:crypto (ASCII + UTF-8 CJK)
    for (const msg of ["", "cutbridge-v0.9.0", "小加同学·时间线血统验真·SHA256"]) {
      expect(CB.sha256Text(msg)).toBe(sha256Text(msg));
    }

    const sample = CB.BUILTIN_SAMPLES.find((s) => s.id === "capcut-sample")!;
    const ir = CB.parseTimeline(sample.content, { fileName: sample.fileName });
    expect(CB.verifyProvenance(ir, CB.buildSampleProvenance(ir, "green-clipforge")).grade).toBe("green");
    expect(CB.verifyProvenance(ir, CB.buildSampleProvenance(ir, "yellow-nodereel")).grade).toBe("yellow");
    const red = CB.verifyProvenance(ir, CB.buildSampleProvenance(ir, "red-tampered"));
    expect(red.grade).toBe("red");
    expect(red.integrity.tamperDetected).toBe(true);
  });
});
