import path from "node:path";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";

const PATCH_MARKER = "oracle-gemini-deep-research-submenu";
const START_RESEARCH_MARKER = "oracle-gemini-start-research-v6";
const PREVIOUS_V5_START_RESEARCH_MARKER = "oracle-gemini-start-research-v5";
const PREVIOUS_V4_START_RESEARCH_MARKER = "oracle-gemini-start-research-v4";
const CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v8";
const CURRENT_REPORT_CARD_MARKER = "oracle-gemini-report-card-complete-v1";
const PREVIOUS_V7_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v7";
const PREVIOUS_V6_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v6";
const PREVIOUS_V5_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v5";
const PREVIOUS_V4_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v4";
const PREVIOUS_V3_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v3";
const PREVIOUS_V2_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom-v2";
const PREVIOUS_CURRENT_REPORT_DOM_MARKER = "oracle-gemini-current-report-dom";
const PREVIOUS_START_RESEARCH_MARKER = "oracle-gemini-start-research-v3";
const OLDER_START_RESEARCH_MARKER = "oracle-gemini-start-research-v2";
const OLD_START_RESEARCH_MARKER = "oracle-gemini-start-research";
const SEND_BUTTON_MARKER = "oracle-gemini-send-button-v3";
const PREVIOUS_SEND_BUTTON_MARKER = "oracle-gemini-send-button-v2";
const SUBMIT_PROMPT_MARKER = "oracle-gemini-submit-prompt-fallback-v2";
const PREVIOUS_SUBMIT_PROMPT_MARKER = "oracle-gemini-submit-prompt-fallback";
const HEADED_PERSISTENT_MARKER = "oracle-gemini-headed-persistent-profile";

export function patchTenXChatGeminiSource(source: string): string {
  const toolNeedle = `    const toolClicked = await clickGeminiMenuOption(page, tool);
    if (toolClicked) {
        await page.waitForTimeout(500);
        return true;
    }
    await page.keyboard.press('Escape').catch(() => { });
    return false;`;
  const toolReplacement = `    const toolClicked = await clickGeminiMenuOption(page, tool);
    if (toolClicked) {
        await page.waitForTimeout(500);
        return true;
    }
    // ${PATCH_MARKER}: Gemini moved tools such as Deep Research into More uploads.
    const moreUploadsClicked = await clickGeminiMenuOption(page, 'More uploads');
    if (moreUploadsClicked) {
        await page.waitForTimeout(750);
        const nestedToolClicked = await clickGeminiMenuOption(page, tool);
        if (nestedToolClicked) {
            await page.waitForTimeout(500);
            return true;
        }
    }
    await page.keyboard.press('Escape').catch(() => { });
    return false;`;

  const activationNeedle = `        await activateGeminiTool(page, 'Deep Research');
        // If not visible, Gemini may auto-route to deep research based on prompt`;
  const activationReplacement = `        // ${PATCH_MARKER}: require the nested Gemini tool to be active.
        const activated = await activateGeminiTool(page, 'Deep Research');
        if (!activated) {
            throw new Error('Gemini Deep Research is not available in the current account or UI.');
        }`;
  const stopResponseNeedle = 'button[aria-label="Stop generating"], button[aria-label="Cancel"]';
  const stopResponseReplacement =
    'button[aria-label="Stop generating"], button[aria-label="Stop response"], button[aria-label="Cancel"]';
  const sendButtonNeedle = `    sendButton: 'button.send-button, button[aria-label="Send message"]',`;
  const sendButtonReplacement = `    // ${SEND_BUTTON_MARKER}: Gemini has changed send button labels across UI revisions.
    sendButton: 'button.send-button, button[aria-label="Send message"], button[aria-label*="Send"], button[aria-label*="Submit"], button[data-test-id*="send"], button[data-test-id*="submit"], button:has([aria-label*="Send"]), button:has([aria-label*="Submit"]), material-button[aria-label*="Send"], material-button[aria-label*="Submit"]',`;
  const submitPromptNeedle = `    async submitPrompt(page, prompt) {
        // Gemini mode/tool menus sometimes leave a transparent CDK backdrop open.
        // Dismiss it before focusing the composer, otherwise Playwright click is intercepted.
        await page.keyboard.press('Escape').catch(() => { });
        await page.waitForTimeout(300);
        await submitPromptToComposer(page, prompt, {
            composerSelector: SELECTORS.composer,
            sendButtonSelector: SELECTORS.sendButton,
        });
    },`;
  const submitPromptReplacement = `    async submitPrompt(page, prompt) {
        // ${SUBMIT_PROMPT_MARKER}: Gemini occasionally hides or renames the send button
        // after tool-mode changes; fall back to keyboard submission.
        await page.keyboard.press('Escape').catch(() => { });
        await page.waitForTimeout(300);
        try {
            await submitPromptToComposer(page, prompt, {
                composerSelector: SELECTORS.composer,
                sendButtonSelector: SELECTORS.sendButton,
                sendTimeout: 15_000,
            });
            return;
        }
        catch (error) {
            const composer = page.locator(SELECTORS.composer).first();
            await composer.waitFor({ state: 'visible', timeout: 10_000 });
            await composer.click();
            await page.keyboard.press('ControlOrMeta+a').catch(() => {});
            await page.keyboard.press('Backspace').catch(() => {});
            await page.keyboard.insertText(prompt);
            await page.waitForTimeout(500);
            const clicked = await page.evaluate(() => {
                const controls = Array.from(document.querySelectorAll('button,[role="button"],material-button'))
                    .filter((element) =>
                        element instanceof HTMLElement &&
                        element.offsetWidth > 0 &&
                        element.offsetHeight > 0)
                    .map((element) => {
                        const rect = element.getBoundingClientRect();
                        const label = [
                            element.textContent ?? '',
                            element.getAttribute('aria-label') ?? '',
                            element.getAttribute('title') ?? '',
                            element.getAttribute('data-test-id') ?? '',
                        ].join(' ').replace(/\\s+/g, ' ').trim();
                        return { element, rect, label };
                    });
                for (const { element, label } of controls) {
                    if (/\\b(?:send|submit)\\b/i.test(label)) {
                        element.click();
                        return true;
                    }
                }
                const composer = document.querySelector('.ql-editor[contenteditable="true"], div[role="textbox"][aria-label*="prompt"]');
                const composerRect = composer instanceof HTMLElement ? composer.getBoundingClientRect() : null;
                const nearby = controls
                    .filter(({ rect }) =>
                        composerRect &&
                        rect.top >= composerRect.top - 40 &&
                        rect.bottom <= composerRect.bottom + 80 &&
                        rect.left >= composerRect.left)
                    .sort((a, b) => b.rect.left - a.rect.left);
                for (const { element, label } of nearby) {
                    if (/\\b(?:microphone|voice|upload|attach|model|pro|deep research)\\b/i.test(label))
                        continue;
                    if (!(element instanceof HTMLElement) ||
                        element.offsetWidth === 0 ||
                        element.offsetHeight === 0)
                        continue;
                    element.click();
                    return true;
                }
                return false;
            }).catch(() => false);
            if (!clicked)
                await page.keyboard.press('ControlOrMeta+Enter').catch(async () => {
                    await page.keyboard.press('Enter');
                });
            await page.waitForTimeout(1500);
            const submitted = await page.evaluate(() => {
                const text = (document.body.innerText ?? '').replace(/\\s+/g, ' ').trim();
                return /(?:Here's my plan to tackle that topic|Research Websites|Start research|Stop response|Stop generating|thinking|researching)/i.test(text);
            }).catch(() => false);
            if (!submitted)
                throw error;
        }
    },`;
  const geminiResearchNeedle = `    progressSelector: '.research-progress, .thinking-indicator, model-response [class*="progress"]',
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
    },`;
  const geminiResearchReplacement = `    // ${CURRENT_REPORT_DOM_MARKER}: Gemini's current Deep Research UI may render
    // reports outside the older model-response/progress selectors.
    progressSelector: '.research-progress, .thinking-indicator, model-response [class*="progress"], .gemini-research-canvas, [data-test-id*="research"], [class*="research"]',
    async getProgress(page) {
        return await page.evaluate(() => {
            const text = (document.body?.innerText ?? '').replace(/\\s+/g, ' ').trim();
            const progressMatch = text.match(/(?:researching|thinking|checking sources|searching|analyzing|still working|finalizing)[^.!?]{0,160}/i);
            return progressMatch?.[0] ?? '';
        }).catch(() => '');
    },
    async isResearching(page) {
        const state = await page.evaluate(() => {
            const text = (document.body?.innerText ?? '').replace(/\\s+/g, ' ').trim();
            const controls = Array.from(document.querySelectorAll('button,[role="button"],material-button'))
                .filter((element) => element instanceof HTMLElement && element.offsetWidth > 0 && element.offsetHeight > 0)
                .map((element) => [
                    element.textContent ?? '',
                    element.getAttribute('aria-label') ?? '',
                    element.getAttribute('title') ?? '',
                ].join(' ').replace(/\\s+/g, ' ').trim())
                .join(' | ');
            const hasStopControl = /\\b(?:stop response|stop generating|cancel)\\b/i.test(controls);
            const hasWorkflowOnly = /Research Websites\\s*\\(?1\\)?.*Analyze Results.*Create Report/i.test(text) && text.length < 1200;
            const hasStartingResearchCard = /\\bStarting research\\.{0,3}\\b/i.test(text) &&
                /Great\\. While I'm researching, feel free to leave this chat/i.test(text);
            if (hasStartingResearchCard) {
                const globalWindow = window;
                globalWindow.__oracleGeminiStartingResearchAt ??= Date.now();
            }
            else {
                delete window.__oracleGeminiStartingResearchAt;
            }
            const startingResearchMs = typeof window.__oracleGeminiStartingResearchAt === 'number'
                ? Date.now() - window.__oracleGeminiStartingResearchAt
                : 0;
            // ${CURRENT_REPORT_CARD_MARKER}: Gemini may finish as a report card plus side panel.
            const hasReportCard = /OK,? starting now\\.? As soon as your report is ready/i.test(text) &&
                /\\bThoughts\\b/i.test(text) &&
                /\\bCreate\\b/i.test(controls) &&
                !hasWorkflowOnly;
            const hasReportDocument = /\\bSources used in the report\\b/i.test(text) &&
                /\\b(?:Share & Export|Contents|Create)\\b/i.test(text) &&
                !hasWorkflowOnly;
            const hasCompletion = /(?:Completed your research|I've completed your research|Deep Research report|Research Report)/i.test(text) && !hasWorkflowOnly;
            if (hasReportDocument)
                return { hasStopControl: false, hasCompletion: true, hasReportCard: true, startingResearchMs };
            for (const element of Array.from(document.querySelectorAll('button,[role="button"],material-button'))) {
                if (!(element instanceof HTMLElement) ||
                    element.offsetWidth === 0 ||
                    element.offsetHeight === 0)
                    continue;
                const label = [
                    element.textContent ?? '',
                    element.getAttribute('aria-label') ?? '',
                    element.getAttribute('title') ?? '',
                ].join(' ').replace(/\\s+/g, ' ').trim();
                if (/\\b(?:start|begin)(?: deep)? research\\b/i.test(label) || /\\b(?:create|generate) report\\b/i.test(label)) {
                    element.click();
                    return { hasStopControl: true, hasCompletion: false };
                }
            }
            return { hasStopControl: hasStopControl || hasWorkflowOnly || hasStartingResearchCard, hasCompletion, hasReportCard, startingResearchMs };
        }).catch(() => ({ hasStopControl: false, hasCompletion: false, hasReportCard: false, startingResearchMs: 0 }));
        if (state.startingResearchMs > 600_000) {
            throw new Error('Gemini research stayed on Starting research for over 10 minutes.');
        }
        if (state.hasCompletion || state.hasReportCard)
            return false;
        if (state.hasStopControl)
            return true;
        const indicators = [
            '.research-progress',
            '.thinking-indicator',
            'button[aria-label="Stop generating"]',
            'button[aria-label="Stop response"]',
            'button[aria-label="Cancel"]',
            'model-response [class*="loading"]',
            'model-response [class*="progress"]',
            '.gemini-research-canvas [class*="loading"]',
            '[class*="research"][class*="progress"]',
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
        await page.evaluate(() => {
            const candidates = Array.from(document.querySelectorAll(
                'button,[role="button"],a,material-button,[tabindex="0"],model-response *'
            ));
            for (const element of candidates) {
                if (!(element instanceof HTMLElement) ||
                    element.offsetWidth === 0 ||
                    element.offsetHeight === 0)
                    continue;
                const label = [
                    element.textContent ?? '',
                    element.getAttribute('aria-label') ?? '',
                    element.getAttribute('title') ?? '',
                ].join(' ').replace(/\\s+/g, ' ').trim();
                if (/\\b(?:open|view|show|read)\\b.*\\breport\\b/i.test(label) ||
                    /\\breport\\b.*\\b(?:open|view|show|read)\\b/i.test(label) ||
                    (/\\b(?:support|status|research)\\b/i.test(label) && label.length >= 20 && label.length <= 120)) {
                    element.click();
                    return;
                }
            }
        }).catch(() => {});
        await page.waitForTimeout(3000).catch(() => {});
        await page.evaluate(() => {
            for (const element of Array.from(document.querySelectorAll('button,[role="button"],material-button'))) {
                if (!(element instanceof HTMLElement) ||
                    element.offsetWidth === 0 ||
                    element.offsetHeight === 0)
                    continue;
                const label = [
                    element.textContent ?? '',
                    element.getAttribute('aria-label') ?? '',
                    element.getAttribute('title') ?? '',
                ].join(' ').replace(/\\s+/g, ' ').trim();
                if (/\\bthoughts\\b/i.test(label)) {
                    element.click();
                    return;
                }
            }
        }).catch(() => {});
        await page.waitForTimeout(1000).catch(() => {});
        const responseTurn = page
            .locator('model-response .model-response-text, model-response message-content, .gemini-research-canvas, [data-test-id*="research"], [class*="research-report"], [class*="research"] article')
            .last();
        const isWorkflowOnly = (text) =>
            /Research Websites\\s*\\(?1\\)?.*Analyze Results.*Create Report/i.test(text) && text.length < 1200;
        const oldReport = ((await responseTurn.textContent().catch(() => ''))?.trim() ?? '').replace(/\\s+/g, ' ');
        if (oldReport.length >= 500 && /\\bSources used in the report\\b/i.test(oldReport) && !isWorkflowOnly(oldReport))
            return oldReport;
        return await page.evaluate(() => {
            const isWorkflowOnly = (text) =>
                /Research Websites\\s*\\(?1\\)?.*Analyze Results.*Create Report/i.test(text) && text.length < 1200;
            const candidates = Array.from(document.querySelectorAll(
                'model-response, message-content, article, main, .gemini-research-canvas, [class*="research"], [class*="report"], [class*="conversation"], [class*="panel"]'
            ));
            const scored = candidates
                .filter((element) => element instanceof HTMLElement && element.offsetWidth > 0 && element.offsetHeight > 0)
                .map((element) => {
                    const text = (element.textContent ?? '').replace(/\\s+/g, ' ').trim();
                    const workflowPenalty = isWorkflowOnly(text) ? 100000 : 0;
                    const score =
                        text.length +
                        (/(?:Completed your research|I've completed your research|Deep Research report|Research Report)/i.test(text) ? 10000 : 0) +
                        (/\\bSources used in the report\\b/i.test(text) ? 20000 : 0) +
                        (/(?:Sources|Google Search|Report)/i.test(text) ? 1000 : 0) -
                        workflowPenalty;
                    return { text, score };
                })
                .filter((item) => item.text.length >= 80 && !isWorkflowOnly(item.text))
                .sort((a, b) => b.score - a.score);
            return scored[0]?.text ?? '';
        }).catch(() => '');
    },`;
  const startResearchNeedle = `        await provider.actions.submitPrompt(browser.page, options.prompt);
        // Step 3: Wait for the initial response to appear`;
  const launchBrowserNeedle = `        browser = await launchBrowser({
            provider: providerName,
            headless,
            url: provider.config.url,
            profileMode,
        });`;
  const launchBrowserReplacement = `        browser = await launchBrowser({
            provider: providerName,
            headless,
            url: provider.config.url,
            profileMode,
            // ${HEADED_PERSISTENT_MARKER}: VM headed Gemini research should reuse the
            // shared login profile instead of a temporary Playwright profile.
            persistent: providerName === 'gemini' && headless === false,
        });`;
  const oldStartResearchBlock = `        await provider.actions.submitPrompt(browser.page, options.prompt);
        // ${OLD_START_RESEARCH_MARKER}: Gemini may present a research plan that needs confirmation.
        if (providerName === 'gemini') {
            const confirmationDeadline = Date.now() + 60_000;
            while (Date.now() < confirmationDeadline) {
                const startResearchButton = browser.page
                    .locator('button:has-text("Start research"), [role="button"]:has-text("Start research")')
                    .first();
                if (await startResearchButton.isVisible().catch(() => false)) {
                    console.log(chalk.dim('Starting Gemini research plan...'));
                    await startResearchButton.click();
                    await browser.page.waitForTimeout(1000);
                    break;
                }
                const progress = await researchConfig.getProgress(browser.page);
                const researching = await researchConfig.isResearching(browser.page);
                if (progress.length > 0 || researching)
                    break;
                await browser.page.waitForTimeout(2000);
            }
        }
        // Step 3: Wait for the initial response to appear`;
  const startResearchReplacement = `        await provider.actions.submitPrompt(browser.page, options.prompt);
        // ${START_RESEARCH_MARKER}: Gemini may present a research plan that needs confirmation.
        if (providerName === 'gemini') {
            const confirmationDeadline = Date.now() + 180_000;
            let researchStarted = false;
            let startResearchFallbackSubmitted = false;
            while (Date.now() < confirmationDeadline) {
                const pageError = await browser.page.evaluate(() => {
                    const text = (document.body.innerText ?? '').replace(/\\s+/g, ' ').trim();
                    return text.match(/(?:I'm sorry, )?(?:it looks like )?something went wrong\\.?/i)?.[0] ?? '';
                });
                if (pageError) {
                    throw new Error(\`Gemini temporary page error: \${pageError}\`);
                }
                const clickedLabel = await browser.page.evaluate(() => {
                    const candidates = Array.from(document.querySelectorAll(
                        'button,[role="button"],material-button,[tabindex="0"]'
                    ));
                    for (const element of candidates) {
                        if (!(element instanceof HTMLElement) ||
                            element.offsetWidth === 0 ||
                            element.offsetHeight === 0)
                            continue;
                        const label = [
                            element.textContent ?? '',
                            element.getAttribute('aria-label') ?? '',
                            element.getAttribute('title') ?? '',
                        ].join(' ').replace(/\\s+/g, ' ').trim();
                        if (/\\b(?:start|begin)(?: deep)? research\\b/i.test(label)) {
                            element.click();
                            return label;
                        }
                    }
                    return '';
                });
                if (clickedLabel) {
                    console.log(chalk.dim(\`Clicking Gemini research plan start: \${clickedLabel}\`));
                    await browser.page.waitForTimeout(2000);
                    const clickStartedResearch = await browser.page.evaluate(() => {
                        const text = (document.body.innerText ?? '').replace(/\\s+/g, ' ').trim();
                        const controls = Array.from(document.querySelectorAll('button,[role="button"],material-button'))
                            .filter((element) =>
                                element instanceof HTMLElement &&
                                element.offsetWidth > 0 &&
                                element.offsetHeight > 0)
                            .map((element) => [
                                element.textContent ?? '',
                                element.getAttribute('aria-label') ?? '',
                                element.getAttribute('title') ?? '',
                            ].join(' ').replace(/\\s+/g, ' ').trim())
                            .join(' | ');
                        const stillWaitingForStart = /Here's my plan to tackle that topic/i.test(text) &&
                            /\\b(?:start|begin)(?: deep)? research\\b/i.test(controls);
                        return !stillWaitingForStart && (
                            /\\b(?:Starting research|researching|thinking|checking sources|analyzing|finalizing)\\b/i.test(text) ||
                            /\\b(?:stop response|stop generating|cancel)\\b/i.test(controls)
                        );
                    }).catch(() => false);
                    if (clickStartedResearch) {
                        console.log(chalk.dim('Gemini research plan start confirmed.'));
                        researchStarted = true;
                        break;
                    }
                    if (!startResearchFallbackSubmitted) {
                        console.log(chalk.dim('Gemini research plan click did not advance; submitting Start research fallback.'));
                        startResearchFallbackSubmitted = true;
                        await provider.actions.submitPrompt(browser.page, 'Start research').catch(async () => {
                            await browser.page.keyboard.insertText('Start research').catch(() => {});
                            await browser.page.keyboard.press('Enter').catch(() => {});
                        });
                        await browser.page.waitForTimeout(3000);
                    }
                    continue;
                }
                const waitingForStartResearch = await browser.page.evaluate(() => {
                    const text = (document.body.innerText ?? '').replace(/\\s+/g, ' ').trim();
                    return /Here's my plan to tackle that topic/i.test(text) ||
                        /Research Websites\\s*\\(?1\\)?.*Analyze Results.*Create Report/i.test(text);
                }).catch(() => false);
                const progress = await researchConfig.getProgress(browser.page);
                const researching = await researchConfig.isResearching(browser.page);
                if (waitingForStartResearch) {
                    await browser.page.waitForTimeout(1000);
                    continue;
                }
                if (progress.length > 0 || researching) {
                    researchStarted = true;
                    break;
                }
                await browser.page.waitForTimeout(2000);
            }
            if (!researchStarted) {
                const diagnostics = await browser.page.evaluate(() => {
                    const labels = Array.from(document.querySelectorAll(
                        'button,[role="button"],material-button,[tabindex="0"]'
                    ))
                        .filter((element) =>
                            element instanceof HTMLElement &&
                            element.offsetWidth > 0 &&
                            element.offsetHeight > 0)
                        .map((element) => [
                            element.textContent ?? '',
                            element.getAttribute('aria-label') ?? '',
                            element.getAttribute('title') ?? '',
                        ].join(' ').replace(/\\s+/g, ' ').trim())
                        .filter(Boolean)
                        .slice(-30);
                    return labels.join(' | ');
                }).catch(() => '');
                throw new Error(
                    \`Gemini research did not start after prompt submission. Visible controls: \${diagnostics || 'none'}\`
                );
            }
        }
        // Step 3: Wait for the initial response to appear`;

  let patched = source;
  const recognized =
    source.includes(PATCH_MARKER) ||
    source.includes(START_RESEARCH_MARKER) ||
    source.includes(PREVIOUS_V5_START_RESEARCH_MARKER) ||
    source.includes(PREVIOUS_V4_START_RESEARCH_MARKER) ||
    source.includes(CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_V7_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_V6_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_V5_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_V4_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_V3_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_V2_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_CURRENT_REPORT_DOM_MARKER) ||
    source.includes(PREVIOUS_START_RESEARCH_MARKER) ||
    source.includes(OLDER_START_RESEARCH_MARKER) ||
    source.includes(OLD_START_RESEARCH_MARKER) ||
    source.includes(stopResponseNeedle) ||
    source.includes(stopResponseReplacement) ||
    source.includes(sendButtonNeedle) ||
    source.includes(SEND_BUTTON_MARKER) ||
    source.includes(PREVIOUS_SEND_BUTTON_MARKER) ||
    source.includes(submitPromptNeedle) ||
    source.includes(SUBMIT_PROMPT_MARKER) ||
    source.includes(PREVIOUS_SUBMIT_PROMPT_MARKER) ||
    source.includes(launchBrowserNeedle) ||
    source.includes(HEADED_PERSISTENT_MARKER) ||
    source.includes(toolNeedle) ||
    source.includes(activationNeedle) ||
    source.includes(geminiResearchNeedle) ||
    source.includes(startResearchNeedle);
  if (!source.includes(PATCH_MARKER)) {
    patched = patched
      .replace(toolNeedle, toolReplacement)
      .replace(activationNeedle, activationReplacement);
  }
  if (!patched.includes(stopResponseReplacement)) {
    patched = patched.replaceAll(stopResponseNeedle, stopResponseReplacement);
  }
  if (!patched.includes(SEND_BUTTON_MARKER)) {
    patched = patched.replace(sendButtonNeedle, sendButtonReplacement);
    if (patched.includes(PREVIOUS_SEND_BUTTON_MARKER)) {
      patched = patched.replace(
        /    \/\/ oracle-gemini-send-button-v2:[\s\S]*?    sendButton: '[^']+',/,
        sendButtonReplacement,
      );
    }
  }
  if (!patched.includes(SUBMIT_PROMPT_MARKER)) {
    patched = patched.replace(submitPromptNeedle, submitPromptReplacement);
    if (patched.includes(PREVIOUS_SUBMIT_PROMPT_MARKER)) {
      patched = patched.replace(
        /    async submitPrompt\(page, prompt\) \{\n        \/\/ oracle-gemini-submit-prompt-fallback:[\s\S]*?^    \},/m,
        submitPromptReplacement,
      );
    }
  }
  if (!patched.includes(HEADED_PERSISTENT_MARKER)) {
    patched = patched.replace(launchBrowserNeedle, launchBrowserReplacement);
  }
  if (!patched.includes(CURRENT_REPORT_DOM_MARKER)) {
    const beforeReportPatch = patched;
    patched = patched.replace(geminiResearchNeedle, geminiResearchReplacement);
    if (patched === beforeReportPatch && patched.includes(PREVIOUS_CURRENT_REPORT_DOM_MARKER)) {
      patched = patched.replace(
        /    \/\/ oracle-gemini-current-report-dom(?:-v[2-7])?:[\s\S]*?    async getReportHtml\(page\) \{/,
        `${geminiResearchReplacement}
    async getReportHtml(page) {`,
      );
    }
  }
  if (
    !source.includes(START_RESEARCH_MARKER) ||
    !source.includes("waitingForStartResearch") ||
    !source.includes("startResearchFallbackSubmitted")
  ) {
    const beforeStartPatch = patched;
    patched = patched
      .replace(PREVIOUS_START_RESEARCH_MARKER, START_RESEARCH_MARKER)
      .replace(PREVIOUS_V5_START_RESEARCH_MARKER, START_RESEARCH_MARKER)
      .replace(PREVIOUS_V4_START_RESEARCH_MARKER, START_RESEARCH_MARKER)
      .replace(OLDER_START_RESEARCH_MARKER, START_RESEARCH_MARKER)
      .replace(
        "const confirmationDeadline = Date.now() + 60_000;",
        "const confirmationDeadline = Date.now() + 180_000;",
      )
      .replace(oldStartResearchBlock, startResearchReplacement)
      .replace(startResearchNeedle, startResearchReplacement);
    if (
      patched === beforeStartPatch ||
      (patched.includes(START_RESEARCH_MARKER) &&
        (!patched.includes("waitingForStartResearch") ||
          !patched.includes("startResearchFallbackSubmitted")))
    ) {
      patched = patched.replace(
        /        await provider\.actions\.submitPrompt\(browser\.page, options\.prompt\);\n(?:        await provider\.actions\.submitPrompt\(browser\.page, options\.prompt\);\n)?        \/\/ oracle-gemini-start-research-v[2-6]:[\s\S]*?        \/\/ Step 3: Wait for the initial response to appear/,
        startResearchReplacement,
      );
    }
  }
  if (!recognized) {
    throw new Error("Unsupported 10x-chat Gemini source; update the Oracle compatibility patch.");
  }
  return patched;
}

export async function patchLatestTenXChatCache(npxRoot: string): Promise<string> {
  const entries = await readdir(npxRoot, { withFileTypes: true });
  const candidates: Array<{ packageDir: string; modifiedAt: number }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const packageDir = path.join(npxRoot, entry.name, "node_modules", "10x-chat");
    try {
      candidates.push({ packageDir, modifiedAt: (await stat(packageDir)).mtimeMs });
    } catch {
      // Ignore unrelated npx cache entries.
    }
  }
  candidates.sort((a, b) => b.modifiedAt - a.modifiedAt);
  const packageDir = candidates[0]?.packageDir;
  if (!packageDir) throw new Error("Unable to find 10x-chat in the npx cache.");

  const geminiPath = path.join(packageDir, "dist", "providers", "gemini.js");
  const researchPath = path.join(packageDir, "dist", "core", "research-orchestrator.js");
  const geminiSource = await readFile(geminiPath, "utf8");
  const researchSource = await readFile(researchPath, "utf8");
  const patchedGemini = patchTenXChatGeminiSource(geminiSource);
  const patchedResearch = patchTenXChatGeminiSource(researchSource);
  if (patchedGemini !== geminiSource) await writeFile(geminiPath, patchedGemini);
  if (patchedResearch !== researchSource) await writeFile(researchPath, patchedResearch);
  return path.join(packageDir, "dist", "bin", "cli.js");
}
