import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { readTimelineFile } from "../src/core/formats.js";
import {
  type TimelineIR,
  computeTimelineDuration,
  flattenTrackClips,
} from "../src/core/ir.js";
import { compareRational, toFrames } from "../src/core/rational.js";
import {
  TIMELINE_PATCH_SCHEMA,
  type TimelinePatchV1,
  applyTimelinePatch,
  previewTimelinePatch,
  validateTimelinePatch,
} from "../src/core/timeline-patch.js";

const SAMPLE_CAPCUT = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");
const PATCH_SCHEMA_JSON = JSON.parse(
  readFileSync(resolve("spec/timeline-patch/v1/schema.json"), "utf8")
) as Record<string, unknown>;

const ajv = new Ajv2020({ strict: false });
const validateSchema = ajv.compile(PATCH_SCHEMA_JSON);

function findOtioPython(): string | null {
  const candidates = [
    resolve(".tmp/otio/bin/python"),
    resolve(".tmp/otio/bin/python3"),
    "python3",
    "python",
  ];
  for (const bin of candidates) {
    if (bin.includes("/") && !existsSync(bin)) continue;
    try {
      const ver = execFileSync(
        bin,
        ["-c", "import opentimelineio as otio; print(otio.__version__)"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
      ).trim();
      if (ver === "0.18.1") return bin;
    } catch {
      // try next
    }
  }
  return null;
}

/** Strict frame-by-frame timeline equivalence assertion (tracks, clips, source ranges, markers, assets). */
function expectTimelinesFrameEqual(actual: TimelineIR, expected: TimelineIR) {
  expect(toFrames(computeTimelineDuration(actual), actual.fps)).toBe(
    toFrames(computeTimelineDuration(expected), expected.fps)
  );
  expect(actual.tracks.length).toBe(expected.tracks.length);
  for (let ti = 0; ti < expected.tracks.length; ti++) {
    const at = actual.tracks[ti]!;
    const et = expected.tracks[ti]!;
    expect(at.id).toBe(et.id);
    expect(at.kind).toBe(et.kind);
    expect(Boolean(at.muted)).toBe(Boolean(et.muted));
    expect(at.clips.length).toBe(et.clips.length);
    for (let ci = 0; ci < et.clips.length; ci++) {
      const ac = at.clips[ci]!;
      const ec = et.clips[ci]!;
      expect(ac.id).toBe(ec.id);
      expect(ac.name).toBe(ec.name);
      expect(ac.sourcePath).toBe(ec.sourcePath);
      expect(compareRational(ac.timelineIn, ec.timelineIn)).toBe(0);
      expect(compareRational(ac.timelineOut, ec.timelineOut)).toBe(0);
      expect(compareRational(ac.sourceIn, ec.sourceIn)).toBe(0);
      expect(compareRational(ac.sourceOut, ec.sourceOut)).toBe(0);
      expect(ac.speed).toBe(ec.speed);
      expect(ac.volumeDb).toBe(ec.volumeDb);
    }
  }
  expect(actual.markers.length).toBe(expected.markers.length);
  for (let mi = 0; mi < expected.markers.length; mi++) {
    const am = actual.markers[mi]!;
    const em = expected.markers[mi]!;
    expect(am.id).toBe(em.id);
    expect(compareRational(am.time, em.time)).toBe(0);
  }
  expect(actual.assets.map((a) => `${a.id}:${a.path}`)).toEqual(
    expected.assets.map((a) => `${a.id}:${a.path}`)
  );
}

describe("Timeline Patch v1 (`cutbridge.timeline-patch.v1`)", () => {
  it("1. split_at maintains strict sourceIn/sourceOut continuity and exact frame-level Undo", () => {
    const { ir: orig } = readTimelineFile(SAMPLE_CAPCUT);
    const v1 = orig.tracks.find((t) => t.kind === "video")!;
    const target = v1.clips[1]!; // 5s–12s (150f–360f @ 30fps)
    const cutFrame = 255;

    const patch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-split-01",
      source: "clipforge@0.20.0",
      operations: [{ op: "split_at", clipId: target.id, frame: cutFrame }],
    };
    expect(validateSchema(patch)).toBe(true);

    const applied = applyTimelinePatch(orig, patch, { targetFormat: "otio" });
    expect(validateSchema(applied.inversePatch)).toBe(true);
    expect(applied.frameDelta).toBe(0);
    expect(applied.after.totalFrames).toBe(applied.before.totalFrames);

    const patchedV1 = applied.ir.tracks.find((t) => t.id === v1.id)!;
    expect(patchedV1.clips.length).toBe(v1.clips.length + 1);
    const left = patchedV1.clips.find((c) => c.id === `${target.id}-L`)!;
    const right = patchedV1.clips.find((c) => c.id === `${target.id}-R`)!;
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();

    // Strict rational continuity assertions (0-frame drift)
    expect(toFrames(left.timelineOut, orig.fps)).toBe(cutFrame);
    expect(toFrames(right.timelineIn, orig.fps)).toBe(cutFrame);
    expect(compareRational(left.timelineOut, right.timelineIn)).toBe(0);
    expect(compareRational(left.sourceIn, target.sourceIn)).toBe(0);
    expect(compareRational(left.sourceOut, right.sourceIn)).toBe(0);
    expect(compareRational(right.sourceOut, target.sourceOut)).toBe(0);

    // Exact Undo: apply(inverse(apply(T))) === T
    const undone = applyTimelinePatch(applied.ir, applied.inversePatch);
    expectTimelinesFrameEqual(undone.ir, orig);
  });

  it("2. ripple_delete shifts downstream clips, audio, subtitles, and markers seamlessly with exact Undo", () => {
    const { ir: orig } = readTimelineFile(SAMPLE_CAPCUT);
    const v1 = orig.tracks.find((t) => t.kind === "video")!;
    const filler = v1.clips[2]!; // Bloopers_Filler 12s–15s (90 frames @ 30fps)
    const removedFrames =
      toFrames(filler.timelineOut, orig.fps) - toFrames(filler.timelineIn, orig.fps);

    const patch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-ripple-del",
      operations: [{ op: "ripple_delete", clipId: filler.id, reason: "Remove filler shot" }],
    };
    expect(validateSchema(patch)).toBe(true);

    const applied = applyTimelinePatch(orig, patch);
    expect(validateSchema(applied.inversePatch)).toBe(true);
    expect(applied.frameDelta).toBe(-removedFrames);
    expect(applied.after.totalFrames).toBe(applied.before.totalFrames - removedFrames);

    // Downstream clip shifted left seamlessly to filler.timelineIn
    const nextClipAfter = applied.ir.tracks
      .find((t) => t.id === v1.id)!
      .clips.find((c) => c.id === v1.clips[3]!.id)!;
    expect(compareRational(nextClipAfter.timelineIn, filler.timelineIn)).toBe(0);

    // Exact Undo
    const undone = applyTimelinePatch(applied.ir, applied.inversePatch);
    expectTimelinesFrameEqual(undone.ir, orig);
  });

  it("3. replace_shot supports both keep-duration (0f delta) and ripple (+30f / -30f) with exact Undo", () => {
    const { ir: orig } = readTimelineFile(SAMPLE_CAPCUT);
    const v1 = orig.tracks.find((t) => t.kind === "video")!;
    const shot0 = v1.clips[0]!; // 0–150f

    // 3a. keep-duration
    const keepPatch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-replace-keep",
      operations: [
        {
          op: "replace_shot",
          clipId: shot0.id,
          sourcePath: "/renders/clipforge_hook_v2.mp4",
          name: "Hook_Open_v2",
          fit: "keep-duration",
        },
      ],
    };
    expect(validateSchema(keepPatch)).toBe(true);
    const keepRes = applyTimelinePatch(orig, keepPatch);
    expect(validateSchema(keepRes.inversePatch)).toBe(true);
    expect(keepRes.frameDelta).toBe(0);
    const replaced0 = keepRes.ir.tracks.find((t) => t.id === v1.id)!.clips[0]!;
    expect(replaced0.sourcePath).toBe("/renders/clipforge_hook_v2.mp4");
    expect(replaced0.name).toBe("Hook_Open_v2");
    expect(compareRational(replaced0.timelineOut, shot0.timelineOut)).toBe(0);
    expectTimelinesFrameEqual(applyTimelinePatch(keepRes.ir, keepRes.inversePatch).ir, orig);

    // 3b. ripple (+30f longer) — also verify manifest serialization works cleanly when spanning subtitles split
    const rippleLongPatch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-replace-ripple-grow",
      operations: [
        {
          op: "replace_shot",
          clipId: shot0.id,
          mediaPath: "/renders/clipforge_hook_extended.mp4",
          name: "Hook_Extended",
          durationFrames: 180,
          fit: "ripple",
        },
      ],
    };
    expect(validateSchema(rippleLongPatch)).toBe(true);
    const growRes = applyTimelinePatch(orig, rippleLongPatch, { targetFormat: "manifest" });
    expect(growRes.frameDelta).toBe(30);
    expect(growRes.after.totalFrames).toBe(growRes.before.totalFrames + 30);
    expect(JSON.parse(growRes.output.content).schema_version).toBe("1.0");
    expectTimelinesFrameEqual(
      applyTimelinePatch(growRes.ir, growRes.inversePatch, { targetFormat: "manifest" }).ir,
      orig
    );

    // 3c. ripple (-30f shorter)
    const rippleShortPatch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-replace-ripple-shrink",
      operations: [
        {
          op: "replace_shot",
          clipId: shot0.id,
          source_uri: "/renders/clipforge_hook_tight.mp4",
          name: "Hook_Tight",
          durationFrames: 120,
          fit: "ripple",
        },
      ],
    };
    const shrinkRes = applyTimelinePatch(orig, rippleShortPatch);
    expect(shrinkRes.frameDelta).toBe(-30);
    expectTimelinesFrameEqual(applyTimelinePatch(shrinkRes.ir, shrinkRes.inversePatch).ir, orig);
  });

  it("4. attach_dub_track attaches RevCut-compatible multi-language dub tracks with channel metadata & exact Undo", () => {
    const { ir: orig } = readTimelineFile(SAMPLE_CAPCUT);
    const patch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-revcut-dub",
      source: "revcut@1.0",
      operations: [
        {
          op: "attach_dub_track",
          language: "ja-JP",
          name: "RevCut Dub · JA-JP",
          channels: 2,
          channelLayout: "stereo",
          sampleRate: 48000,
          muteOriginalVoiceover: true,
          duckOriginalDb: -6,
          segments: [
            {
              id: "ja-utt-1",
              name: "JP Line 1",
              sourcePath: "dubs/ja_001.wav",
              startTimecode: "00:00:00:15",
              endTimecode: "00:00:04:15",
              dialogueId: "dlg-001",
              speaker: "host",
            },
            {
              id: "ja-utt-2",
              name: "JP Line 2",
              sourcePath: "dubs/ja_002.wav",
              startTimecode: "00:00:05:00",
              endTimecode: "00:00:10:00",
              dialogueId: "dlg-002",
              speaker: "host",
            },
          ],
        },
      ],
    };
    expect(validateSchema(patch)).toBe(true);

    const applied = applyTimelinePatch(orig, patch);
    expect(validateSchema(applied.inversePatch)).toBe(true);
    expect(applied.after.trackCount).toBe(orig.tracks.length + 1);
    const dubTrack = applied.ir.tracks.find((t) => t.id === "dub-ja-jp")!;
    expect(dubTrack).toBeTruthy();
    expect(dubTrack.clips.length).toBe(2);
    expect((dubTrack.metadata?.dub as Record<string, unknown>).channelLayout).toBe("stereo");
    expect((dubTrack.metadata?.dub as Record<string, unknown>).sampleRate).toBe(48000);
    // Original voiceover was muted
    expect(applied.ir.tracks.find((t) => t.kind === "voiceover" && t.id !== "dub-ja-jp")!.muted).toBe(true);

    // Exact Undo restores removed dub track, removed assets, and un-mutes/un-ducks original tracks
    const undone = applyTimelinePatch(applied.ir, applied.inversePatch);
    expectTimelinesFrameEqual(undone.ir, orig);
  });

  it("5. apply_qc_fix translates ClipForge video-qc tail freeze & head black findings deterministically with exact Undo", () => {
    const { ir: orig } = readTimelineFile(SAMPLE_CAPCUT);
    const origFrames = toFrames(computeTimelineDuration(orig), orig.fps);

    const patch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "test-qc-fix",
      source: "clipforge-video-qc@0.20.0",
      operations: [
        {
          op: "apply_qc_fix",
          qcReport: {
            tool: "clipforge video-qc",
            findings: [
              { id: "qc-1", type: "head_black", durationFrames: 6, severity: "red" },
              { id: "qc-2", type: "tail_freeze", durationFrames: 14, severity: "red" },
            ],
          },
          strategy: "ripple",
        },
      ],
    };
    expect(validateSchema(patch)).toBe(true);

    const applied = applyTimelinePatch(orig, patch);
    expect(validateSchema(applied.inversePatch)).toBe(true);
    expect(applied.frameDelta).toBe(-20);
    expect(applied.after.totalFrames).toBe(origFrames - 20);
    expect(applied.operations[0]!.translatedFixes?.length).toBe(2);

    // Exact Undo
    const undone = applyTimelinePatch(applied.ir, applied.inversePatch);
    expectTimelinesFrameEqual(undone.ir, orig);
  });

  it("6. compound 5-op patch satisfies apply(inverse(apply(T))) === T and validates cleanly in Python OTIO 0.18.1", () => {
    const { ir: orig } = readTimelineFile(SAMPLE_CAPCUT);
    const v1 = orig.tracks.find((t) => t.kind === "video")!;
    const shot0 = v1.clips[0]!;
    const shot2 = v1.clips[2]!;

    const compoundPatch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      patchId: "compound-5op-e2e",
      description: "Full 5-operation Agent edit sequence",
      source: "clipforge@0.20.0",
      operations: [
        { op: "split_at", clipId: shot0.id, frame: 75 },
        {
          op: "replace_shot",
          clipId: `${shot0.id}-R`,
          sourcePath: "media/retake_b.mp4",
          name: "Hook_Part2_Retake",
          fit: "keep-duration",
        },
        { op: "ripple_delete", clipId: shot2.id },
        {
          op: "attach_dub_track",
          language: "en-US",
          sourcePath: "dubs/en_us_master.wav",
          startTimecode: "00:00:00:00",
          channels: 2,
          channelLayout: "stereo",
          sampleRate: 48000,
        },
        {
          op: "apply_qc_fix",
          finding: { id: "qc-tail", type: "tail_freeze", durationFrames: 12 },
          strategy: "ripple",
        },
      ],
    };
    expect(validateSchema(compoundPatch)).toBe(true);

    const preview = previewTimelinePatch(orig, compoundPatch, { targetFormat: "otio" });
    expect(preview.dryRun).toBe(true);
    const applied = applyTimelinePatch(orig, compoundPatch, { targetFormat: "otio" });
    expect(applied.dryRun).toBe(false);
    expect(applied.after.totalFrames).toBe(preview.after.totalFrames);
    expect(validateSchema(applied.inversePatch)).toBe(true);

    // Compound exact Undo: apply(inverse(apply(T))) === T
    const undone = applyTimelinePatch(applied.ir, applied.inversePatch, { targetFormat: "otio" });
    expectTimelinesFrameEqual(undone.ir, orig);

    // Independent Python OpenTimelineIO 0.18.1 verification of patched .otio
    const otioPy = findOtioPython();
    if (otioPy) {
      const dir = mkdtempSync(join(tmpdir(), "cutbridge-patch-otio-"));
      try {
        const otioPath = join(dir, "patched.otio");
        writeFileSync(otioPath, applied.output.content, "utf8");
        const checkJson = execFileSync(
          otioPy,
          [
            "-c",
            [
              "import json, math, sys, opentimelineio as otio",
              "tl = otio.adapters.read_from_file(sys.argv[1])",
              "dur = tl.duration()",
              "frames = math.floor(dur.rescaled_to(30.0).value + 0.5)",
              "clips = list(tl.find_clips())",
              "print(json.dumps({'tracks': len(tl.tracks), 'clips': len(clips), 'frames': frames}))",
            ].join("; "),
            otioPath,
          ],
          { encoding: "utf8" }
        );
        const obs = JSON.parse(checkJson) as { tracks: number; clips: number; frames: number };
        expect(obs.frames).toBe(applied.after.totalFrames);
        expect(obs.tracks).toBeGreaterThanOrEqual(orig.tracks.length);
        expect(obs.clips).toBeGreaterThanOrEqual(flattenTrackClips(applied.ir).length - 5);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    } else if (process.env.CUTBRIDGE_REQUIRE_OTIO === "1") {
      throw new Error("CUTBRIDGE_REQUIRE_OTIO=1 set but Python opentimelineio==0.18.1 not found.");
    }
  });

  it("7. executes CLI `cutbridge patch` with --dry-run, --out, --inverse-out, multi-format export & Undo round-trip", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cutbridge-patch-cli-"));
    try {
      const { ir: baseIr } = readTimelineFile(SAMPLE_FCPXML);
      const baseFrames = toFrames(computeTimelineDuration(baseIr), baseIr.fps);
      const v1 = baseIr.tracks.find((t) => t.kind === "video")!;
      const firstClip = v1.clips[0]!;
      const mid =
        toFrames(firstClip.timelineIn, baseIr.fps) +
        Math.floor((toFrames(firstClip.timelineOut, baseIr.fps) - toFrames(firstClip.timelineIn, baseIr.fps)) / 2);

      const patchPath = join(dir, "edit.patch.json");
      writeFileSync(
        patchPath,
        JSON.stringify(
          {
            schema: TIMELINE_PATCH_SCHEMA,
            patchId: "cli-roundtrip",
            operations: [
              { op: "split_at", clipId: firstClip.id, frame: mid },
              { op: "ripple_delete", startFrame: baseFrames - 15, endFrame: baseFrames },
            ],
          },
          null,
          2
        )
      );

      // Dry-run writes nothing
      const dryOut = join(dir, "should-not-exist.otio");
      expect(
        await runCli(["patch", SAMPLE_FCPXML, "--patch", patchPath, "--to", "otio", "--out", dryOut, "--dry-run", "--json"])
      ).toBe(0);
      expect(existsSync(dryOut)).toBe(false);

      // Real apply across otio + inverse-out
      const patchedOtio = join(dir, "patched.otio");
      const undoPath = join(dir, "undo.patch.json");
      expect(
        await runCli([
          "patch",
          SAMPLE_FCPXML,
          "--patch",
          patchPath,
          "--to",
          "otio",
          "--out",
          patchedOtio,
          "--inverse-out",
          undoPath,
          "--json",
        ])
      ).toBe(0);
      expect(existsSync(patchedOtio)).toBe(true);
      expect(existsSync(undoPath)).toBe(true);

      const patchedIr = readTimelineFile(patchedOtio).ir;
      expect(toFrames(computeTimelineDuration(patchedIr), patchedIr.fps)).toBe(baseFrames - 15);

      // Replay undo.patch.json via CLI `cutbridge patch`
      const restoredOtio = join(dir, "restored.otio");
      expect(
        await runCli(["patch", patchedOtio, "--patch", undoPath, "--to", "otio", "--out", restoredOtio])
      ).toBe(0);
      const restoredIr = readTimelineFile(restoredOtio).ir;
      expect(toFrames(computeTimelineDuration(restoredIr), restoredIr.fps)).toBe(baseFrames);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("8. rejects malformed patch schemas cleanly via validateTimelinePatch", () => {
    expect(() => validateTimelinePatch({ schema: "bad.v0", operations: [] })).toThrow(/Unsupported timeline patch schema/);
    expect(() =>
      validateTimelinePatch({ schema: TIMELINE_PATCH_SCHEMA, operations: [{ op: "split_at" }] })
    ).toThrow(/split_at/);
    expect(() =>
      validateTimelinePatch({
        schema: TIMELINE_PATCH_SCHEMA,
        operations: [{ op: "ripple_delete", startFrame: 20, endFrame: 10 }],
      })
    ).toThrow(/invalid frame range/);
  });

  it("9. exports applyTimelinePatch & previewTimelinePatch cleanly in docs/assets/cutbridge-browser.js VM", () => {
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
      BROWSER_VERSION: string;
      BUILTIN_SAMPLES: Array<{ id: string; fileName: string; content: string }>;
      parseTimeline: (content: string, opts?: Record<string, unknown>) => TimelineIR;
      applyTimelinePatch: typeof applyTimelinePatch;
      previewTimelinePatch: typeof previewTimelinePatch;
    };

    expect(CB.BROWSER_VERSION).toBe("0.9.0");
    const sample = CB.BUILTIN_SAMPLES.find((s) => s.id === "capcut-sample")!;
    const ir = CB.parseTimeline(sample.content, { fileName: sample.fileName });
    const firstClip = ir.tracks[0]!.clips[0]!;
    const patch: TimelinePatchV1 = {
      schema: TIMELINE_PATCH_SCHEMA,
      operations: [{ op: "split_at", clipId: firstClip.id, frame: 60 }],
    };
    const prev = CB.previewTimelinePatch(ir, patch);
    expect(prev.dryRun).toBe(true);
    const app = CB.applyTimelinePatch(ir, patch);
    const undone = CB.applyTimelinePatch(app.ir, app.inversePatch);
    expect(undone.after.totalFrames).toBe(app.before.totalFrames);
    expect(undone.after.clipCount).toBe(app.before.clipCount);
  });
});
