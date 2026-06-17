import { describe, expect, it } from "vitest";
import { patchTenXChatGeminiSource } from "../../src/gateway/tenXPatch.js";

describe("10x-chat Gemini compatibility patch", () => {
  it("adds the More uploads fallback and fails when Deep Research is unavailable", () => {
    const source = `
    const toolClicked = await clickGeminiMenuOption(page, tool);
    if (toolClicked) {
        await page.waitForTimeout(500);
        return true;
    }
    await page.keyboard.press('Escape').catch(() => { });
    return false;
        await activateGeminiTool(page, 'Deep Research');
        // If not visible, Gemini may auto-route to deep research based on prompt
        'button[aria-label="Stop generating"], button[aria-label="Cancel"]',
        await provider.actions.submitPrompt(browser.page, options.prompt);
        // Step 3: Wait for the initial response to appear`;

    const patched = patchTenXChatGeminiSource(source);

    expect(patched).toContain("clickGeminiMenuOption(page, 'More uploads')");
    expect(patched).toContain("Gemini Deep Research is not available");
    expect(patched).toContain("(?:start|begin)(?: deep)? research");
    expect(patched).toContain("Starting Gemini research plan");
    expect(patched).toContain("Gemini research did not start after prompt submission");
    expect(patched).toContain("Gemini temporary page error");
    expect(patched).toContain("Date.now() + 180_000");
    expect(patched).toContain('button[aria-label="Stop response"]');
    expect(patchTenXChatGeminiSource(patched)).toBe(patched);
  });
});
