#!/usr/bin/env node
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { patchLatestTenXChatCache } from "../src/gateway/tenXPatch.js";

const warmup = spawnSync("npx", ["--yes", "10x-chat@latest", "--version"], {
  stdio: "ignore",
});
if (warmup.status !== 0) {
  throw new Error("Unable to install or locate 10x-chat with npx.");
}

const cliPath = await patchLatestTenXChatCache(path.join(os.homedir(), ".npm", "_npx"));
const child = spawn(process.execPath, [cliPath, ...process.argv.slice(2)], { stdio: "inherit" });
child.once("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
