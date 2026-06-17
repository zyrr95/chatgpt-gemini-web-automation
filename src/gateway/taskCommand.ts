import path from "node:path";
import type { GatewayTaskRequest } from "./types.js";
import {
  normalizeGatewayTask,
  resolveProviderModel,
  resolveTenXChatModel,
} from "./modelProfiles.js";
export { normalizeGatewayTask } from "./modelProfiles.js";

export interface TaskCommand {
  command: string;
  args: string[];
  artifactPaths: string[];
  outputPath?: string;
}

export interface TaskCommandOptions {
  oracleCliPath: string;
  jobDir: string;
  tenXChatCommand?: string;
  browserMode?: "headless" | "hidden" | "visible";
}

export function buildTaskCommand(
  task: GatewayTaskRequest,
  options: TaskCommandOptions,
): TaskCommand {
  validateTask(task);
  const normalizedTask = normalizeGatewayTask(task);

  if (normalizedTask.provider === "gemini" && normalizedTask.feature === "research") {
    const outputDir = path.join(options.jobDir, "research");
    const configuredCommand = options.tenXChatCommand?.trim();
    const command = configuredCommand || (process.platform === "win32" ? "npx.cmd" : "npx");
    const commandArgs = configuredCommand ? [] : ["--yes", "10x-chat@latest"];
    const browserArgs = options.browserMode === "visible" ? ["--headed"] : [];
    return {
      command,
      args: [
        ...commandArgs,
        "research",
        "--provider",
        "gemini",
        "--model",
        resolveTenXChatModel(normalizedTask.provider, normalizedTask.model),
        "--prompt",
        normalizedTask.prompt,
        "--timeout",
        "1800000",
        ...browserArgs,
        "--save-dir",
        outputDir,
      ],
      artifactPaths: [],
    };
  }

  const outputPath = path.join(options.jobDir, "answer.md");
  const model = resolveProviderModel(normalizedTask.provider, normalizedTask.model);
  const args = [
    "--engine",
    "browser",
    "--wait",
    "--silent",
    "--model",
    model,
    "--prompt",
    normalizedTask.prompt,
    "--write-output",
    outputPath,
    "--browser-timeout",
    normalizedTask.feature === "research" ? "30m" : "20m",
  ];
  const artifactPaths: string[] = [];

  args.push("--browser-manual-login");
  const browserMode =
    options.browserMode ?? (process.platform === "darwin" ? "hidden" : "headless");
  if (browserMode === "headless") {
    args.push("--browser-headless");
  } else if (browserMode === "hidden") {
    args.push("--browser-hide-window");
  }
  if (normalizedTask.feature === "research") {
    args.push("--browser-research", "deep");
  }
  if (normalizedTask.provider === "chatgpt") {
    args.push("--browser-model-strategy", "current");
  }
  if (normalizedTask.feature === "image") {
    const imagePath = path.join(options.jobDir, "generated-image.jpg");
    args.push("--generate-image", imagePath);
    artifactPaths.push(imagePath);
    if (normalizedTask.provider === "gemini" && normalizedTask.aspectRatio) {
      args.push("--aspect", normalizedTask.aspectRatio);
    }
  }

  return {
    command: process.execPath,
    args: [options.oracleCliPath, ...args],
    artifactPaths,
    outputPath,
  };
}

export function validateTask(task: GatewayTaskRequest): void {
  if (!["chatgpt", "gemini"].includes(task.provider)) {
    throw new Error("provider must be chatgpt or gemini");
  }
  if (!["chat", "research", "image"].includes(task.feature)) {
    throw new Error("feature must be chat, research, or image");
  }
  if (!task.prompt || task.prompt.trim().length === 0) {
    throw new Error("prompt is required");
  }
  const validModels = ["fast", "thinking", "instant", "pro", "flash"];
  if (!validModels.includes(task.model)) {
    throw new Error(`model ${task.model} is not available for ${task.provider}`);
  }
}
