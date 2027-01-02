import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { scanLocalDrafts } from "../src/core/scanner.js";
import { CUTBRIDGE_MCP_TOOLS, handleMcpMessage } from "../src/mcp/protocol.js";
import { startUiServer } from "../src/ui/server.js";

const SAMPLE_CAPCUT_DIR = resolve("examples/sample-capcut-draft");
const SAMPLE_FCPXML = resolve("examples/sample-edited.fcpxml");

describe("Local Draft Scanner, CLI v0.9.1, Cinema Studio Web UI & 16-Tool MCP Server", () => {
  it("scans plaintext, encrypted, and template.json-fallback CapCut draft folders", () => {
    const root = mkdtempSync(join(tmpdir(), "cutbridge-scan-"));
    try {
      const okDir = join(root, "PlainDraft");
      const encDir = join(root, "EncryptedDraft");
      const fbDir = join(root, "EncryptedWithFallback");
      mkdirSync(okDir);
      mkdirSync(encDir);
      mkdirSync(fbDir);

      const sampleJson = readFileSync(join(SAMPLE_CAPCUT_DIR, "draft_content.json"), "utf8");
      writeFileSync(join(okDir, "draft_content.json"), sampleJson);
      writeFileSync(join(encDir, "draft_content.json"), "U2FsdGVkX19lbmNyeXB0ZWQtY2FwY3V0LWRyYWZ0LWRhdGE=");
      writeFileSync(join(fbDir, "draft_content.json"), "U2FsdGVkX19lbmNyeXB0ZWQtY2FwY3V0LWRyYWZ0LWRhdGE=");
      writeFileSync(join(fbDir, "template.json"), sampleJson);

      const res = scanLocalDrafts(root);
      expect(res.drafts.length).toBe(3);
      expect(res.drafts.find((d) => d.folderPath === okDir)?.status).toBe("ready");
      expect(res.drafts.find((d) => d.folderPath === encDir)?.status).toBe("encrypted");
      expect(res.drafts.find((d) => d.folderPath === fbDir)?.status).toBe("encrypted_with_fallback");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("runs core CLI commands (inspect, convert, diff --html, subtitles srt/ass, scan) end-to-end", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "cutbridge-cli-"));
    try {
      const fcpOut = join(outDir, "out.fcpxml");
      const diffHtmlOut = join(outDir, "diff.html");
      const srtOut = join(outDir, "captions.srt");
      const assOut = join(outDir, "captions.ass");
      const capOut = join(outDir, "new-capcut-draft");

      expect(await runCli(["inspect", SAMPLE_CAPCUT_DIR, "--json"])).toBe(0);
      expect(await runCli(["convert", SAMPLE_CAPCUT_DIR, "--to", "fcpxml", "-o", fcpOut])).toBe(0);
      expect(existsSync(fcpOut)).toBe(true);
      expect(readFileSync(fcpOut, "utf8")).toContain('<fcpxml version="1.10">');

      expect(await runCli(["convert", SAMPLE_FCPXML, "--to", "capcut", "-o", capOut])).toBe(0);
      expect(existsSync(join(capOut, "draft_content.json"))).toBe(true);
      expect(existsSync(join(capOut, "draft_meta_info.json"))).toBe(true);

      expect(await runCli(["diff", SAMPLE_CAPCUT_DIR, SAMPLE_FCPXML, "--html", diffHtmlOut])).toBe(0);
      const diffHtml = readFileSync(diffHtmlOut, "utf8");
      expect(diffHtml).toContain("CutBridge Visual Timeline Diff");
      expect(diffHtml).toContain("#09090B");
      expect(diffHtml).toContain("#F7F6F2");
      expect(diffHtml).not.toContain("#a855f7");
      expect(diffHtml).not.toContain("#ec4899");

      expect(await runCli(["subtitles", SAMPLE_CAPCUT_DIR, "-o", srtOut])).toBe(0);
      expect(readFileSync(srtOut, "utf8")).toContain("00:00:00,300 --> 00:00:04,500");

      expect(await runCli(["subtitles", SAMPLE_CAPCUT_DIR, "--format", "ass", "-o", assOut])).toBe(0);
      expect(readFileSync(assOut, "utf8")).toContain("[V4+ Styles]");

      expect(await runCli(["scan", resolve("examples"), "--json"])).toBe(0);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("runs v0.2.0 CLI commands (lint, transform, concat, batch, inject-subs, markers) end-to-end", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "cutbridge-cli-v020-"));
    try {
      expect(await runCli(["lint", SAMPLE_CAPCUT_DIR, "--json"])).toBe(0);

      const transformedOut = join(outDir, "vertical.fcpxml");
      expect(
        await runCli([
          "transform",
          SAMPLE_CAPCUT_DIR,
          "--fps",
          "24",
          "--aspect",
          "9:16",
          "--reframe",
          "fill",
          "--only",
          "video,subtitle",
          "--to",
          "fcpxml",
          "-o",
          transformedOut,
        ])
      ).toBe(0);
      expect(readFileSync(transformedOut, "utf8")).toContain('width="1080" height="1920"');

      const concatOut = join(outDir, "concat.fcpxml");
      expect(
        await runCli(["concat", SAMPLE_CAPCUT_DIR, SAMPLE_FCPXML, "--to", "fcpxml", "-o", concatOut])
      ).toBe(0);
      expect(readFileSync(concatOut, "utf8")).toContain("[Chapter 2]");

      const subsPath = join(outDir, "custom.srt");
      writeFileSync(subsPath, "1\n00:00:01,000 --> 00:00:03,500\nInjected via CLI!\n");
      const subbedOut = join(outDir, "subbed.fcpxml");
      expect(
        await runCli(["inject-subs", SAMPLE_FCPXML, subsPath, "--to", "fcpxml", "-o", subbedOut])
      ).toBe(0);
      expect(readFileSync(subbedOut, "utf8")).toContain("Injected via CLI!");

      const markersCsv = join(outDir, "markers.csv");
      expect(await runCli(["markers", "export", SAMPLE_FCPXML, "-o", markersCsv])).toBe(0);
      expect(readFileSync(markersCsv, "utf8")).toContain("Client Approved Cut v2");

      const markedOut = join(outDir, "marked.fcpxml");
      expect(
        await runCli(["markers", "import", SAMPLE_CAPCUT_DIR, markersCsv, "--to", "fcpxml", "-o", markedOut])
      ).toBe(0);
      expect(readFileSync(markedOut, "utf8")).toContain("Client Approved Cut v2");
      expect(await runCli(["markers", "list", SAMPLE_FCPXML, "--json"])).toBe(0);

      const batchIn = join(outDir, "batch-in");
      const batchOut = join(outDir, "batch-out");
      mkdirSync(batchIn);
      writeFileSync(join(batchIn, "a.fcpxml"), readFileSync(SAMPLE_FCPXML, "utf8"));
      expect(await runCli(["batch", batchIn, "--to", "otio", "--out-dir", batchOut])).toBe(0);
      expect(existsSync(join(batchOut, "a.otio"))).toBe(true);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("serves upgraded Cinema Grading Suite Studio UI & all v0.2.0 API endpoints cleanly", async () => {
    const server = await startUiServer({ port: Number(process.env.CUTBRIDGE_TEST_PORT ?? 0), host: "127.0.0.1" });
    try {
      const health = (await fetch(`${server.url}/api/health`).then((r) => r.json())) as {
        ok: boolean;
        version: string;
      };
      expect(health.ok).toBe(true);
      expect(health.version).toBe("0.9.1");

      const pageHtml = await fetch(`${server.url}/`).then((r) => r.text());
      expect(pageHtml).toContain("CutBridge Studio");
      expect(pageHtml).toContain("zoom-slider");
      expect(pageHtml).toContain("playhead-tc");
      expect(pageHtml).toContain("btn-lint-overlay");
      expect(pageHtml).toContain("subtitle-table-body");
      // Strict Cinema Grading Suite visual checks: ZERO navy/purple/pink
      expect(pageHtml).not.toContain("#0b1020");
      expect(pageHtml).not.toContain("#a855f7");
      expect(pageHtml).not.toContain("#ec4899");

      const sample = (await fetch(`${server.url}/api/sample`).then((r) => r.json())) as {
        rawContent: string;
        inspected: {
          summary: { sourceFormat: string };
          lintReport: { passed: boolean };
        };
      };
      expect(sample.inspected.summary.sourceFormat).toBe("capcut");
      expect(sample.inspected.lintReport.passed).toBe(true);

      const lintRes = (await fetch(`${server.url}/api/lint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: sample.rawContent, fileName: "draft_content.json" }),
      }).then((r) => r.json())) as { passed: boolean; errorCount: number };
      expect(lintRes.passed).toBe(true);
      expect(lintRes.errorCount).toBe(0);

      const subEdit = (await fetch(`${server.url}/api/update-subtitles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: sample.rawContent,
          fileName: "draft_content.json",
          targetFormat: "fcpxml",
          subtitles: [{ id: "s1", startSec: 1, endSec: 4, text: "Edited live in CutBridge Studio!" }],
        }),
      }).then((r) => r.json())) as { inspected: { summary: { subtitleCount: number } } };
      expect(subEdit.inspected.summary.subtitleCount).toBe(1);

      const markersRes = (await fetch(`${server.url}/api/markers-csv`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: sample.rawContent, fileName: "draft_content.json" }),
      }).then((r) => r.json())) as { csv: string; count: number };
      expect(markersRes.count).toBeGreaterThanOrEqual(1);
      expect(markersRes.csv).toContain("Hook Beat Drop");

      const converted = (await fetch(`${server.url}/api/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: sample.rawContent, fileName: "draft_content.json", to: "xmeml" }),
      }).then((r) => r.json())) as { format: string; content: string };
      expect(converted.format).toBe("xmeml");
      expect(converted.content).toContain('<xmeml version="4">');

      const sampleDiff = (await fetch(`${server.url}/api/sample-diff`).then((r) => r.json())) as {
        oldContent: string;
        oldName: string;
        newContent: string;
        newName: string;
      };
      const diffRes = (await fetch(`${server.url}/api/diff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oldContent: sampleDiff.oldContent,
          oldFileName: sampleDiff.oldName,
          newContent: sampleDiff.newContent,
          newFileName: sampleDiff.newName,
        }),
      }).then((r) => r.json())) as { diff: { stats: { added: number; removed: number } }; html: string };
      expect(diffRes.diff.stats.added).toBeGreaterThanOrEqual(1);
      expect(diffRes.diff.stats.removed).toBeGreaterThanOrEqual(1);
      expect(diffRes.html).toContain("CutBridge Visual Timeline Diff");
    } finally {
      await server.close();
    }
  });

  it("handles MCP JSON-RPC 2.0 handshake and all 16 agent tools", async () => {
    const init = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    const info = (init?.result as { serverInfo: { name: string; version: string } }).serverInfo;
    expect(info.name).toBe("cutbridge");
    expect(info.version).toBe("0.9.1");

    const list = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = (list?.result as { tools: typeof CUTBRIDGE_MCP_TOOLS }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      "inspect_timeline",
      "convert_timeline",
      "diff_timelines",
      "extract_subtitles",
      "scan_local_drafts",
      "lint_timeline",
      "transform_timeline",
      "concat_timelines",
      "inject_subtitles",
      "conform_timeline",
      "ripple_timeline",
      "verify_sync",
      "repair_timeline",
      "preview_timeline_patch",
      "apply_timeline_patch",
      "verify_provenance",
    ]);
    for (const tool of tools) {
      expect(typeof tool.annotations?.title).toBe("string");
      expect(tool.annotations.title.length).toBeGreaterThan(0);
      expect(typeof tool.annotations?.readOnlyHint).toBe("boolean");
      expect(typeof tool.annotations?.destructiveHint).toBe("boolean");
      expect(typeof tool.annotations?.idempotentHint).toBe("boolean");
      expect(typeof tool.annotations?.openWorldHint).toBe("boolean");
    }

    const callTool = async (id: number, name: string, args: Record<string, unknown>) => {
      const resp = await handleMcpMessage({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: args },
      });
      const res = resp?.result as { content: Array<{ text: string }>; isError: boolean };
      expect(res.isError).toBe(false);
      return JSON.parse(res.content[0]!.text) as Record<string, unknown>;
    };

    expect((await callTool(3, "inspect_timeline", { inputPath: SAMPLE_CAPCUT_DIR })).sourceFormat).toBe("capcut");
    expect(
      String((await callTool(4, "convert_timeline", { inputPath: SAMPLE_CAPCUT_DIR, targetFormat: "otio" })).content)
    ).toContain("Timeline.1");
    expect(
      ((await callTool(5, "diff_timelines", { oldPath: SAMPLE_CAPCUT_DIR, newPath: SAMPLE_FCPXML })).stats as {
        removed: number;
      }).removed
    ).toBeGreaterThanOrEqual(1);
    expect(
      (await callTool(6, "extract_subtitles", { inputPath: SAMPLE_CAPCUT_DIR, format: "ass" })).cueCount
    ).toBe(5);
    expect(
      ((await callTool(7, "scan_local_drafts", { rootDir: resolve("examples") })).drafts as unknown[]).length
    ).toBe(1);
    expect((await callTool(8, "lint_timeline", { inputPath: SAMPLE_CAPCUT_DIR })).passed).toBe(true);

    const tf = await callTool(9, "transform_timeline", {
      inputPath: SAMPLE_CAPCUT_DIR,
      targetFps: "24",
      aspectRatio: "9:16",
      reframeMode: "fill",
      onlyTracks: ["video", "subtitle"],
      targetFormat: "fcpxml",
    });
    expect(String(tf.content)).toContain('width="1080" height="1920"');

    const cc = await callTool(10, "concat_timelines", {
      inputPaths: [SAMPLE_CAPCUT_DIR, SAMPLE_FCPXML],
      targetFormat: "fcpxml",
    });
    expect(Number(cc.totalDurationSec)).toBeCloseTo(45, 1);

    const inj = await callTool(11, "inject_subtitles", {
      timelinePath: SAMPLE_FCPXML,
      subtitleContent: "1\n00:00:00,500 --> 00:00:02,500\nMCP injected caption\n",
      targetFormat: "fcpxml",
    });
    expect(inj.injectedCueCount).toBe(1);
    expect(String(inj.content)).toContain("MCP injected caption");

    const conf = await callTool(12, "conform_timeline", {
      inputPath: SAMPLE_FCPXML,
      targetFps: "24",
      targetFormat: "fcpxml",
    });
    expect((conf.targetFps as { frameDuration: string }).frameDuration).toBe("1/24s");
    expect((conf.diagnostics as { maxAvDriftMs: number }).maxAvDriftMs).toBe(0);
    expect(String(conf.content)).toContain('frameDuration="1/24s"');

    const rip = await callTool(13, "ripple_timeline", {
      inputPath: SAMPLE_FCPXML,
      atSec: 5,
      deltaSec: 2,
      targetFormat: "fcpxml",
    });
    expect((rip.stats as { operation: string }).operation).toBe("insert-gap");
    expect((rip.stats as { durationAfterSec: number }).durationAfterSec).toBeCloseTo(23, 2);

    const patchPayload = {
      schema: "cutbridge.timeline-patch.v1",
      patchId: "mcp-patch-test",
      operations: [{ op: "ripple_delete", startFrame: 0, endFrame: 30 }],
    };
    const prevPatch = await callTool(14, "preview_timeline_patch", {
      inputPath: SAMPLE_FCPXML,
      patch: patchPayload,
      targetFormat: "otio",
    });
    expect(prevPatch.dryRun).toBe(true);
    expect(prevPatch.frameDelta).toBe(-30);

    const appPatch = await callTool(15, "apply_timeline_patch", {
      inputPath: SAMPLE_FCPXML,
      patch: patchPayload,
      targetFormat: "otio",
    });
    expect(appPatch.dryRun).toBe(false);
    expect(String(appPatch.content)).toContain("Timeline.1");
    expect((appPatch.inversePatch as { schema: string }).schema).toBe("cutbridge.timeline-patch.v1");

    const provRes = await callTool(16, "verify_provenance", {
      timelinePath: SAMPLE_FCPXML,
      provenance: {
        schema: "clipforge.provenance.v1",
        disclosure: { ai_generated: true, declared: false, platforms: [] },
        shots: [],
      },
    });
    expect(provRes.grade).toBe("red");
  });

  it("prints exact version 0.9.1 via `node dist/cli.js --version`", async () => {
    const cliDist = resolve("dist/cli.js");
    expect(existsSync(cliDist)).toBe(true);
    const out = await new Promise<string>((resolvePromise, reject) => {
      const child = spawn(process.execPath, [cliDist, "--version"], { stdio: ["ignore", "pipe", "pipe"] });
      let buf = "";
      child.stdout.on("data", (d: Buffer) => {
        buf += d.toString("utf8");
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code !== 0) reject(new Error(`Exited with ${code}`));
        else resolvePromise(buf.trim());
      });
    });
    expect(out).toBe("0.9.1");
  });

  it("speaks real stdio JSON-RPC 2.0 via spawned `node dist/cli.js mcp` across all 16 tools", async () => {
    const cliDist = resolve("dist/cli.js");
    expect(existsSync(cliDist)).toBe(true);

    const requests = [
      { jsonrpc: "2.0", id: 1, method: "initialize" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "lint_timeline", arguments: { inputPath: SAMPLE_CAPCUT_DIR } },
      },
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "concat_timelines",
          arguments: { inputPaths: [SAMPLE_CAPCUT_DIR, SAMPLE_FCPXML], targetFormat: "otio" },
        },
      },
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "conform_timeline",
          arguments: { inputPath: SAMPLE_FCPXML, targetFps: "1001/24000s", targetFormat: "fcpxml" },
        },
      },
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "ripple_timeline",
          arguments: { inputPath: SAMPLE_FCPXML, atSec: 4.5, deltaSec: -2, targetFormat: "fcpxml" },
        },
      },
    ];

    const responses = await new Promise<Array<Record<string, unknown>>>((resolvePromise, reject) => {
      const child = spawn(process.execPath, [cliDist, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
      const out: Array<Record<string, unknown>> = [];
      let buf = "";

      child.stdout.on("data", (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (line.trim()) out.push(JSON.parse(line) as Record<string, unknown>);
        }
        if (out.length >= requests.length) {
          child.kill();
          resolvePromise(out);
        }
      });

      child.on("error", reject);
      for (const req of requests) {
        child.stdin.write(`${JSON.stringify(req)}\n`);
      }
      child.stdin.end();
    });

    expect(responses.length).toBe(6);
    expect((responses[0]!.result as { serverInfo: { name: string; version: string } }).serverInfo.version).toBe("0.9.1");
    const exposed = (responses[1]!.result as { tools: typeof CUTBRIDGE_MCP_TOOLS }).tools;
    expect(exposed).toEqual(CUTBRIDGE_MCP_TOOLS);
    expect(exposed.length).toBe(16);
    for (const tool of exposed) {
      expect(typeof tool.annotations?.readOnlyHint).toBe("boolean");
      expect(typeof tool.annotations?.destructiveHint).toBe("boolean");
      expect(typeof tool.annotations?.idempotentHint).toBe("boolean");
      expect(typeof tool.annotations?.openWorldHint).toBe("boolean");
    }
    expect(exposed.map((tool) => tool.name)).toContain("verify_sync");
    expect(exposed.map((tool) => tool.name)).toContain("repair_timeline");
    expect(exposed.map((tool) => tool.name)).toContain("preview_timeline_patch");
    expect(exposed.map((tool) => tool.name)).toContain("apply_timeline_patch");
    expect(exposed.map((tool) => tool.name)).toContain("verify_provenance");
    const lintText = ((responses[2]!.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(lintText).passed).toBe(true);
    const concatText = ((responses[3]!.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(concatText).totalDurationSec).toBe(45);
    const conformText = ((responses[4]!.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(conformText).targetFps.frameDuration).toBe("1001/24000s");
    expect(JSON.parse(conformText).diagnostics.maxAvDriftMs).toBe(0);
    const rippleText = ((responses[5]!.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(rippleText).stats.durationAfterSec).toBeCloseTo(19, 1);
  });
});
