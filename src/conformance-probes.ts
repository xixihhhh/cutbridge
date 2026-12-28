/** Deterministic, offline probes. No user media and no external audio decoder. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TimelineIR } from "./core/ir.js";
import { lintTimeline } from "./core/linter.js";
import { diagnoseMedia } from "./core/media-diagnostics.js";
import { relinkTimelineMedia } from "./core/relink.js";
import { recommendation, syncFindings } from "./core/sync-fixes.js";
import { syncPlanFromTimeline, verifySyncPcm } from "./core/verify-sync.js";

export interface Probe {
  probe?: "offline" | "cards" | "stems";
  pcm?: "clean" | "wrong-track" | "late" | "early" | "duplicate";
}

export interface Finding {
  code: string;
  note: string;
  red?: boolean;
  seconds?: number;
  end?: number;
}

/** Reference beds are repeatable broadband noise, with a one-second handle on either side. */
function noise(length: number, seed: number) {
  const data = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed >>> 16) - 32768;
  }
  return data;
}

function checkSync(ir: TimelineIR, mode: Probe["pcm"], findings: Finding[]) {
  const rate = 48000;
  const plan = syncPlanFromTimeline(ir, rate);
  const [left, right] = plan.cuts;
  if (!left || !right || left.track === right.track) throw new Error("Expected two isolated microphones.");
  const a = noise(rate * 3, 48);
  const b = mode === "duplicate" ? a : noise(rate * 3, 73);
  const program = new Int16Array(rate * 2);
  const lag = mode === "late" ? 3840 : mode === "early" ? -3840 : 0;
  // Construct the delivery independently of the decoded EDL. Only the first cut is disturbed.
  program.set((mode === "wrong-track" ? b : a).subarray(rate - lag, 2 * rate - lag));
  program.set(b.subarray(rate, 2 * rate), rate);
  const report = verifySyncPcm(plan, { [left.track]: a, [right.track]: b }, program);
  for (const { cut, finding: f } of syncFindings(report)) {
    findings.push({ code: f.code, red: f.status === "fail", seconds: f.startSample / rate,
      end: f.endSample / rate, note: recommendation(f, cut) });
  }
  return {
    sampleRate: rate,
    status: report.status,
    offsets: report.cuts.map(c => c.audioOffsetSamples ?? null),
    windows: report.cuts.reduce((sum, c) => sum + c.windows, 0),
  };
}

export function probeInput(ir: TimelineIR, spec: Probe) {
  const findings: Finding[] = [];
  let candidates: string[] | undefined;
  const root = spec.probe && mkdtempSync(join(tmpdir(), "cutbridge-cards-"));
  try {
    let material = ir;
    if (root && spec.probe !== "offline") {
      // Different bytes under matching names. Only the candidate paths affect this test.
      for (const card of ["A", "B"]) {
        mkdirSync(join(root, card));
        const extension = spec.probe === "stems" && card === "B" ? ".mp4" : ".mov";
        writeFileSync(join(root, card, "take" + extension), "Synthetic card " + card, { flag: "wx" });
      }
      const relink = relinkTimelineMedia(ir, root, {}, { probeMedia: false });
      candidates = relink.ambiguous.flatMap(a => a.candidates.map(c => c.relativePath));
      if (relink.relinkedCount || candidates.length !== 2) throw new Error("Ambiguous media was not isolated.");
      material = relink.ir;
      findings.push({ code: "ambiguous-media", red: true, note: "Choose a card explicitly. " + candidates.join(" / ") });
    }
    for (const issue of lintTimeline(material, { checkMediaExists: !!root, mediaRoot: root }).issues) {
      if (issue.severity !== "info") findings.push({
        code: issue.ruleId, red: issue.severity === "error", seconds: issue.timeSec,
        end: issue.endSec, note: issue.suggestion || issue.message,
      });
    }
    for (const warning of diagnoseMedia(ir).warnings) findings.push({ code: warning.code, note: warning.message });
    const sync = spec.pcm && checkSync(ir, spec.pcm, findings);
    return { findings, candidates, sync };
  } finally {
    if (root) rmSync(root, { recursive: true, force: true });
  }
}
