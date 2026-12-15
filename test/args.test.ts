import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/args.js";
import { DEFAULT_URL } from "../src/client.js";

describe("parseArgs", () => {
  it("defaults to the hosted endpoint", () => {
    expect(parseArgs([], {})).toEqual({ url: DEFAULT_URL, readOnly: false, help: false, version: false });
  });

  it("takes the endpoint from WATCHTOWER_URL or --url", () => {
    expect(parseArgs([], { WATCHTOWER_URL: "https://staging-app.watchtower.systems/mcp" }).url).toBe("https://staging-app.watchtower.systems/mcp");
    expect(parseArgs(["--url", "http://localhost:3000/mcp"], {}).url).toBe("http://localhost:3000/mcp");
    expect(parseArgs(["--url=http://127.0.0.1:3000/mcp"], {}).url).toBe("http://127.0.0.1:3000/mcp");
  });

  it("refuses plain http except on localhost, so the token isn't sent in the clear", () => {
    expect(() => parseArgs(["--url", "http://example.com/mcp"], {})).toThrow(/https/);
  });

  it("reads the flags and refuses unknown ones", () => {
    expect(parseArgs(["--read-only"], {}).readOnly).toBe(true);
    expect(parseArgs(["-h"], {}).help).toBe(true);
    expect(parseArgs(["--version"], {}).version).toBe(true);
    expect(() => parseArgs(["--token", "x"], {})).toThrow(/Unknown option/);
    expect(() => parseArgs(["--url"], {})).toThrow(/needs a value/);
  });
});