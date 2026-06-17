#!/usr/bin/env node
import "dotenv/config";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import { createGatewayExecutor } from "../src/gateway/executor.js";
import { createGatewayServer } from "../src/gateway/server.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const jobsDir = process.env.ORACLE_WEB_JOBS_DIR ?? path.join(os.homedir(), ".oracle", "web-jobs");
const browserMode = parseBrowserMode(process.env.ORACLE_WEB_BROWSER_MODE);
await mkdir(jobsDir, { recursive: true });
const executor = createGatewayExecutor({
  oracleCliPath: path.join(here, "oracle-cli.js"),
  jobsDir,
  tenXChatCommand: process.env.ORACLE_TENX_CHAT_BIN,
  browserMode,
  onLog: console.log,
});
const server = await createGatewayServer({
  host: process.env.ORACLE_WEB_HOST ?? "127.0.0.1",
  port: Number.parseInt(process.env.ORACLE_WEB_PORT ?? "8787", 10),
  token: process.env.ORACLE_WEB_TOKEN,
  execute: executor,
});
console.log(
  `🧿 oracle web listening on http://${process.env.ORACLE_WEB_HOST ?? "127.0.0.1"}:${server.port}`,
);

function parseBrowserMode(
  value: string | undefined,
): "headless" | "hidden" | "visible" | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === "headless" || normalized === "hidden" || normalized === "visible") {
    return normalized;
  }
  throw new Error("ORACLE_WEB_BROWSER_MODE must be headless, hidden, or visible.");
}
