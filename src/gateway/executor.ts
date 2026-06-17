import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { mkdir, readFile, readlink, readdir, stat, unlink } from "node:fs/promises";
import { buildTaskCommand } from "./taskCommand.js";
import type { GatewayArtifact, GatewayExecutionResult, GatewayTaskRequest } from "./types.js";

export interface GatewayExecutorOptions {
  oracleCliPath: string;
  jobsDir: string;
  tenXChatCommand?: string;
  browserMode?: "headless" | "hidden" | "visible";
  onLog?: (line: string) => void;
}

export function createGatewayExecutor(options: GatewayExecutorOptions) {
  return async (task: GatewayTaskRequest, jobId: string): Promise<GatewayExecutionResult> => {
    const jobDir = path.join(options.jobsDir, jobId);
    await mkdir(jobDir, { recursive: true });
    const spec = buildTaskCommand(task, {
      oracleCliPath: options.oracleCliPath,
      jobDir,
      tenXChatCommand: options.tenXChatCommand,
      browserMode: options.browserMode,
    });
    const logs: string[] = [];
    const pushLog = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      logs.push(trimmed);
      options.onLog?.(`[${jobId}] ${trimmed}`);
    };

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      if (task.provider === "chatgpt") {
        const profileDir = process.env.ORACLE_BROWSER_PROFILE_DIR?.trim();
        if (profileDir && (await cleanupStaleBrowserProfileLocks(profileDir))) {
          pushLog("Removed stale Chromium profile lock files.");
        }
      }
      const exitCode = await runTaskProcess(spec.command, spec.args, jobDir, pushLog);
      if (exitCode === 0) break;
      if (attempt === 1 && isRetryableBrowserStartupError(logs)) {
        pushLog("Browser startup was not ready; retrying once in 5 seconds.");
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        continue;
      }
      throw new Error(formatTaskProcessError(exitCode, logs));
    }

    const output = spec.outputPath ? await readTextIfPresent(spec.outputPath) : logs.join("\n");
    const artifactPaths = [...spec.artifactPaths];
    if (task.provider === "gemini" && task.feature === "research") {
      artifactPaths.push(...(await findFiles(path.join(jobDir, "research"))));
    }
    const artifacts: GatewayArtifact[] = [];
    for (const artifactPath of artifactPaths) {
      if (!(await isFile(artifactPath))) continue;
      const name = path.basename(artifactPath);
      artifacts.push({
        name,
        path: artifactPath,
        url: `/api/jobs/${jobId}/artifacts/${encodeURIComponent(name)}`,
      });
    }
    return { output: output || logs.join("\n"), artifacts, logs };
  };
}

export function formatTaskProcessError(code: number | null, logs: string[]): string {
  const headline = `Task process exited with code ${code ?? "unknown"}`;
  const recentLogs = logs.slice(-8);
  return recentLogs.length > 0 ? `${headline}\n${recentLogs.join("\n")}` : headline;
}

export function isRetryableBrowserStartupError(logs: string[]): boolean {
  const output = logs.join("\n");
  return (
    output.includes("Unable to locate the ChatGPT model selector button") ||
    /connect ECONNREFUSED 127\.0\.0\.1:\d+/.test(output) ||
    output.includes("Gemini temporary page error")
  );
}

export async function cleanupStaleBrowserProfileLocks(
  profileDir: string,
  isProcessAlive: (pid: number) => boolean = processIsAlive,
): Promise<boolean> {
  const lockPath = path.join(profileDir, "SingletonLock");
  let target: string;
  try {
    target = await readlink(lockPath);
  } catch {
    return false;
  }

  const match = target.match(/^(.*)-(\d+)$/);
  if (!match || match[1] !== os.hostname()) return false;
  const pid = Number.parseInt(match[2] ?? "", 10);
  if (Number.isFinite(pid) && isProcessAlive(pid)) return false;

  await Promise.all(
    ["SingletonLock", "SingletonCookie", "SingletonSocket"].map((name) =>
      unlink(path.join(profileDir, name)).catch(() => undefined),
    ),
  );
  return true;
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function runTaskProcess(
  command: string,
  args: string[],
  cwd: string,
  pushLog: (line: string) => void,
): Promise<number | null> {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => pushLog(chunk));
    child.stderr?.on("data", (chunk: string) => pushLog(chunk));
    child.once("error", reject);
    child.once("exit", resolve);
  });
}

async function readTextIfPresent(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function isFile(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function findFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile()).map((entry) => path.join(dir, entry.name));
  } catch {
    return [];
  }
}
