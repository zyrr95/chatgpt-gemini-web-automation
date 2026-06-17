import { describe, expect, it } from "vitest";
import { buildTaskCommand, normalizeGatewayTask } from "../../src/gateway/taskCommand.js";

describe("buildTaskCommand", () => {
  it("routes ChatGPT deep research through Oracle browser mode", () => {
    const command = buildTaskCommand(
      {
        provider: "chatgpt",
        feature: "research",
        model: "thinking",
        prompt: "Research browser automation APIs.",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-1",
      },
    );

    expect(command.command).toBe(process.execPath);
    expect(command.args).toContain("--browser-research");
    expect(command.args).toContain("deep");
    expect(command.args).toContain("gpt-5.5");
    expect(command.args).toContain("--browser-model-strategy");
    expect(command.args).toContain("current");
  });

  it("maps stable semantic tiers to the current provider models", () => {
    const chatgptFast = buildTaskCommand(
      { provider: "chatgpt", feature: "chat", model: "fast", prompt: "Reply OK." },
      { oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js", jobDir: "/tmp/chatgpt-fast" },
    );
    const chatgptThinking = buildTaskCommand(
      { provider: "chatgpt", feature: "chat", model: "thinking", prompt: "Reply OK." },
      { oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js", jobDir: "/tmp/chatgpt-thinking" },
    );
    const geminiFast = buildTaskCommand(
      { provider: "gemini", feature: "chat", model: "fast", prompt: "Reply OK." },
      { oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js", jobDir: "/tmp/gemini-fast" },
    );
    const geminiThinking = buildTaskCommand(
      { provider: "gemini", feature: "chat", model: "thinking", prompt: "Reply OK." },
      { oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js", jobDir: "/tmp/gemini-thinking" },
    );

    expect(chatgptFast.args).toContain("gpt-5.5-instant");
    expect(chatgptThinking.args).toContain("gpt-5.5");
    expect(geminiFast.args).toContain("gemini-2.5-flash");
    expect(geminiThinking.args).toContain("gemini-3-pro");
  });

  it("normalizes legacy provider model names to stable semantic tiers", () => {
    expect(
      normalizeGatewayTask({
        provider: "chatgpt",
        feature: "chat",
        model: "instant",
        prompt: "Reply OK.",
      }).model,
    ).toBe("fast");
    expect(
      normalizeGatewayTask({
        provider: "gemini",
        feature: "chat",
        model: "flash",
        prompt: "Reply OK.",
      }).model,
    ).toBe("fast");
    expect(
      normalizeGatewayTask({
        provider: "gemini",
        feature: "chat",
        model: "pro",
        prompt: "Reply OK.",
      }).model,
    ).toBe("thinking");
  });

  it("routes Gemini deep research through the 10x-chat adapter", () => {
    const command = buildTaskCommand(
      {
        provider: "gemini",
        feature: "research",
        model: "thinking",
        prompt: "Research browser automation APIs.",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-2",
        tenXChatCommand: "10x-chat",
      },
    );

    expect(command.command).toBe("10x-chat");
    expect(command.args.slice(0, 2)).toEqual(["research", "--provider"]);
    expect(command.args).toContain("gemini");
    expect(command.args).toContain("Pro");
    expect(command.args).toContain("1800000");
  });

  it("runs Gemini deep research headed when the gateway browser mode is visible", () => {
    const command = buildTaskCommand(
      {
        provider: "gemini",
        feature: "research",
        model: "thinking",
        prompt: "Research browser automation APIs.",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-2-visible",
        tenXChatCommand: "10x-chat",
        browserMode: "visible",
      },
    );

    expect(command.args).toContain("--headed");
  });

  it("caps ChatGPT deep research at 30 minutes", () => {
    const command = buildTaskCommand(
      {
        provider: "chatgpt",
        feature: "research",
        model: "thinking",
        prompt: "Research browser automation APIs.",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-chatgpt-research-timeout",
      },
    );

    expect(command.args).toContain("--browser-timeout");
    expect(command.args).toContain("30m");
    expect(command.args).not.toContain("1h");
  });

  it("uses npx 10x-chat when no installed adapter path is configured", () => {
    const command = buildTaskCommand(
      {
        provider: "gemini",
        feature: "research",
        model: "thinking",
        prompt: "Research browser automation APIs.",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-default-adapter",
      },
    );

    expect(command.command).toBe("npx");
    expect(command.args.slice(0, 3)).toEqual(["--yes", "10x-chat@latest", "research"]);
  });

  it("creates an image artifact path for Gemini image generation", () => {
    const command = buildTaskCommand(
      {
        provider: "gemini",
        feature: "image",
        model: "fast",
        prompt: "A clean blue icon.",
        aspectRatio: "1:1",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-3",
      },
    );

    expect(command.args).toContain("gemini-2.5-flash");
    expect(command.args).toContain("--generate-image");
    expect(command.artifactPaths).toEqual(["/tmp/job-3/generated-image.jpg"]);
  });

  it("uses hidden-window browser mode without enabling headless", () => {
    const command = buildTaskCommand(
      {
        provider: "chatgpt",
        feature: "chat",
        model: "instant",
        prompt: "Reply OK.",
      },
      {
        oracleCliPath: "/opt/oracle/dist/bin/oracle-cli.js",
        jobDir: "/tmp/job-hidden",
        browserMode: "hidden",
      },
    );

    expect(command.args).toContain("--browser-hide-window");
    expect(command.args).not.toContain("--browser-headless");
    expect(command.args).toContain("--browser-manual-login");
    expect(command.args).not.toContain("--browser-keep-browser");
  });
});
