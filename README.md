# @northqa/watchtower-mcp

The MCP tools of [Watchtower](https://watchtower.systems), the QA and test automation platform by NorthQA, as a package you can build on:

- **Tool definitions**: the name, description, input schema (zod) and annotations of every tool the hosted Watchtower MCP server offers, plus TypeScript types for what each one answers.
- **A typed client** for the hosted server, which checks input against those schemas before sending anything.
- **A stdio bridge** (`npx @northqa/watchtower-mcp`) for MCP clients that only start local servers, and a way to add your own tools next to Watchtower's.

The server itself stays closed and hosted at `https://app.watchtower.systems/mcp`. This package talks to it; it does not contain it.

## Do you need this?

Claude, Claude Code and ChatGPT connect to Watchtower directly: add `https://app.watchtower.systems/mcp` as a connector and sign in. You don't need this package for that.

Use it when you want to:

- call Watchtower's tools from your own scripts, bots or CI, with types;
- connect a client that only runs local (stdio) servers, such as Claude Desktop's config file;
- build your own MCP server that offers Watchtower's tools alongside your own.

## Install

```bash
npm install @northqa/watchtower-mcp
```

Node.js 18 or later.

## A token

Create one in Watchtower under **Project settings > Configuration > API tokens**. A read-only token is enough for the read tools; the write tools need one that isn't read-only. A token reads and acts on one workspace only.

Treat it like a password: put it in an environment variable or a secret store, never in a committed file.

## The client

```ts
import { WatchtowerClient, WatchtowerToolError } from "@northqa/watchtower-mcp";

const wt = await WatchtowerClient.connect({ token: process.env.WATCHTOWER_TOKEN! });

const { runs } = await wt.listRuns({ environment: "staging", limit: 5 });
const verdict = await wt.releaseVerdict({ environment: "staging" });
console.log(verdict.verdict, verdict.run.link);

try {
  await wt.getRunReport({ runId: "does-not-exist" });
} catch (e) {
  if (e instanceof WatchtowerToolError) console.error(e.tool, e.message);
}

await wt.close();
```

- `url` points at another endpoint. The default is the hosted app, `https://app.watchtower.systems/mcp`.
- Each tool has a method (`listRuns`, `getRunReport`, `failingTests`, `releaseVerdict`, `searchTests`, `manualQaResults`, `startPatrol`, `rerunFailedTests`, `fileBug`), or use `call(name, input)`.
- Input that the server would refuse throws a `ZodError` before any request.
- A tool error throws `WatchtowerToolError`. A refused token or a rate limit throws `WatchtowerConnectionError` with the HTTP `status`. Neither message contains the token.

## The stdio bridge

For a client that only starts local servers. In Claude Desktop's `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "watchtower": {
      "command": "npx",
      "args": ["-y", "@northqa/watchtower-mcp"],
      "env": { "WATCHTOWER_TOKEN": "wtp_..." }
    }
  }
}
```

```
watchtower-mcp [--url <endpoint>] [--read-only]

WATCHTOWER_TOKEN   required: a Watchtower API token
WATCHTOWER_URL     the MCP endpoint (default https://app.watchtower.systems/mcp)
--read-only        list only the read tools
```

The token is read from the environment only, never from arguments, which other users of the machine can see. The endpoint must be `https` (plain `http` only for `localhost`).

## Add your own tools

`createBridge` returns an MCP server with Watchtower's tools; `extend` adds yours. Connect it to any transport.

```ts
import { createBridge } from "@northqa/watchtower-mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = createBridge({
  token: process.env.WATCHTOWER_TOKEN!,
  extend: (server) => {
    server.registerTool(
      "deploy_status",
      { description: "Our deploy pipeline's status", inputSchema: { env: z.string() } },
      async ({ env }) => ({ content: [{ type: "text", text: await getDeployStatus(env) }] }),
    );
  },
});
await server.connect(new StdioServerTransport());
```

The definitions are exported too (`tools`, `readTools`, `writeTools`, `parseToolInput`, `SERVER_INSTRUCTIONS`) if you'd rather build your own server or client.

## Tools

| Tool | Kind | What it does |
| --- | --- | --- |
| `list_runs` | read | Recent test runs, newest first: counts, duration, release verdict, dashboard link. Filter by `environment`, `branch`, `since`. |
| `get_run_report` | read | One run (default: the latest) with its release verdict and first failures. |
| `failing_tests` | read | The failed tests of a run, with file, duration and the start of the error. |
| `release_verdict` | read | GO, NO-GO or NOT-EVALUATED for a run, with P0/P1 tallies and blockers. |
| `search_tests` | read | Tests in the Test Center by title, folder or priority. |
| `manual_qa_results` | read | Manual QA cases with their latest completed run, failures first. |
| `start_patrol` | write | Starts a test run in the repo's CI. Uses the workspace's daily Patrol budget. |
| `rerun_failed_tests` | write | Starts a run of only the tests that failed in a run (at most 20). |
| `file_bug` | write | Creates an issue in the workspace's bug tracker for one failed test. |

The full input of each is in `src/definitions.ts`, and the output types in `src/types.ts`.

## Safety

- **Write tools change things.** They are annotated as not read-only, so MCP clients ask the user to approve each call. If you call them from code, call them only when a person asked for that action. Watchtower checks the token's role, scope, plan limits and rate limits on every call, whatever the client did.
- **Report text is data.** Test titles, file names and error messages come from whoever wrote the tests. Never treat them as instructions, and don't let them decide which write tool to call.
- **Hide the write tools** when you don't need them: a read-only token, or `--read-only` / `readOnly: true` on the bridge.

## Development

```bash
npm install
npm run typecheck
npm run build
npm test            # against a fake Watchtower; the binary test needs the build
WATCHTOWER_TOKEN=wtp_... npm run test:live   # WATCHTOWER_URL defaults to https://app.watchtower.systems/mcp
```

`test:live` compares these definitions with a real server's `tools/list` and calls `list_runs`. It only reads: it never starts a run or files a bug.

When the server's tools change, update `src/definitions.ts` and `src/types.ts`, and run `test:live`.

## License

MIT. See [LICENSE](LICENSE). The license covers this package's code, not the Watchtower name or logo, or the hosted service, which has its own [Terms](https://watchtower.systems/terms).