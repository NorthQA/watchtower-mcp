import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isSafeDispatchInput, parseToolInput, readTools, toolNames, tools, writeTools } from "../src/definitions.js";
import { VERSION } from "../src/version.js";

describe("tool definitions", () => {
  it("lists the six read tools and three write tools of the hosted server", () => {
    expect(readTools).toEqual(["list_runs", "get_run_report", "failing_tests", "release_verdict", "search_tests", "manual_qa_results"]);
    expect(writeTools).toEqual(["start_patrol", "rerun_failed_tests", "file_bug"]);
    expect(toolNames).toHaveLength(9);
  });

  it("annotates read tools as read-only and write tools as open-world, never destructive", () => {
    for (const name of readTools) expect(tools[name].annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    for (const name of writeTools) {
      expect(tools[name].annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true });
      expect(tools[name].description).toContain("asks the user to approve each call");
    }
  });

  it("fills in defaults and drops unknown fields, like the server", () => {
    expect(parseToolInput("list_runs", {})).toEqual({ limit: 10 });
    expect(parseToolInput("failing_tests", undefined)).toEqual({ limit: 20 });
    expect(parseToolInput("start_patrol", { path: " tests/checkout ", workspaceId: "x" })).toEqual({ path: "tests/checkout", repeat: 1 });
  });

  it.each([
    ["list_runs", { limit: 500 }],
    ["list_runs", { since: "14/12/2026" }],
    ["get_run_report", { runId: "run 1; drop" }],
    ["search_tests", { priority: "P9" }],
    ["start_patrol", { path: "../secrets" }],
    ["start_patrol", { path: "tests --reporter=x" }],
    ["start_patrol", { grep: "$HOME" }],
    ["start_patrol", { grep: "${TOKEN}" }],
    ["start_patrol", { grep: "`id`" }],
    ["start_patrol", { environment: "%PATH%" }],
    ["start_patrol", { repeat: 6 }],
    ["start_patrol", { repo: "not a repo" }],
    ["file_bug", {}],
    ["file_bug", { runId: "run_1", resultId: "not-a-uuid" }],
  ] as const)("refuses %s %j", (name, input) => {
    expect(() => parseToolInput(name, input)).toThrow();
  });

  it("allows a regex end anchor in grep, which is not a variable reference", () => {
    expect(isSafeDispatchInput("^checkout pays$")).toBe(true);
    expect(parseToolInput("start_patrol", { grep: "login|logout$" })).toMatchObject({ grep: "login|logout$" });
  });

  it("keeps VERSION equal to package.json", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(VERSION).toBe(pkg.version);
  });
});