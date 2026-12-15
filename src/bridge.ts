import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { SERVER_INSTRUCTIONS, readTools, toolNames, tools, type ToolName } from "./definitions.js";
import { WatchtowerClient, scrub, type WatchtowerClientOptions } from "./client.js";
import { VERSION } from "./version.js";

export interface BridgeOptions extends WatchtowerClientOptions {
  /** List only the read tools (for read-only tokens, or to keep an assistant from starting runs or filing bugs). */
  readOnly?: boolean;
  /** Add your own tools next to Watchtower's: call server.registerTool(...) here. */
  extend?: (server: McpServer) => void;
}

/**
 * A local MCP server that offers Watchtower's tools and forwards each call to the hosted server.
 * Connect it to any transport, e.g. stdio for Claude Desktop (see cli.ts), and add your own
 * tools with `extend`.
 *
 * tools/list is answered from this package's definitions, so it works offline. The upstream
 * connection opens on the first call and is reused; if it fails, the next call tries again.
 */
export function createBridge(options: BridgeOptions): McpServer {
  const server = new McpServer({ name: "watchtower", version: VERSION }, { instructions: SERVER_INSTRUCTIONS });
  let upstream: Promise<WatchtowerClient> | undefined;
  const connect = () => {
    upstream ??= WatchtowerClient.connect(options).catch((e) => {
      upstream = undefined;
      throw e;
    });
    return upstream;
  };

  const names: ToolName[] = options.readOnly ? readTools : toolNames;
  for (const name of names) {
    const def = tools[name];
    const forward = async (args: Record<string, unknown>): Promise<CallToolResult> => {
      try {
        const client = await connect();
        return await client.callRaw(name, args as never);
      } catch (e) {
        const message = scrub(e instanceof Error ? e.message : String(e), options.token);
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    };
    server.registerTool(
      name,
      { title: def.title, description: def.description, inputSchema: def.inputSchema, annotations: def.annotations },
      forward as never,
    );
  }

  options.extend?.(server);

  const close = server.close.bind(server);
  server.close = async () => {
    const client = await upstream?.catch(() => undefined);
    await client?.close();
    await close();
  };
  return server;
}