import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { parseToolInput, type ToolInput, type ToolName } from "./definitions.js";
import type { ToolOutputs } from "./types.js";
import { VERSION } from "./version.js";

/** The hosted Watchtower MCP endpoint. */
export const DEFAULT_URL = "https://app.watchtower.systems/mcp";

export interface WatchtowerClientOptions {
  /** A personal API token (wtp_...) or an OAuth access token (wto_...). Keep it out of committed files. */
  token: string;
  /** The MCP endpoint. Default: DEFAULT_URL. */
  url?: string | URL;
  /** A fetch to use instead of the global one (proxies, tests). */
  fetch?: typeof fetch;
  /** Name sent to the server as the MCP client. */
  clientName?: string;
}

/** A tool answered an error, e.g. "No run ... in this workspace" or "Refused (read_only): ...". */
export class WatchtowerToolError extends Error {
  override readonly name = "WatchtowerToolError";
  constructor(readonly tool: ToolName, message: string) {
    super(message);
  }
}

/** The endpoint couldn't be reached or refused the connection (401 for a bad token, 429 when rate limited...). */
export class WatchtowerConnectionError extends Error {
  override readonly name = "WatchtowerConnectionError";
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

function statusOf(e: unknown): number | undefined {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "number" && code >= 400 && code < 600 ? code : undefined;
}

/** An error's message with the token removed, in case anything echoed it. */
export function scrub(message: string, token: string): string {
  return token ? message.split(token).join("[token]") : message;
}

function connectionError(e: unknown, token: string): WatchtowerConnectionError {
  const status = statusOf(e);
  const detail = scrub(e instanceof Error ? e.message : String(e), token);
  const hint =
    status === 401
      ? "Watchtower refused the token: check that it is valid, not revoked and not expired."
      : status === 403
        ? "Watchtower refused the request: the account may be suspended, or the Origin isn't allowed."
        : status === 429
          ? "Watchtower's rate limit was reached. Try again shortly."
          : "Couldn't talk to Watchtower.";
  return new WatchtowerConnectionError(`${hint} (${detail})`, status);
}

/**
 * A typed client for the hosted Watchtower MCP server.
 *
 *   const wt = await WatchtowerClient.connect({ token: process.env.WATCHTOWER_TOKEN! });
 *   const { runs } = await wt.listRuns({ environment: "staging", limit: 5 });
 *   await wt.close();
 *
 * Input is checked against the tool's schema before anything is sent. Results are the tool's
 * JSON; a tool error throws WatchtowerToolError.
 */
export class WatchtowerClient {
  private constructor(
    private readonly client: Client,
    private readonly token: string,
  ) {}

  static async connect(options: WatchtowerClientOptions): Promise<WatchtowerClient> {
    const token = options.token?.trim();
    if (!token) throw new WatchtowerConnectionError("A Watchtower token is required.");
    const transport = new StreamableHTTPClientTransport(new URL(options.url ?? DEFAULT_URL), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    const client = new Client({ name: options.clientName ?? "watchtower-mcp", version: VERSION });
    try {
      await client.connect(transport);
    } catch (e) {
      await client.close().catch(() => {});
      throw connectionError(e, token);
    }
    return new WatchtowerClient(client, token);
  }

  /** The server's instructions for the model. */
  get instructions(): string | undefined {
    return this.client.getInstructions();
  }

  /** The tools the server lists for this token (a read-only token gets no write tools). */
  async listTools() {
    try {
      return (await this.client.listTools()).tools;
    } catch (e) {
      throw connectionError(e, this.token);
    }
  }

  /** Call a tool and get its raw MCP result, without parsing or throwing on a tool error. Input is still validated. */
  async callRaw<N extends ToolName>(name: N, input?: ToolInput<N>): Promise<CallToolResult> {
    const args = parseToolInput(name, input);
    try {
      return (await this.client.callTool({ name, arguments: args })) as CallToolResult;
    } catch (e) {
      throw connectionError(e, this.token);
    }
  }

  /** Call a tool and get its parsed JSON answer. Throws WatchtowerToolError when the tool answers an error. */
  async call<N extends ToolName>(name: N, input?: ToolInput<N>): Promise<ToolOutputs[N]> {
    const result = await this.callRaw(name, input);
    const text = result.content.map((c) => (c.type === "text" ? c.text : "")).join("");
    if (result.isError) throw new WatchtowerToolError(name, text || `${name} failed.`);
    try {
      return JSON.parse(text) as ToolOutputs[N];
    } catch {
      throw new WatchtowerToolError(name, `${name} answered something that isn't JSON.`);
    }
  }

  listRuns(input?: ToolInput<"list_runs">) {
    return this.call("list_runs", input);
  }
  getRunReport(input?: ToolInput<"get_run_report">) {
    return this.call("get_run_report", input);
  }
  failingTests(input?: ToolInput<"failing_tests">) {
    return this.call("failing_tests", input);
  }
  releaseVerdict(input?: ToolInput<"release_verdict">) {
    return this.call("release_verdict", input);
  }
  searchTests(input?: ToolInput<"search_tests">) {
    return this.call("search_tests", input);
  }
  manualQaResults(input?: ToolInput<"manual_qa_results">) {
    return this.call("manual_qa_results", input);
  }
  /** Starts CI. Call only when a person asked for it. */
  startPatrol(input?: ToolInput<"start_patrol">) {
    return this.call("start_patrol", input);
  }
  /** Starts CI. Call only when a person asked for it. */
  rerunFailedTests(input?: ToolInput<"rerun_failed_tests">) {
    return this.call("rerun_failed_tests", input);
  }
  /** Creates an issue in the bug tracker. Call only when a person asked for it. */
  fileBug(input: ToolInput<"file_bug">) {
    return this.call("file_bug", input);
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}