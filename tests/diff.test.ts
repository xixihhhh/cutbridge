import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { diffTimelines, formatDiffTerminal, renderDiffHtml } from "../src/core/diff.js";
import { readTimelineFile } from "../src/core/formats.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

describe("Cross-format Visual Timeline git diff engine", () => {
  it("accurately diffs CapCut draft vs edited DaVinci Resolve FCPXML", () => {
    const { ir: oldIr } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const { ir: newIr } = readTimelineFile(SAMPLE_FCPXML);

    const diff = diffTimelines(oldIr, newIr);

    expect(diff.oldSummary.format).toBe("capcut");
    expect(diff.newSummary.format).toBe("fcpxml");
    expect(diff.durationDeltaSec).toBe(-3);

    // Removed blooper clip & old waveform overlay
    expect(diff.changes.some((c) => c.kind === "removed" && c.clipName === "Bloopers_Filler.mov")).toBe(true);
    // Added Resolve color grade B-roll
    expect(diff.changes.some((c) => c.kind === "added" && c.clipName === "Resolve_Color_Grade_Broll.mov")).toBe(true);

    // Modified speed ramp on Studio_Demo_A.mov (1.5x -> 1.25x)
    const demoChange = diff.changes.find((c) => c.clipName === "Studio_Demo_A.mov");
    expect(demoChange?.kind).toBe("modified");
    expect(demoChange?.deltas.some((d) => d.field === "speed" && d.before === "1.5x")).toBe(true);

    // Modified BGM volume (-12dB -> -15dB)
    const bgmChange = diff.changes.find((c) => c.clipName === "Midnight_Synth_BGM.wav");
    expect(bgmChange?.kind).toBe("modified");
    expect(bgmChange?.deltas.some((d) => d.field === "volume_db")).toBe(true);

    // Modified subtitle text diff
    expect(diff.stats.subtitleChanges).toBeGreaterThanOrEqual(2);

    // Added Resolve approval marker
    expect(
      diff.markerChanges.some((m) => m.kind === "added" && m.name === "Client Approved Cut v2")
    ).toBe(true);

    // Terminal & self-contained HTML output
    const term = formatDiffTerminal(diff, false);
    expect(term).toContain("cutbridge diff");
    expect(term).toContain("Bloopers_Filler.mov");
    expect(term).toContain("Resolve_Color_Grade_Broll.mov");

    const html = renderDiffHtml(diff);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("CutBridge Visual Timeline Diff");
    expect(html).toContain("Resolve_Color_Grade_Broll.mov");
  });

  it("renders Cinema Grading Suite HTML diff with Graphite/Alabaster theme toggle and zero legacy purple/navy", () => {
    const { ir: oldIr } = readTimelineFile(SAMPLE_CAPCUT_DIR);
    const { ir: newIr } = readTimelineFile(SAMPLE_FCPXML);
    const html = renderDiffHtml(diffTimelines(oldIr, newIr));
    expect(html).toContain("#09090B");
    expect(html).toContain("#F7F6F2");
    expect(html).toContain("#F97316");
    expect(html).toContain('id="theme-toggle"');
    expect(html).not.toContain("#0b1020");
    expect(html).not.toContain("#a855f7");
    expect(html).not.toContain("#8b5cf6");
    expect(html).not.toContain("#ec4899");
  });

  it("reports zero changes when diffing a timeline against itself", () => {
    const { ir } = readTimelineFile(SAMPLE_FCPXML);
    const diff = diffTimelines(ir, ir);
    expect(diff.changes.length).toBe(0);
    expect(diff.markerChanges.length).toBe(0);
    expect(diff.durationDeltaSec).toBe(0);
    expect(formatDiffTerminal(diff, false)).toContain("semantically identical");
  });
});
