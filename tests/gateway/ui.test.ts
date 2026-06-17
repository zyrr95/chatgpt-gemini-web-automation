import { describe, expect, it } from "vitest";
import { GATEWAY_UI_HTML } from "../../src/gateway/ui.js";

describe("gateway UI", () => {
  it("exposes provider, feature, model, token, prompt, and result controls", () => {
    for (const expected of [
      'id="provider"',
      'id="feature"',
      'id="model"',
      'id="token"',
      'id="prompt"',
      'id="run"',
      'id="output"',
      "Deep Research",
      "ChatGPT",
      "Gemini",
      "快速档（自动匹配）",
      "思考档（自动匹配）",
      "modelNames",
      "/api/capabilities",
    ]) {
      expect(GATEWAY_UI_HTML).toContain(expected);
    }
    expect(GATEWAY_UI_HTML).not.toContain("['thinking','Thinking']");
    expect(GATEWAY_UI_HTML).not.toContain("['pro','Pro']");
  });

  it("imports an injected token from the URL fragment without leaving it in the address bar", () => {
    expect(GATEWAY_UI_HTML).toContain("new URLSearchParams(location.hash.slice(1))");
    expect(GATEWAY_UI_HTML).toContain("localStorage.oracleToken=injectedToken");
    expect(GATEWAY_UI_HTML).toContain(
      "history.replaceState(null,'',location.pathname+location.search)",
    );
  });
});
