#!/usr/bin/env node
// Adds flow-mcp to the Claude desktop app's MCP servers, keeping every other server and a backup of the old file.
// Usage: node scripts/connect-claude-app.mjs   (run from the flow-mcp folder after `npm run build`)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const entry = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist", "index.js");
const file =
  process.platform === "win32"
    ? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
    : process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json")
      : join(homedir(), ".config", "Claude", "claude_desktop_config.json");

if (!existsSync(entry)) {
  console.log(`  ${entry} is missing: run npm run build first.`);
  process.exit(1);
}
mkdirSync(dirname(file), { recursive: true });
let cfg = {};
if (existsSync(file)) {
  copyFileSync(file, `${file}.backup`);
  try {
    cfg = JSON.parse(readFileSync(file, "utf8") || "{}");
  } catch {
    console.log(`  The Claude app's settings file could not be read, so it was left alone: ${file}`);
    process.exit(0);
  }
}
// The full path to node, so the app finds it even when its own PATH lacks it (a common reason the tool won't show).
cfg.mcpServers = { ...(cfg.mcpServers ?? {}), flow: { command: process.execPath, args: [entry] } };
writeFileSync(file, JSON.stringify(cfg, null, 2));
console.log("  Claude app: connected. Fully quit and reopen the app to load it.");
