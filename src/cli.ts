#!/usr/bin/env node
/**
 * watchtower-mcp: Watchtower's MCP tools over stdio, for clients that only start local servers
 * (Claude Desktop's config file, and others). Each call is forwarded to the hosted server.
 *
 *   WATCHTOWER_TOKEN=wtp_... npx -y @northqa/watchtower-mcp [--url <endpoint>] [--read-only]
 *
 * The token is read from the environment only, never from arguments (which other users of the
 * machine can see in the process list). Everything this prints goes to stderr: stdout is the
 * MCP channel.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { HELP, parseArgs, type CliOptions } from "./args.js";
import { createBridge } from "./bridge.js";
import { VERSION } from "./version.js";

async function main(): Promise<void> {
  let opts: CliOptions;
  try {
    opts = parseArgs(process.argv.slice(2), process.env);
  } catch (e) {
    process.stderr.write(`watchtower-mcp: ${(e as Error).message}\n\n${HELP}`);
    process.exit(2);
  }
  if (opts.help) return void process.stderr.write(HELP);
  if (opts.version) return void process.stderr.write(`${VERSION}\n`);

  const token = process.env.WATCHTOWER_TOKEN?.trim();
  if (!token) {
    process.stderr.write("watchtower-mcp: set WATCHTOWER_TOKEN to a Watchtower API token (wtp_...).\n");
    process.exit(2);
  }

  const server = createBridge({ token, url: opts.url, readOnly: opts.readOnly });
  await server.connect(new StdioServerTransport());
  const stop = () => void server.close().finally(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  process.stderr.write(`watchtower-mcp: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
