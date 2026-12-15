/** The built binary (dist/cli.js) over stdio, as Claude Desktop runs it. Run `npm run build` first; skipped without dist. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TOKEN, startFakeWatchtower, type FakeWatchtower } from "./fake-watchtower.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

let fake: FakeWatchtower;
beforeAll(async () => {
  fake = await startFakeWatchtower();
});
afterAll(() => fake.close());

describe.skipIf(!existsSync(cli))("watchtower-mcp binary", () => {
  it("serves the tools over stdio and forwards calls with the token from WATCHTOWER_TOKEN", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "--read-only"],
      env: { WATCHTOWER_TOKEN: TOKEN, WATCHTOWER_URL: fake.url, PATH: process.env.PATH ?? "" },
      stderr: "pipe",
    });
    const client = new Client({ name: "test", version: "1" });
    await client.connect(transport);
    try {
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names).toHaveLength(6);
      const result = (await client.callTool({ name: "list_runs", arguments: { limit: 1 } })) as { content: { text: string }[] };
      expect(JSON.parse(result.content[0].text).runs[0].id).toBe("run_1");
      expect(fake.calls.at(-1)).toEqual({ name: "list_runs", args: { limit: 1 } });
    } finally {
      await client.close();
    }
  });
});