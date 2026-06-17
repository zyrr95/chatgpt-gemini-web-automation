import http from "node:http";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { GatewayExecutionResult, GatewayJob, GatewayTaskRequest } from "./types.js";
import { validateTask } from "./taskCommand.js";
import { GATEWAY_MODEL_TIERS, normalizeGatewayTask } from "./modelProfiles.js";
import { GATEWAY_UI_HTML } from "./ui.js";

export interface GatewayServerOptions {
  host?: string;
  port?: number;
  token?: string;
  execute: (task: GatewayTaskRequest, jobId: string) => Promise<GatewayExecutionResult>;
  logger?: (message: string) => void;
}

export interface GatewayServerInstance {
  port: number;
  close(): Promise<void>;
}

export async function createGatewayServer(
  options: GatewayServerOptions,
): Promise<GatewayServerInstance> {
  const jobs = new Map<string, GatewayJob>();
  const queue: string[] = [];
  let processing = false;
  const logger = options.logger ?? console.log;

  const processQueue = async () => {
    if (processing) return;
    const id = queue.shift();
    if (!id) return;
    const job = jobs.get(id);
    if (!job) return;
    processing = true;
    updateJob(job, { status: "running" });
    try {
      const result = await options.execute(job, id);
      updateJob(job, {
        status: "completed",
        output: result.output,
        artifacts: result.artifacts,
        logs: result.logs,
      });
    } catch (error) {
      updateJob(job, {
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      processing = false;
      void processQueue();
    }
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders());
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/") {
      return send(res, 200, GATEWAY_UI_HTML, "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/health") {
      return json(res, 200, { ok: true, queued: queue.length, busy: processing });
    }
    if (req.method === "GET" && url.pathname === "/api/capabilities") {
      return json(res, 200, {
        providers: [
          {
            id: "chatgpt",
            models: GATEWAY_MODEL_TIERS,
            features: ["chat", "research", "image"],
          },
          { id: "gemini", models: GATEWAY_MODEL_TIERS, features: ["chat", "research", "image"] },
        ],
      });
    }
    if (url.pathname.startsWith("/api/") && !authorized(req, options.token)) {
      return json(res, 401, { error: "unauthorized" });
    }
    if (req.method === "POST" && url.pathname === "/api/jobs") {
      try {
        const task = JSON.parse(await readBody(req)) as GatewayTaskRequest;
        validateTask(task);
        const normalizedTask = normalizeGatewayTask(task);
        const now = new Date().toISOString();
        const job: GatewayJob = {
          ...normalizedTask,
          id: randomUUID(),
          status: "queued",
          createdAt: now,
          updatedAt: now,
          artifacts: [],
          logs: [],
        };
        jobs.set(job.id, job);
        queue.push(job.id);
        logger(`[gateway] queued ${job.id}: ${job.provider}/${job.feature}/${job.model}`);
        void processQueue();
        return json(res, 202, publicJob(job));
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }
    const artifactMatch = url.pathname.match(/^\/api\/jobs\/([^/]+)\/artifacts\/([^/]+)$/);
    if (req.method === "GET" && artifactMatch) {
      const job = jobs.get(artifactMatch[1] ?? "");
      const name = decodeURIComponent(artifactMatch[2] ?? "");
      const artifact = job?.artifacts.find((item) => item.name === name);
      if (!artifact || path.basename(artifact.path) !== name)
        return json(res, 404, { error: "not_found" });
      try {
        const data = await readFile(artifact.path);
        return send(res, 200, data, contentType(name));
      } catch {
        return json(res, 404, { error: "not_found" });
      }
    }
    const jobMatch = url.pathname.match(/^\/api\/jobs\/([^/]+)$/);
    if (req.method === "GET" && jobMatch) {
      const job = jobs.get(jobMatch[1] ?? "");
      return job ? json(res, 200, publicJob(job)) : json(res, 404, { error: "not_found" });
    }
    return json(res, 404, { error: "not_found" });
  });

  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(options.port ?? 8787, options.host ?? "127.0.0.1", resolve),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to determine gateway port.");
  return {
    port: address.port,
    close: async () =>
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

function updateJob(job: GatewayJob, patch: Partial<GatewayJob>) {
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
}
function publicJob(job: GatewayJob) {
  const { path: _path, ...rest } = job as GatewayJob & { path?: string };
  return {
    ...rest,
    artifacts: job.artifacts.map(({ path: _artifactPath, ...artifact }) => artifact),
  };
}
function authorized(req: http.IncomingMessage, token?: string) {
  return !token || req.headers.authorization === `Bearer ${token}`;
}
async function readBody(req: http.IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}
function json(res: http.ServerResponse, status: number, body: unknown) {
  return send(res, status, JSON.stringify(body), "application/json; charset=utf-8");
}
function send(res: http.ServerResponse, status: number, body: string | Buffer, type: string) {
  res.writeHead(status, { "content-type": type, ...corsHeaders() });
  res.end(body);
}
function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
  };
}
function contentType(name: string) {
  if (/\.png$/i.test(name)) return "image/png";
  if (/\.jpe?g$/i.test(name)) return "image/jpeg";
  if (/\.md$/i.test(name)) return "text/markdown; charset=utf-8";
  return "application/octet-stream";
}
