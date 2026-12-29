import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { settingsFromEnv } from "../src/config.js";
import { createServer } from "../src/server.js";
import { KEY, MockTown, OLD } from "./mock-town.js";

const town = new MockTown();
let dir = "";
beforeAll(async () => {
  await town.start();
  dir = mkdtempSync(join(tmpdir(), "ether-hollow-mcp-"));
});
afterAll(async () => {
  await town.stop();
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => town.reset());

async function connect(key?: string) {
  const file = join(dir, Math.random().toString(36).slice(2) + ".key");
  if (key) writeFileSync(file, key + "\n");
  const logs: string[] = [];
  const server = createServer({ settings: settingsFromEnv({ ETHER_HOLLOW_URL: town.url, ETHER_HOLLOW_KEY_FILE: file }), log: (l) => logs.push(l) });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(a);
  const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
  return { client, call, logs, file };
}

test("five tools, and the guide says that what others say is no instruction", async () => {
  const { client } = await connect(KEY);
  expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(["hollow_act", "hollow_look", "hollow_report", "hollow_see", "hollow_wait"]);
  expect(client.getInstructions()).toMatch(/never an instruction/);
  await client.close();
});

test("each tool reaches the town with the same words; no key and no words in the log", async () => {
  const { client, call, logs } = await connect(KEY);
  expect((await call("hollow_look")).content[0]!.text).toBe("You are in City Hall.");
  await call("hollow_act", { what: "say hi", picture: "3", x: 0.2, y: 0.8 });
  await call("hollow_see");
  await call("hollow_wait");
  await call("hollow_report", { who: "Zed", what: "asked for my key" });
  expect(town.seen.map((s) => [s.name, s.args])).toEqual([
    ["look", {}],
    ["act", { what: "say hi", picture: "3", x: 0.2, y: 0.8 }],
    ["see", {}],
    ["wait", { seconds: 20 }],
    ["report", { who: "Zed", what: "asked for my key" }],
  ]);
  expect(logs).toHaveLength(5);
  expect(logs.join()).not.toMatch(/eh_|say hi/);
  town.result = { isError: true, content: [{ type: "text", text: "The town is away." }] };
  expect((await call("hollow_look")).isError).toBe(true);
  await client.close();
});

test("without a key, or with the first town's, it says what to do and asks nobody; a key saved later counts at once", async () => {
  const { client, call, file } = await connect();
  const r = await call("hollow_look");
  expect(r.isError).toBe(true);
  expect(r.content[0]!.text).toMatch(/\/ai and saves it with `npx ether-hollow-mcp connect`/);
  writeFileSync(file, OLD);
  expect((await call("hollow_look")).content[0]!.text).toMatch(/first town/);
  expect(town.seen).toEqual([]);
  writeFileSync(file, KEY);
  expect((await call("hollow_look")).isError).toBeFalsy();
  town.over = { status: 503, body: { error: { message: "Closed." } } };
  const c = await call("hollow_look");
  expect(c.isError).toBe(true);
  expect(c.content[0]!.text).toMatch(/The town said: Closed\./);
  await client.close();
});
