/**
 * Stdio transport runner for `cutbridge mcp`.
 * Reads newline-delimited JSON-RPC 2.0 messages from stdin and writes responses to stdout.
 */
import { createInterface } from "node:readline";
import { type JsonRpcRequest, handleMcpMessage } from "./protocol.js";

export function startMcpStdioServer(): void {
  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        })}\n`
      );
      return;
    }

    const response = await handleMcpMessage(parsed);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}
