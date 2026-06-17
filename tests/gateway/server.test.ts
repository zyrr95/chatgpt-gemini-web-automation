import http from "node:http";
import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { createGatewayServer } from "../../src/gateway/server.js";

const CAN_LISTEN_LOCALHOST =
  spawnSync(
    process.execPath,
    [
      "-e",
      "const n=require('net'),s=n.createServer();s.on('error',()=>process.exit(1));s.listen(0,'127.0.0.1',()=>s.close(()=>process.exit(0)))",
    ],
    { stdio: "ignore" },
  ).status === 0;

describe("oracle web gateway", () => {
  it.skipIf(!CAN_LISTEN_LOCALHOST)(
    "serves capabilities and completes an asynchronous job",
    async () => {
      const execute = vi.fn(async () => ({
        output: "API result",
        artifacts: [],
        logs: ["started", "finished"],
      }));
      const server = await createGatewayServer({
        host: "127.0.0.1",
        port: 0,
        token: "secret",
        execute,
      });

      const capabilities = await requestJson(server.port, "GET", "/api/capabilities");
      expect(capabilities.status).toBe(200);
      expect(capabilities.body.providers).toHaveLength(2);
      expect(capabilities.body.providers).toEqual([
        expect.objectContaining({ id: "chatgpt", models: ["fast", "thinking"] }),
        expect.objectContaining({ id: "gemini", models: ["fast", "thinking"] }),
      ]);

      const created = await requestJson(server.port, "POST", "/api/jobs", {
        token: "secret",
        body: {
          provider: "chatgpt",
          feature: "chat",
          model: "instant",
          prompt: "Reply with OK.",
        },
      });
      expect(created.status).toBe(202);
      expect(created.body.model).toBe("fast");

      const id = String(created.body.id);
      let job = await requestJson(server.port, "GET", `/api/jobs/${id}`, { token: "secret" });
      for (let attempts = 0; attempts < 20 && job.body.status !== "completed"; attempts += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        job = await requestJson(server.port, "GET", `/api/jobs/${id}`, { token: "secret" });
      }

      expect(job.body.status).toBe("completed");
      expect(job.body.output).toBe("API result");
      expect(execute).toHaveBeenCalledOnce();
      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ model: "fast" }), id);
      await server.close();
    },
  );
});

async function requestJson(
  port: number,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, any> }> {
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  return await new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method,
        headers: {
          ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
          ...(body
            ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) }
            : {}),
        },
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: raw ? JSON.parse(raw) : {},
          });
        });
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}
