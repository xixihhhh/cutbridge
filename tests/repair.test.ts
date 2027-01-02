import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { convertTimeline, parseTimelineString, readTimelineFile } from "../src/core/formats.js";
import { getSubtitleClips } from "../src/core/ir.js";
import { toFrames, toSeconds } from "../src/core/rational.js";
import { collectRelinkCandidatesFromDir } from "../src/core/relink.js";
import { repairTimeline } from "../src/core/repair.js";
import type { SyncReport } from "../src/core/verify-sync.js";
import { handleMcpMessage } from "../src/mcp/protocol.js";

const CORPUS = (file: string) => resolve("conformance/corpus", file);

function findOtioPython(): string | null {
  const candidates = [
    resolve(".tmp/otio/bin/python"),
    "python3",
    "python",
  ];
  for (const py of candidates) {
    if (py.startsWith("/") && !existsSync(py)) continue;
    const probe = spawnSync(py, ["-c", "import opentimelineio as o; print(o.__version__)"], {
      encoding: "utf8",
    });
    if (probe.status === 0 && probe.stdout.trim() === "0.18.1") return py;
  }
  return null;
}

describe("Explicit opt-in repair pipeline (cutbridge repair / repair_timeline)", () => {
  it("keeps default convert completely honest without mutating original format warnings", () => {
    const fcp7 = readTimelineFile(CORPUS("fcp7-nest.xml")).ir;
    const defConv = convertTimeline(fcp7, { to: "otio" });
    expect(defConv.report.grade).toBe("red");
    expect(defConv.report.items.some((i) => i.feature === "Nested sequence omitted")).toBe(true);

    const dual = readTimelineFile(CORPUS("dual-overlap.shot-manifest.json")).ir;
    expect(dual.tracks.filter((t) => t.kind === "subtitle")).toHaveLength(1);
  });

  it("Pass 1 (--flatten-nests): flattens corpus fcp7-nest.xml cleanly and preserves exact 50-frame span", () => {
    const raw = readFileSync(CORPUS("fcp7-nest.xml"), "utf8");
    const ir = parseTimelineString(raw, { format: "xmeml" });
    const res = repairTimeline(ir, {
      targetFormat: "otio",
      rawContent: raw,
      flattenNests: true,
    });

    expect(res.changed).toBe(true);
    expect(res.before.fidelityGrade).toBe("red");
    expect(res.before.fidelityScore).toBe(78);
    expect(res.after.fidelityGrade).toBe("green");
    expect(res.after.fidelityScore).toBe(100);
    expect(res.after.durationFrames).toBe(50);
    expect(res.actions).toHaveLength(1);
    expect(res.actions[0]!.code).toBe("empty-nest-flattened");
    expect(res.repairedIr.markers.some((m) => m.name.includes("Flattened nest: Angle 1 (inner)"))).toBe(true);
    expect(res.repairedIr.importWarnings?.some((w) => w.feature === "Nested sequence omitted")).toBeFalsy();
  });

  it("Pass 1 (--flatten-nests): flattens populated & multi-level FCP7 nested sequences with exact parent/child source TC math", () => {
    const nestedXml = `<?xml version="1.0" encoding="UTF-8"?>
<xmeml version="4">
  <sequence id="master">
    <name>Master Promo</name><duration>100</duration>
    <rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate>
    <media>
      <video><track>
        <clipitem id="intro">
          <name>Intro</name><start>0</start><end>25</end><in>0</in><out>25</out>
          <file id="f-intro"><name>intro.mov</name><pathurl>file://localhost/media/intro.mov</pathurl><duration>200</duration></file>
        </clipitem>
        <clipitem id="nest-1">
          <name>Nested Montage</name><start>25</start><end>75</end><in>10</in><out>60</out>
          <sequence id="inner-montage">
            <name>Inner Montage</name><duration>100</duration>
            <rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate>
            <marker><name>Beat</name><comment>Inner beat</comment><in>30</in><out>-1</out></marker>
            <media>
              <video><track>
                <clipitem id="inner-a">
                  <name>Shot A</name><start>0</start><end>30</end><in>100</in><out>130</out>
                  <file id="f-a"><name>shotA.mov</name><pathurl>file://localhost/media/shotA.mov</pathurl><duration>500</duration></file>
                </clipitem>
                <clipitem id="inner-b">
                  <name>Shot B</name><start>30</start><end>80</end><in>200</in><out>250</out>
                  <file id="f-b"><name>shotB.mov</name><pathurl>file://localhost/media/shotB.mov</pathurl><duration>500</duration></file>
                </clipitem>
                <clipitem id="inner-c">
                  <name>Trimmed Away</name><start>80</start><end>100</end><in>0</in><out>20</out>
                  <file id="f-c"><name>shotC.mov</name><pathurl>file://localhost/media/shotC.mov</pathurl><duration>200</duration></file>
                </clipitem>
              </track></video>
              <audio><track>
                <clipitem id="inner-aud">
                  <name>VO Stem</name><start>10</start><end>60</end><in>50</in><out>100</out>
                  <file id="f-vo"><name>vo.wav</name><pathurl>file://localhost/media/vo.wav</pathurl><duration>500</duration></file>
                </clipitem>
              </track></audio>
            </media>
          </sequence>
        </clipitem>
        <clipitem id="outro">
          <name>Outro</name><start>75</start><end>100</end><in>0</in><out>25</out>
          <file id="f-outro"><name>outro.mov</name><pathurl>file://localhost/media/outro.mov</pathurl><duration>200</duration></file>
        </clipitem>
      </track></video>
    </media>
  </sequence>
</xmeml>`;

    const ir = parseTimelineString(nestedXml, { format: "xmeml" });
    const res = repairTimeline(ir, {
      targetFormat: "otio",
      rawContent: nestedXml,
      flattenNests: true,
    });

    expect(res.changed).toBe(true);
    expect(res.after.durationFrames).toBe(100);
    expect(res.after.fidelityGrade).toBe("green");
    expect(res.after.lintErrors).toBe(0);

    const v1 = res.repairedIr.tracks.find((t) => t.kind === "video")!;
    expect(v1.clips.map((c) => c.name)).toEqual(["Intro", "Shot A", "Shot B", "Outro"]);
    // Shot A was [0,30] src [100,130], clipped by parent window [10,60] -> vis [10,30] -> master [25,45], src [110,130]
    const shotA = v1.clips[1]!;
    expect([toFrames(shotA.timelineIn, ir.fps), toFrames(shotA.timelineOut, ir.fps)]).toEqual([25, 45]);
    expect([toFrames(shotA.sourceIn, ir.fps), toFrames(shotA.sourceOut, ir.fps)]).toEqual([110, 130]);
    expect(shotA.sourcePath).toBe("/media/shotA.mov");

    // Shot B was [30,80] src [200,250], clipped by parent window [10,60] -> vis [30,60] -> master [45,75], src [200,230]
    const shotB = v1.clips[2]!;
    expect([toFrames(shotB.timelineIn, ir.fps), toFrames(shotB.timelineOut, ir.fps)]).toEqual([45, 75]);
    expect([toFrames(shotB.sourceIn, ir.fps), toFrames(shotB.sourceOut, ir.fps)]).toEqual([200, 230]);

    // Audio stem extracted onto audio track at master [25,75] src [50,100]
    const audioTrack = res.repairedIr.tracks.find((t) => t.kind === "audio")!;
    expect(audioTrack.clips).toHaveLength(1);
    expect([toFrames(audioTrack.clips[0]!.timelineIn, ir.fps), toFrames(audioTrack.clips[0]!.timelineOut, ir.fps)]).toEqual([25, 75]);
    expect([toFrames(audioTrack.clips[0]!.sourceIn, ir.fps), toFrames(audioTrack.clips[0]!.sourceOut, ir.fps)]).toEqual([50, 100]);

    // Inner marker at child frame 30 -> master frame 25 + (30 - 10) = 45
    const beatMarker = res.repairedIr.markers.find((m) => m.name === "Beat");
    expect(beatMarker).toBeDefined();
    expect(toFrames(beatMarker!.time, ir.fps)).toBe(45);

    // Compound audit marker present
    expect(res.repairedIr.markers.some((m) => m.name.includes("Flattened nest: Nested Montage"))).toBe(true);
  });

  it("Pass 2 (--split-caption-lanes): splits dual-overlap and speaker-overlap into conflict-free S1/S2/Sn lanes with zero timing loss", () => {
    const dualIr = readTimelineFile(CORPUS("dual-overlap.shot-manifest.json")).ir;
    const dualRes = repairTimeline(dualIr, {
      targetFormat: "otio",
      splitCaptionLanes: true,
    });
    expect(dualRes.before.lintErrors).toBe(1);
    expect(dualRes.after.lintErrors).toBe(0);
    expect(dualRes.after.fidelityGrade).toBe("green");
    expect(dualRes.after.fidelityScore).toBe(100);
    const dualSubs = dualRes.repairedIr.tracks.filter((t) => t.kind === "subtitle");
    expect(dualSubs.map((t) => t.name)).toEqual(["S1 (zh)", "S2 (en)"]);
    // Zero timing loss
    const dualCuesAfter = getSubtitleClips(dualRes.repairedIr);
    expect(dualCuesAfter.map((c) => [c.text, toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      ["现在！", 1, 2.6],
      ["Right now!", 1.64, 3.04],
    ]);

    const spkIr = readTimelineFile(CORPUS("speaker-overlap.shot-manifest.json")).ir;
    const spkRes = repairTimeline(spkIr, {
      targetFormat: "otio",
      splitCaptionLanes: true,
    });
    expect(spkRes.before.lintErrors).toBe(2);
    expect(spkRes.after.lintErrors).toBe(0);
    expect(spkRes.after.fidelityGrade).toBe("green");
    expect(spkRes.after.fidelityScore).toBe(100);
    const spkSubs = spkRes.repairedIr.tracks.filter((t) => t.kind === "subtitle");
    expect(spkSubs.map((t) => t.name)).toEqual(["S1 (VO0)", "S2 (VO1)", "S3 (VO2)"]);
    expect(getSubtitleClips(spkRes.repairedIr).map((c) => [c.text, toSeconds(c.timelineIn), toSeconds(c.timelineOut)])).toEqual([
      ["Wait…", 0.4, 2.08],
      ["Go!", 1.68, 2.32],
      ["Cut.", 2.28, 3.2],
    ]);

    // Untagged overlapping captions -> deterministic greedy interval coloring (2 lanes for 3 cues where #1 and #3 don't overlap)
    const untagged = parseTimelineString(
      JSON.stringify({
        schema_version: "1.0",
        source_tool: "test",
        fps: 25,
        aspect_ratio: "16:9",
        shots: [
          {
            id: "s1",
            source_uri: "/a.mov",
            source_in_s: 0,
            source_out_s: 4,
            timeline_in_s: 0,
            timeline_out_s: 4,
            subtitles: [
              { start_s: 0.2, end_s: 1.5, text: "First" },
              { start_s: 1.0, end_s: 2.2, text: "Second" },
              { start_s: 1.8, end_s: 3.0, text: "Third" },
            ],
          },
        ],
      }),
      { format: "manifest" }
    );
    const colored = repairTimeline(untagged, { targetFormat: "otio", splitCaptionLanes: true });
    expect(colored.after.lintErrors).toBe(0);
    const lanes = colored.repairedIr.tracks.filter((t) => t.kind === "subtitle");
    expect(lanes.map((l) => l.name)).toEqual(["S1", "S2"]);
    expect(lanes[0]!.clips.map((c) => c.text)).toEqual(["First", "Third"]);
    expect(lanes[1]!.clips.map((c) => c.text)).toEqual(["Second"]);
  });

  it("Pass 3 (--fix-sync): deterministically fixes ±80ms sync offsets (mic-late, mic-early), respects editor locks, and creates mic-swap repair plans", () => {
    const lateIr = readTimelineFile(CORPUS("mic-late.otio")).ir;
    const lateRes = repairTimeline(lateIr, { targetFormat: "otio", fixSync: true });
    expect(lateRes.syncAdjustments).toHaveLength(1);
    expect(lateRes.syncAdjustments[0]).toMatchObject({
      offsetSamples: 3840,
      offsetMs: 80,
      sourceInBeforeSec: 1,
      sourceInAfterSec: 1.08,
      applied: true,
      verifiedResidualSamples: 0,
    });
    expect(lateRes.after.durationFrames).toBe(50);

    const earlyIr = readTimelineFile(CORPUS("mic-early.otio")).ir;
    const earlyRes = repairTimeline(earlyIr, { targetFormat: "otio", fixSync: true });
    expect(earlyRes.syncAdjustments).toHaveLength(1);
    expect(earlyRes.syncAdjustments[0]).toMatchObject({
      offsetSamples: -3840,
      offsetMs: -80,
      sourceInBeforeSec: 1,
      sourceInAfterSec: 0.92,
      applied: true,
      verifiedResidualSamples: 0,
    });
    expect(earlyRes.after.durationFrames).toBe(50);

    const swapIr = readTimelineFile(CORPUS("mic-swap.otio")).ir;
    const swapRes = repairTimeline(swapIr, { targetFormat: "otio", fixSync: true });
    expect(swapRes.micSwapPlan).toHaveLength(1);
    expect(swapRes.micSwapPlan[0]).toMatchObject({
      expectedSource: "/rushes/micA.wav",
      detectedSource: "/rushes/micB.wav",
      applied: false,
      manualReviewRequired: true,
    });
    expect(swapRes.repairedIr.markers.some((m) => m.name.includes("Mic swap plan"))).toBe(true);

    // Editor lock guard on explicit SyncReport
    const lockedReport: SyncReport = {
      schema: "cutbridge.verify-sync.v1",
      status: "fail",
      sampleRate: 48000,
      windowMs: 10,
      toleranceSamples: 960,
      searchSamples: 5760,
      uncovered: [],
      cuts: [
        {
          id: "otio-c-3",
          programSamples: [0, 48000],
          sourceSamples: [48000, 96000],
          track: "/rushes/micA.wav",
          audioLeadSamples: 0,
          lockedByEditor: true,
          status: "fail",
          windows: 100,
          passWindows: 0,
          reviewWindows: 0,
          failedWindows: 100,
          findings: [{ code: "offset", status: "fail", startSample: 0, endSample: 48000, offsetSamples: 3840 }],
        },
      ],
    };
    const guarded = repairTimeline(lateIr, { targetFormat: "otio", fixSync: true, syncReport: lockedReport });
    expect(guarded.syncAdjustments[0]!.applied).toBe(false);
    expect(guarded.syncAdjustments[0]!.lockedByEditor).toBe(true);
    const forced = repairTimeline(lateIr, {
      targetFormat: "otio",
      fixSync: true,
      syncReport: lockedReport,
      forceLocked: true,
    });
    expect(forced.syncAdjustments[0]!.applied).toBe(true);
    expect(forced.syncAdjustments[0]!.sourceInAfterSec).toBe(1.08);
  });

  it("Pass 4 (--disambiguate-relink): scores same-take and same-stem candidates deterministically with confirmation checklist", () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-relink-disambig-"));
    try {
      mkdirSync(join(dir, "cards", "A"), { recursive: true });
      mkdirSync(join(dir, "cards", "B"), { recursive: true });
      writeFileSync(join(dir, "cards", "A", "take.mov"), "Synthetic card A");
      writeFileSync(join(dir, "cards", "B", "take.mov"), "Synthetic card B");

      const takeIr = readTimelineFile(CORPUS("same-take.shot-manifest.json")).ir;
      const takeCandidates = collectRelinkCandidatesFromDir(takeIr, join(dir, "cards"), { probeMedia: false });
      const takeRes = repairTimeline(takeIr, {
        targetFormat: "otio",
        disambiguateRelink: true,
        relinkCandidatesByPath: takeCandidates,
      });
      // Identical synthetic cards tie -> must require confirmation rather than silently guessing
      expect(takeRes.relinkPlan.confirmationChecklist).toHaveLength(1);
      expect(takeRes.relinkPlan.confirmationChecklist[0]).toMatchObject({
        from: "lost/take.mov",
        confidence: "review",
        requiresConfirmation: true,
        applied: false,
        margin: 0,
      });
      expect(takeRes.relinkPlan.recommendedMap["lost/take.mov"]?.relativePath).toBe("A/take.mov");

      // With differentiating duration/fps/codec metadata -> deterministic high-confidence winner
      const scoredTake = repairTimeline(takeIr, {
        targetFormat: "otio",
        disambiguateRelink: true,
        relinkCandidates: [
          { relativePath: "A/take.mov", bytes: 9000000, durationSec: 2.0, fps: 25, codec: "prores", resolution: "1920x1080" },
          { relativePath: "B/take.mov", bytes: 2000000, durationSec: 1.0, fps: 30, codec: "h264", resolution: "1280x720" },
        ],
      });
      expect(scoredTake.relinkPlan.confirmationChecklist[0]).toMatchObject({
        confidence: "high",
        requiresConfirmation: false,
        applied: true,
        selectedPath: "A/take.mov",
      });
      expect(scoredTake.repairedIr.assets[0]!.path).toBe("A/take.mov");

      // same-stem: lost/take.mxf vs A/take.mov (mezzanine) vs B/take.mp4 (proxy)
      mkdirSync(join(dir, "stems", "A"), { recursive: true });
      mkdirSync(join(dir, "stems", "B"), { recursive: true });
      writeFileSync(join(dir, "stems", "A", "take.mov"), "Synthetic master");
      writeFileSync(join(dir, "stems", "B", "take.mp4"), "Synthetic proxy");

      const stemIr = readTimelineFile(CORPUS("same-stem.shot-manifest.json")).ir;
      const stemCandidates = collectRelinkCandidatesFromDir(stemIr, join(dir, "stems"), { probeMedia: false });
      const stemRes = repairTimeline(stemIr, {
        targetFormat: "otio",
        disambiguateRelink: true,
        relinkCandidatesByPath: stemCandidates,
      });
      expect(stemRes.relinkPlan.confirmationChecklist[0]).toMatchObject({
        from: "lost/take.mxf",
        confidence: "high",
        requiresConfirmation: false,
        applied: true,
        selectedPath: "A/take.mov",
      });
      expect(stemRes.repairedIr.assets[0]!.path).toBe("A/take.mov");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs CLI `cutbridge repair` (--all-safe, --report-json), MCP `repair_timeline`, and verifies all 8 corpus repairs with Python OTIO 0.18.1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-repair-e2e-"));
    try {
      mkdirSync(join(dir, "cards", "A"), { recursive: true });
      mkdirSync(join(dir, "cards", "B"), { recursive: true });
      writeFileSync(join(dir, "cards", "A", "take.mov"), "Card A");
      writeFileSync(join(dir, "cards", "B", "take.mov"), "Card B");
      mkdirSync(join(dir, "stems", "A"), { recursive: true });
      mkdirSync(join(dir, "stems", "B"), { recursive: true });
      writeFileSync(join(dir, "stems", "A", "take.mov"), "Master A");
      writeFileSync(join(dir, "stems", "B", "take.mp4"), "Proxy B");

      const jobs: Array<{ id: string; args: string[]; expectedFrames: number }> = [
        { id: "fcp7-nest", args: [CORPUS("fcp7-nest.xml"), "--flatten-nests"], expectedFrames: 50 },
        { id: "dual-overlap", args: [CORPUS("dual-overlap.shot-manifest.json"), "--split-caption-lanes"], expectedFrames: 100 },
        { id: "speaker-overlap", args: [CORPUS("speaker-overlap.shot-manifest.json"), "--split-caption-lanes"], expectedFrames: 100 },
        { id: "mic-late", args: [CORPUS("mic-late.otio"), "--fix-sync"], expectedFrames: 50 },
        { id: "mic-early", args: [CORPUS("mic-early.otio"), "--fix-sync"], expectedFrames: 50 },
        { id: "mic-swap", args: [CORPUS("mic-swap.otio"), "--fix-sync"], expectedFrames: 50 },
        { id: "same-take", args: [CORPUS("same-take.shot-manifest.json"), "--disambiguate-relink", "--relink", join(dir, "cards")], expectedFrames: 50 },
        { id: "same-stem", args: [CORPUS("same-stem.shot-manifest.json"), "--disambiguate-relink", "--relink", join(dir, "stems")], expectedFrames: 50 },
      ];

      for (const job of jobs) {
        const outOtio = join(dir, `${job.id}.otio`);
        const outReport = join(dir, `${job.id}.report.json`);
        const code = await runCli([
          "repair",
          ...job.args,
          "--to",
          "otio",
          "--out",
          outOtio,
          "--report-json",
          outReport,
          "--no-color",
        ]);
        expect(code, job.id).toBe(0);
        expect(existsSync(outOtio)).toBe(true);
        const report = JSON.parse(readFileSync(outReport, "utf8"));
        expect(report.schema).toBe("cutbridge.repair.v1");
        expect(report.after.durationFrames).toBe(job.expectedFrames);
        expect(report.changed).toBe(true);
      }

      // Verify --all-safe flag end-to-end
      const allSafeOut = join(dir, "all-safe.otio");
      expect(
        await runCli(["repair", CORPUS("dual-overlap.shot-manifest.json"), "--all-safe", "--to", "otio", "--out", allSafeOut, "--no-color"])
      ).toBe(0);
      expect(existsSync(allSafeOut)).toBe(true);

      // Verify MCP repair_timeline tool
      const mcpResp = await handleMcpMessage({
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: {
          name: "repair_timeline",
          arguments: {
            inputPath: CORPUS("fcp7-nest.xml"),
            targetFormat: "otio",
            flattenNests: true,
          },
        },
      });
      const mcpResult = mcpResp?.result as { content: Array<{ text: string }>; isError: boolean };
      expect(mcpResult.isError).toBe(false);
      const parsedMcp = JSON.parse(mcpResult.content[0]!.text);
      expect(parsedMcp.schema).toBe("cutbridge.repair.v1");
      expect(parsedMcp.after.fidelityScore).toBe(100);
      expect(String(parsedMcp.content)).toContain("Timeline.1");

      // Independent Python OpenTimelineIO 0.18.1 read-back check across all 8 repaired outputs
      const py = findOtioPython();
      if (py) {
        const script = `
import sys, json, pathlib, opentimelineio as otio
d = pathlib.Path(sys.argv[1])
out = {}
for name in ["fcp7-nest","dual-overlap","speaker-overlap","mic-late","mic-early","mic-swap","same-take","same-stem"]:
    tl = otio.adapters.read_from_file(str(d / f"{name}.otio"))
    dur = tl.duration()
    out[name] = {"tracks": len(tl.tracks), "clips": len(list(tl.find_clips())), "frames": int(round(dur.value)), "rate": dur.rate}
print(json.dumps(out))
`;
        const proc = spawnSync(py, ["-c", script, dir], { encoding: "utf8" });
        expect(proc.status, proc.stderr).toBe(0);
        const otioCheck = JSON.parse(proc.stdout) as Record<string, { frames: number; tracks: number }>;
        expect(otioCheck["fcp7-nest"]!.frames).toBe(50);
        expect(otioCheck["dual-overlap"]!).toMatchObject({ frames: 100, tracks: 3 });
        expect(otioCheck["speaker-overlap"]!).toMatchObject({ frames: 100, tracks: 4 });
        expect(otioCheck["mic-late"]!.frames).toBe(50);
        expect(otioCheck["mic-early"]!.frames).toBe(50);
        expect(otioCheck["mic-swap"]!.frames).toBe(50);
        expect(otioCheck["same-take"]!.frames).toBe(50);
        expect(otioCheck["same-stem"]!.frames).toBe(50);
      } else if (process.env.CUTBRIDGE_REQUIRE_OTIO === "1") {
        throw new Error("CUTBRIDGE_REQUIRE_OTIO=1 was set, but Python opentimelineio==0.18.1 was not found.");
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ships a zero-Node browser bundle (docs/assets/cutbridge-browser.js) runnable in an isolated VM", () => {
    const bundlePath = resolve("docs/assets/cutbridge-browser.js");
    expect(existsSync(bundlePath)).toBe(true);
    const code = readFileSync(bundlePath, "utf8");
    expect(code).not.toMatch(/\bnode:(?:fs|path|crypto|util|child_process|os|url|http)\b/);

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
      BROWSER_VERSION: string;
      BUILTIN_SAMPLES: Array<{ id: string; fileName: string; content: string; defaultTarget: string }>;
      inspectInBrowser: (c: string, o?: Record<string, unknown>) => { totalFrames: number; fidelityReport: { score: number } };
      repairInBrowser: (c: string, o: Record<string, unknown>) => { afterView: { totalFrames: number; fidelityReport: { score: number }; ir: unknown; diagnostics: unknown[] } };
      exportInBrowser: (ir: unknown, fmt: string, d?: unknown[]) => { fileName: string; content: string };
    };

    expect(CB.BROWSER_VERSION).toBe("0.9.1");
    expect(CB.BUILTIN_SAMPLES.length).toBeGreaterThanOrEqual(8);
    const nestSample = CB.BUILTIN_SAMPLES.find((s) => s.id === "fcp7-nest")!;
    const before = CB.inspectInBrowser(nestSample.content, { fileName: nestSample.fileName, targetFormat: "otio" });
    expect(before.fidelityReport.score).toBe(78);
    const after = CB.repairInBrowser(nestSample.content, {
      fileName: nestSample.fileName,
      targetFormat: "otio",
      flattenNests: true,
    });
    expect(after.afterView.totalFrames).toBe(50);
    expect(after.afterView.fidelityReport.score).toBe(100);
    const csv = CB.exportInBrowser(after.afterView.ir, "markers-csv", after.afterView.diagnostics);
    expect(csv.content).toContain("Record In");
  });
});
