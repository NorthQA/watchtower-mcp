/** A stand-in for the hosted /mcp: stateless Streamable HTTP, Bearer auth, the package's own tool definitions. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { SERVER_INSTRUCTIONS, toolNames, tools, type ToolName } from "../src/definitions.js";

export const TOKEN = "wtp_test_0123456789abcdef";

export const RUN = {
  id: "run_1",
  date: "2026-12-14",
  environment: "staging",
  branch: "main",
  counts: { pass: 9, fail: 1, skipped: 0, total: 10 },
  verdict: "NO-GO",
  link: "https://app.example.test/dashboard/reports?run=run_1",
};

function answer(name: ToolName, args: Record<string, unknown>): CallToolResult {
  const ok = (data: unknown): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
  if (args.runId === "missing") return { isError: true, content: [{ type: "text", text: "No run missing in this workspace." }] };
  if (name === "list_runs") return ok({ total: 1, runs: [RUN] });
  return ok({ tool: name, args });
}

export interface FakeWatchtower {
  url: string;
  calls: { name: ToolName; args: Record<string, unknown> }[];
  requests: () => number;
  close: () => Promise<void>;
}

export async function startFakeWatchtower(opts: { readOnly?: boolean } = {}): Promise<FakeWatchtower> {
  const calls: FakeWatchtower["calls"] = [];
  let requests = 0;
  const http = createServer(async (req, res) => {
    requests++;
    if (req.method !== "POST") return void res.writeHead(405).end();
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      return void res
        .writeHead(401, { "Content-Type": "application/json", "WWW-Authenticate": 'Bearer error="invalid_token"' })
        .end(JSON.stringify({ error: "invalid_token" }));
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    const server = new McpServer({ name: "watchtower", version: "1.0.0" }, { instructions: SERVER_INSTRUCTIONS });
    for (const name of toolNames) {
      const def = tools[name];
      if (opts.readOnly && !def.annotations.readOnlyHint) continue;
      server.registerTool(
        name,
        { title: def.title, description: def.description, inputSchema: def.inputSchema, annotations: def.annotations },
        (async (args: Record<string, unknown>) => {
          calls.push({ name, args });
          return answer(name, args);
        }) as never,
      );
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const { port } = http.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    calls,
    requests: () => requests,
    close: () => new Promise((resolve) => http.close(() => resolve())),
  };
}