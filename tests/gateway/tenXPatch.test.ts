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
    sendButton: 'button.send-button, button[aria-label="Send message"]',
    async submitPrompt(page, prompt) {
        // Gemini mode/tool menus sometimes leave a transparent CDK backdrop open.
        // Dismiss it before focusing the composer, otherwise Playwright click is intercepted.
        await page.keyboard.press('Escape').catch(() => { });
        await page.waitForTimeout(300);
        await submitPromptToComposer(page, prompt, {
            composerSelector: SELECTORS.composer,
            sendButtonSelector: SELECTORS.sendButton,
        });
    },
        browser = await launchBrowser({
            provider: providerName,
            headless,
            url: provider.config.url,
            profileMode,
        });
        await provider.actions.submitPrompt(browser.page, options.prompt);
        // Step 3: Wait for the initial response to appear`;

    const patched = patchTenXChatGeminiSource(source);

    expect(patched).toContain("clickGeminiMenuOption(page, 'More uploads')");
    expect(patched).toContain("Gemini Deep Research is not available");
    expect(patched).toContain("(?:start|begin)(?: deep)? research");
    expect(patched).toContain("Clicking Gemini research plan start");
    expect(patched).toContain("Gemini research plan start confirmed");
    expect(patched).toContain("Gemini research plan click did not advance");
    expect(patched).toContain("startResearchFallbackSubmitted");
    expect(patched).toContain("provider.actions.submitPrompt(browser.page, 'Start research')");
    expect(patched).toContain("Gemini research did not start after prompt submission");
    expect(patched).toContain("Gemini temporary page error");
    expect(patched).toContain("waitingForStartResearch");
    expect(patched).toContain("Here's my plan to tackle that topic");
    expect(patched).toContain("Date.now() + 180_000");
    expect(patched).toContain('button[aria-label="Stop response"]');
    expect(patched).toContain("oracle-gemini-send-button-v3");
    expect(patched).toContain("oracle-gemini-submit-prompt-fallback-v2");
    expect(patched).toContain('button[aria-label*="Send"]');
    expect(patched).toContain("sendTimeout: 15_000");
    expect(patched).toContain("await page.keyboard.press('Enter')");
    expect(patched).toContain("oracle-gemini-headed-persistent-profile");
    expect(patched).toContain("persistent: providerName === 'gemini' && headless === false");
    expect(patchTenXChatGeminiSource(patched)).toBe(patched);
  });

  it("adds Gemini Deep Research fallback selectors for current report DOM", () => {
    const source = `
const geminiResearch = {
    progressSelector: '.research-progress, .thinking-indicator, model-response [class*="progress"]',
    async getProgress(page) {
        const el = page
            .locator('.research-progress, .thinking-indicator, model-response [class*="progress"]')
            .first();
        return (await el.textContent().catch(() => '')) ?? '';
    },
    async isResearching(page) {
        // Check for active research indicators
        const indicators = [
            '.research-progress',
            '.thinking-indicator',
            'button[aria-label="Stop generating"]',
            'button[aria-label="Cancel"]',
            'model-response [class*="loading"]',
            'model-response [class*="progress"]',
        ];
        for (const sel of indicators) {
            const visible = await page
                .locator(sel)
                .first()
                .isVisible()
                .catch(() => false);
            if (visible)
                return true;
        }
        return false;
    },
    async getReport(page) {
        const responseTurn = page
            .locator('model-response .model-response-text, model-response message-content')
            .last();
        return (await responseTurn.textContent().catch(() => ''))?.trim() ?? '';
    },
};
        await provider.actions.submitPrompt(browser.page, options.prompt);
        // Step 3: Wait for the initial response to appear`;

    const patched = patchTenXChatGeminiSource(source);

    expect(patched).toContain("oracle-gemini-current-report-dom");
    expect(patched).toContain("oracle-gemini-current-report-dom-v8");
    expect(patched).toContain("oracle-gemini-report-card-complete-v1");
    expect(patched).toContain("Sources used in the report");
    expect(patched).toContain("Gemini research stayed on Starting research for over 10 minutes");
    expect(patched).toContain("gemini-research-canvas");
    expect(patched).toContain("Completed your research");
    expect(patched).toContain("Deep Research report");
    expect(patched).toContain("(?:open|view|show|read)");
    expect(patched).toContain("(?:start|begin)(?: deep)? research");
    expect(patched).toContain("(?:create|generate) report");
    expect(patched).toContain("hasWorkflowOnly");
    expect(patched).toContain("workflowPenalty");
    expect(patched).toContain("button[aria-label=\"Stop response\"]");
  });

  it("upgrades the previous Gemini report DOM patch in cached 10x-chat installs", () => {
    const source = `
const geminiResearch = {
    async activateResearch(page) {
        const activated = await activateGeminiTool(page, 'Deep Research');
        if (!activated) {
            throw new Error('Gemini Deep Research is not available in the current account or UI.');
        }
    },
    // oracle-gemini-current-report-dom: Gemini's current Deep Research UI may render
    // reports outside the older model-response/progress selectors.
    progressSelector: '.research-progress, .thinking-indicator, model-response [class*="progress"], .gemini-research-canvas, [data-test-id*="research"], [class*="research"]',
    async getProgress(page) {
        return await page.evaluate(() => '').catch(() => '');
    },
    async isResearching(page) {
        const state = await page.evaluate(() => ({ hasStopControl: false, hasCompletion: false }));
        if (state.hasCompletion)
            return false;
        return false;
    },
    async getReport(page) {
        const responseTurn = page
            .locator('model-response .model-response-text, model-response message-content, .gemini-research-canvas, [data-test-id*="research"], [class*="research-report"], [class*="research"] article')
            .last();
        const oldReport = (await responseTurn.textContent().catch(() => ''))?.trim() ?? '';
        if (oldReport.length >= 10)
            return oldReport;
        return '';
    },
    async getReportHtml(page) {
        return '';
    },
};
const chatgptResearch = {};
        await provider.actions.submitPrompt(browser.page, options.prompt);
        // oracle-gemini-start-research-v4: Gemini may present a research plan that needs confirmation.`;

    const patched = patchTenXChatGeminiSource(source);

    expect(patched).toContain("oracle-gemini-current-report-dom-v8");
    expect(patched).not.toContain("if (oldReport.length >= 10)");
    expect(patched).toContain("(?:create|generate) report");
    expect(patched).toContain("hasWorkflowOnly");
  });

  it("upgrades the previous Gemini Start research patch in cached 10x-chat installs", () => {
    const source = `
        await provider.actions.submitPrompt(browser.page, options.prompt);
        // oracle-gemini-start-research-v5: Gemini may present a research plan that needs confirmation.
        if (providerName === 'gemini') {
            const confirmationDeadline = Date.now() + 180_000;
            let researchStarted = false;
            while (Date.now() < confirmationDeadline) {
                const clickedLabel = await browser.page.evaluate(() => 'Start research Start research');
                if (clickedLabel) {
                    console.log(chalk.dim(\`Starting Gemini research plan: \${clickedLabel}\`));
                    await browser.page.waitForTimeout(1000);
                    researchStarted = true;
                    break;
                }
                const waitingForStartResearch = await browser.page.evaluate(() => true);
                if (waitingForStartResearch) {
                    await browser.page.waitForTimeout(1000);
                    continue;
                }
            }
            if (!researchStarted) {
                throw new Error('Gemini research did not start after prompt submission.');
            }
        }
        // Step 3: Wait for the initial response to appear`;

    const patched = patchTenXChatGeminiSource(source);

    expect(patched).toContain("oracle-gemini-start-research-v6");
    expect(patched).toContain("startResearchFallbackSubmitted");
    expect(patched).toContain("Gemini research plan click did not advance");
    expect(patched).not.toContain("Starting Gemini research plan");
    expect(
      patched.match(/await provider\.actions\.submitPrompt\(browser\.page, options\.prompt\);/g)
        ?.length,
    ).toBe(1);
  });
});
