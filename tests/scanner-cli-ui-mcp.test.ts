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

describe("Local Draft Scanner, CLI, Web UI Server & MCP Protocol", () => {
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

  it("runs CLI commands (inspect, convert, diff --html, subtitles, scan) end-to-end", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "cutbridge-cli-"));
    try {
      const fcpOut = join(outDir, "out.fcpxml");
      const diffHtmlOut = join(outDir, "diff.html");
      const srtOut = join(outDir, "captions.srt");
      const capOut = join(outDir, "new-capcut-draft");

      expect(await runCli(["inspect", SAMPLE_CAPCUT_DIR, "--json"])).toBe(0);
      expect(await runCli(["convert", SAMPLE_CAPCUT_DIR, "--to", "fcpxml", "-o", fcpOut])).toBe(0);
      expect(existsSync(fcpOut)).toBe(true);
      expect(readFileSync(fcpOut, "utf8")).toContain('<fcpxml version="1.10">');

      expect(await runCli(["convert", SAMPLE_FCPXML, "--to", "capcut", "-o", capOut])).toBe(0);
      expect(existsSync(join(capOut, "draft_content.json"))).toBe(true);
      expect(existsSync(join(capOut, "draft_meta_info.json"))).toBe(true);

      expect(await runCli(["diff", SAMPLE_CAPCUT_DIR, SAMPLE_FCPXML, "--html", diffHtmlOut])).toBe(0);
      expect(existsSync(diffHtmlOut)).toBe(true);
      expect(readFileSync(diffHtmlOut, "utf8")).toContain("CutBridge Visual Timeline Diff");

      expect(await runCli(["subtitles", SAMPLE_CAPCUT_DIR, "-o", srtOut])).toBe(0);
      expect(readFileSync(srtOut, "utf8")).toContain("00:00:00,300 --> 00:00:04,500");

      expect(await runCli(["scan", resolve("examples"), "--json"])).toBe(0);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("serves local Web Inspector UI and JSON endpoints cleanly", async () => {
    const server = await startUiServer({ port: 0, host: "127.0.0.1" });
    try {
      const health = await fetch(`${server.url}/api/health`).then((r) => r.json() as Promise<{ ok: boolean }>);
      expect(health.ok).toBe(true);

      const pageHtml = await fetch(`${server.url}/`).then((r) => r.text());
      expect(pageHtml).toContain("CutBridge Studio");

      const sample = (await fetch(`${server.url}/api/sample`).then((r) => r.json())) as {
        rawContent: string;
        inspected: { summary: { sourceFormat: string } };
      };
      expect(sample.inspected.summary.sourceFormat).toBe("capcut");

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

  it("handles MCP JSON-RPC 2.0 handshake and all 5 agent tools", async () => {
    const init = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect((init?.result as { serverInfo: { name: string } }).serverInfo.name).toBe("cutbridge");

    const list = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = (list?.result as { tools: typeof CUTBRIDGE_MCP_TOOLS }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      "inspect_timeline",
      "convert_timeline",
      "diff_timelines",
      "extract_subtitles",
      "scan_local_drafts",
    ]);

    const inspectCall = await handleMcpMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "inspect_timeline", arguments: { inputPath: SAMPLE_CAPCUT_DIR } },
    });
    const inspectText = ((inspectCall?.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(inspectText).sourceFormat).toBe("capcut");

    const convertCall = await handleMcpMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "convert_timeline",
        arguments: { inputPath: SAMPLE_CAPCUT_DIR, targetFormat: "otio" },
      },
    });
    const convertText = ((convertCall?.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(convertText).content).toContain("Timeline.1");

    const diffCall = await handleMcpMessage({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "diff_timelines",
        arguments: { oldPath: SAMPLE_CAPCUT_DIR, newPath: SAMPLE_FCPXML },
      },
    });
    const diffText = ((diffCall?.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(diffText).stats.removed).toBeGreaterThanOrEqual(1);

    const subCall = await handleMcpMessage({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "extract_subtitles",
        arguments: { inputPath: SAMPLE_CAPCUT_DIR, format: "vtt" },
      },
    });
    const subText = ((subCall?.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(subText).cueCount).toBe(5);

    const scanCall = await handleMcpMessage({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: {
        name: "scan_local_drafts",
        arguments: { rootDir: resolve("examples") },
      },
    });
    const scanText = ((scanCall?.result as { content: Array<{ text: string }> }).content[0]!).text;
    expect(JSON.parse(scanText).drafts.length).toBe(1);
  });

  it("speaks real stdio JSON-RPC 2.0 via spawned `node dist/cli.js mcp`", async () => {
    const cliDist = resolve("dist/cli.js");
    expect(existsSync(cliDist)).toBe(true);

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
        if (out.length >= 2) {
          child.kill();
          resolvePromise(out);
        }
      });

      child.on("error", reject);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" })}\n`);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);
      child.stdin.end();
    });

    expect(responses.length).toBe(2);
    expect((responses[0]!.result as { serverInfo: { name: string } }).serverInfo.name).toBe("cutbridge");
    expect((responses[1]!.result as { tools: unknown[] }).tools.length).toBe(5);
  });
});
