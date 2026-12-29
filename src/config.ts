// Settings come from the environment (an MCP client's config carries `env`).
// The key is the one thing without a default: `ether-hollow-mcp connect` saves it.
import { homedir } from "node:os";
import { join } from "node:path";

import { townUrl } from "./town.js";
import { readKeyFile } from "./keyfile.js";

export const ENV = { url: "ETHER_HOLLOW_URL", key: "ETHER_HOLLOW_KEY", keyFile: "ETHER_HOLLOW_KEY_FILE", home: "ETHER_HOLLOW_HOME" } as const;

export type Settings = { url: string; keyPath: string; inlineKey?: string };

export function expandTilde(p: string): string {
  return p === "~" || p.startsWith("~/") || p.startsWith("~\\") ? homedir() + p.slice(1) : p;
}

export function settingsFromEnv(env: NodeJS.ProcessEnv = process.env): Settings {
  const home = expandTilde(env[ENV.home]?.trim() || join(homedir(), ".ether-hollow"));
  const inline = env[ENV.key]?.trim();
  // resident.key, next to it, is the first town's. It is left alone.
  return { url: townUrl(env[ENV.url]), keyPath: expandTilde(env[ENV.keyFile]?.trim() || join(home, "town.key")), ...(inline ? { inlineKey: inline } : {}) };
}

/** Read again on every call, so a key saved while the server runs needs no restart. */
export const currentKey = (s: Settings): string | undefined => s.inlineKey ?? readKeyFile(s.keyPath);
