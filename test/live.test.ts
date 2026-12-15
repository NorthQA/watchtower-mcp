/**
 * Checks this package against a real Watchtower: `WATCHTOWER_TOKEN=wtp_... npm run test:live`
 * (WATCHTOWER_URL defaults to production; use staging when you can). Skipped without a token.
 * Read-only calls only: it never starts a run or files a bug.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_URL, WatchtowerClient } from "../src/client.js";
import { readTools, toolNames, tools, type ToolName } from "../src/definitions.js";

const token = process.env.WATCHTOWER_TOKEN;
const url = process.env.WATCHTOWER_URL || DEFAULT_URL;

describe.skipIf(!token)(`against ${url}`, () => {
  it("lists the same tools, descriptions, annotations and arguments as this package", async () => {
    const wt = await WatchtowerClient.connect({ token: token!, url });
    try {
      const listed = await wt.listTools();
      const names = listed.map((t) => t.name);
      expect(names.filter((n) => !toolNames.includes(n as ToolName)), "tools the package doesn't know").toEqual([]);
      expect(readTools.filter((n) => !names.includes(n)), "read tools the server doesn't list").toEqual([]);
      for (const t of listed) {
        const def = tools[t.name as ToolName];
        expect(t.description, t.name).toBe(def.description);
        const { title: _t, ...hints } = def.annotations;
        expect(t.annotations, t.name).toMatchObject(hints);
        expect(Object.keys(t.inputSchema.properties ?? {}).sort(), t.name).toEqual(Object.keys(def.inputSchema).sort());
        const required = Object.entries(def.inputSchema).filter(([, s]) => !s.isOptional()).map(([k]) => k);
        expect((t.inputSchema.required ?? []).slice().sort(), t.name).toEqual(required.sort());
      }
    } finally {
      await wt.close();
    }
  });

  it("answers list_runs in the documented shape", async () => {
    const wt = await WatchtowerClient.connect({ token: token!, url });
    try {
      const result = await wt.listRuns({ limit: 1 });
      expect(typeof result.total).toBe("number");
      for (const run of result.runs) {
        expect(run).toMatchObject({ id: expect.any(String), counts: expect.any(Object), link: expect.stringContaining("/dashboard/reports?run=") });
      }
    } finally {
      await wt.close();
    }
  });
});