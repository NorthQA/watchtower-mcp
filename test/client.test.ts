import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WatchtowerClient, WatchtowerConnectionError, WatchtowerToolError } from "../src/client.js";
import { SERVER_INSTRUCTIONS } from "../src/definitions.js";
import { RUN, TOKEN, startFakeWatchtower, type FakeWatchtower } from "./fake-watchtower.js";

let fake: FakeWatchtower;
let readOnlyFake: FakeWatchtower;
beforeAll(async () => {
  fake = await startFakeWatchtower();
  readOnlyFake = await startFakeWatchtower({ readOnly: true });
});
afterAll(async () => {
  await fake.close();
  await readOnlyFake.close();
});

describe("WatchtowerClient", () => {
  it("connects with a Bearer token and returns parsed tool output", async () => {
    const wt = await WatchtowerClient.connect({ token: TOKEN, url: fake.url });
    expect(wt.instructions).toBe(SERVER_INSTRUCTIONS);
    const result = await wt.listRuns({ environment: "staging" });
    expect(result).toEqual({ total: 1, runs: [RUN] });
    expect(fake.calls.at(-1)).toEqual({ name: "list_runs", args: { environment: "staging", limit: 10 } });
    await wt.close();
  });

  it("throws WatchtowerToolError with the server's message when a tool answers an error", async () => {
    const wt = await WatchtowerClient.connect({ token: TOKEN, url: fake.url });
    const err = await wt.getRunReport({ runId: "missing" }).catch((e) => e);
    expect(err).toBeInstanceOf(WatchtowerToolError);
    expect(err).toMatchObject({ tool: "get_run_report", message: "No run missing in this workspace." });
    await wt.close();
  });

  it("checks input before sending anything", async () => {
    const wt = await WatchtowerClient.connect({ token: TOKEN, url: fake.url });
    const before = fake.requests();
    await expect(wt.startPatrol({ grep: "$SECRET" })).rejects.toThrow(/variable references/);
    expect(fake.requests()).toBe(before);
    await wt.close();
  });

  it("refuses a bad token with a 401 error that doesn't repeat the token", async () => {
    const bad = "wtp_wrong_secret_value";
    const err = await WatchtowerClient.connect({ token: bad, url: fake.url }).catch((e) => e);
    expect(err).toBeInstanceOf(WatchtowerConnectionError);
    expect(err.status).toBe(401);
    expect(err.message).toMatch(/refused the token/);
    expect(err.message).not.toContain(bad);
  });

  it("needs a token", async () => {
    await expect(WatchtowerClient.connect({ token: "  ", url: fake.url })).rejects.toThrow(/token is required/);
  });

  it("sees only the read tools with a read-only token", async () => {
    const wt = await WatchtowerClient.connect({ token: TOKEN, url: readOnlyFake.url });
    const names = (await wt.listTools()).map((t) => t.name);
    expect(names).toEqual(["list_runs", "get_run_report", "failing_tests", "release_verdict", "search_tests", "manual_qa_results"]);
    await wt.close();
  });
});