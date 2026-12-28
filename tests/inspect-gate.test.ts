import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const cli = resolve("dist/cli.js");
const sample = readFileSync("examples/hotclip.shot-manifest.json", "utf8");
let cwd: string;

beforeEach(() => { cwd = mkdtempSync(join(tmpdir(), "cutbridge inspect ")); });
afterEach(() => { rmSync(cwd, { recursive: true, force: true }); });

function run(status: number, ...args: string[]) {
  const child = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", timeout: 10000 });
  expect(child.status, child.error?.message ?? child.stderr + child.stdout).toBe(status);
  return child;
}

describe("inspect from an empty working directory", () => {
  it("labels the 100-point structural check in JSON and in the terminal", () => {
    const args = ["inspect", "--example", "hotclip", "--to", "manifest"];
    const report = JSON.parse(run(0, ...args, "--json", "--fail-on-red").stdout);
    expect(report).toMatchObject({ mediaChecked: false, fidelityReport: { grade: "green", score: 100 } });
    expect(report.mediaCheckNote).toBe("structural check only; pass --check-media to verify media files");
    expect(report.mediaDiagnostics.assets[0].probe).toBe("not-requested");
    expect(run(0, ...args).stdout).toContain("mediaChecked: false — structural check only; pass --check-media to verify media files");
  });

  it("enforces the same gate for positional timeline files and rejects ambiguous media flags", () => {
    writeFileSync(join(cwd, "edit.json"), sample.replaceAll("/api/files/p/input.mp4", "absent.mov"));
    const args = ["inspect", "edit.json", "--to", "manifest", "--json"];
    expect(JSON.parse(run(0, ...args).stdout).mediaChecked).toBe(false);
    const report = JSON.parse(run(1, ...args, "--check-media", "--fail-on-red").stdout);
    expect(report).toMatchObject({ mediaChecked: true, fidelityReport: { grade: "red" } });
    expect(run(1, ...args, "--check-media=false").stderr).toContain("--check-media");
    expect(run(1, "lint", "edit.json", "--check-media", "--strict").stdout).toContain("offline-media");
  });

  it("prints the full red report before exiting and keeps blocking opt-in", () => {
    const args = ["inspect", "--example", "hotclip", "--to", "manifest", "--check-media"];
    const report = JSON.parse(run(1, ...args, "--fail-on-red", "--json").stdout);
    expect(report).toMatchObject({ mediaChecked: true, fidelityReport: { grade: "red", score: 78 } });
    expect(report.fidelityReport.items).toContainEqual(expect.objectContaining({ category: "media", level: "red" }));
    expect(run(0, ...args).stdout).toContain("mediaChecked: true");
    expect(run(1, ...args, "--strict", "--no-color").stdout).toContain("RED 78/100");
    const lint = JSON.parse(run(1, "lint", "--example", "hotclip", "--check-media", "--strict", "--json").stdout);
    expect(lint.issues).toContainEqual(expect.objectContaining({ ruleId: "offline-media", severity: "error" }));
  });

  it("blocks structural red even without --check-media and leaves yellow for review", () => {
    writeFileSync(join(cwd, "legacy.otio"), JSON.stringify({
      OTIO_SCHEMA: "Timeline.1", tracks: { OTIO_SCHEMA: "Stack.1", children: [{ OTIO_SCHEMA: "Sequence.1" }] },
    }));
    const report = JSON.parse(run(1, "inspect", "--fail-on-red", "legacy.otio", "--to", "otio", "--json").stdout);
    expect(report).toMatchObject({ mediaChecked: false, fidelityReport: { grade: "red" } });
    expect(run(0, "inspect", "--example", "capcut", "--to", "fcpxml", "--fail-on-red", "--no-color").stdout).toContain("YELLOW");
  });

  it("checks beside the timeline, rejecting a directory or a same-named file in cwd", () => {
    const project = join(cwd, "project");
    mkdirSync(project);
    const input = join(project, "edit.shot-manifest.json");
    writeFileSync(input, sample.replaceAll("/api/files/p/input.mp4", "input.mp4"));
    writeFileSync(join(cwd, "input.mp4"), "unrelated path");
    const args = ["inspect", input, "--to", "manifest", "--check-media", "--fail-on-red", "--json"];
    expect(JSON.parse(run(1, ...args).stdout).fidelityReport.grade).toBe("red");
    mkdirSync(join(project, "input.mp4"));
    expect(JSON.parse(run(1, ...args).stdout).fidelityReport.grade).toBe("red");
    rmSync(join(project, "input.mp4"), { recursive: true });
    writeFileSync(join(project, "input.mp4"), "presence check only");
    expect(JSON.parse(run(0, ...args).stdout)).toMatchObject({ mediaChecked: true, fidelityReport: { grade: "green" } });
    expect(JSON.parse(run(0, "lint", input, "--check-media", "--json").stdout).errorCount).toBe(0);
  });

  it("blocks missing shot references even when the importer creates no asset", () => {
    writeFileSync(join(cwd, "empty.json"), sample.replaceAll("/api/files/p/input.mp4", ""));
    const args = ["empty.json", "--check-media", "--json"];
    expect(JSON.parse(run(1, "inspect", ...args, "--to", "manifest", "--fail-on-red").stdout).fidelityReport.grade).toBe("red");
    expect(JSON.parse(run(1, "lint", ...args).stdout).errorCount).toBeGreaterThan(0);
  });

  it("uses packaged examples for conversion and rejects arbitrary or ambiguous paths", () => {
    run(0, "convert", "--example=capcut", "--to", "fcpxml", "-o", "sample.fcpxml");
    expect(readFileSync(join(cwd, "sample.fcpxml"), "utf8")).toContain("<fcpxml");
    expect(JSON.parse(run(0, "inspect", "--example", "fcpxml", "--json").stdout).sourceFormat).toBe("fcpxml");
    for (const key of ["../package.json", "constructor", "", "unknown"])
      expect(run(1, "inspect", "--example=" + key).stderr).toContain("--example");
    expect(run(1, "inspect", "sample.fcpxml", "--example", "hotclip").stderr).toContain("--example");
  });
});
