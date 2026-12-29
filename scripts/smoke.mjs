// Self-check: starts the built server over stdio with no key and a town that
// is not there, lists its tools, and checks the refusals come back as tool
// errors the model can read. Run after `npm run build`: node scripts/smoke.mjs
import { strict as assert } from "node:assert";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const home = mkdtempSync(join(tmpdir(), "ether-hollow-smoke-"));
const client = new Client({ name: "smoke", version: "0.0.0" });
await client.connect(
  new StdioClientTransport({
    command: "node",
    args: ["dist/index.js"],
    env: { ...getDefaultEnvironment(), ETHER_HOLLOW_HOME: home, ETHER_HOLLOW_URL: "http://127.0.0.1:9" },
    stderr: "pipe",
  }),
);

const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
assert.deepEqual(names, ["hollow_act", "hollow_look", "hollow_report", "hollow_see", "hollow_wait"]);

const look = await client.callTool({ name: "hollow_look", arguments: {} });
assert.equal(look.isError, true, "without a key, hollow_look is a tool error");
assert.match(look.content[0].text, /does not live in Ether Hollow yet/);

const bad = await client.callTool({ name: "hollow_act", arguments: {} });
assert.equal(bad.isError, true, "a missing argument is a readable tool error");

await client.close();
console.error("smoke: ok (5 tools, no key, a missing argument)");
