import { DEFAULT_URL } from "./client.js";
import { VERSION } from "./version.js";

export const HELP = `watchtower-mcp ${VERSION}: Watchtower's MCP tools over stdio

Usage: watchtower-mcp [--url <endpoint>] [--read-only]

Environment:
  WATCHTOWER_TOKEN   required: a personal API token (wtp_...), from Project settings > Configuration > API tokens
  WATCHTOWER_URL     the MCP endpoint (default ${DEFAULT_URL})

Options:
  --url <endpoint>   the MCP endpoint, instead of WATCHTOWER_URL
  --read-only        list only the read tools
  -h, --help         show this help
  -v, --version      show the version
`;

export interface CliOptions {
  url: string;
  readOnly: boolean;
  help: boolean;
  version: boolean;
}

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv): CliOptions {
  const out: CliOptions = { url: env.WATCHTOWER_URL || DEFAULT_URL, readOnly: false, help: false, version: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--url") {
      const value = argv[++i];
      if (!value) throw new Error("--url needs a value");
      out.url = value;
    } else if (arg.startsWith("--url=")) out.url = arg.slice(6);
    else if (arg === "--read-only") out.readOnly = true;
    else if (arg === "-h" || arg === "--help") out.help = true;
    else if (arg === "-v" || arg === "--version") out.version = true;
    else throw new Error(`Unknown option ${arg}`);
  }
  const url = new URL(out.url);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("--url must be https (http only for localhost), so the token isn't sent in the clear");
  }
  return out;
}
