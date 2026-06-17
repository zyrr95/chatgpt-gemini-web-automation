import path from "node:path";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";

const PATCH_MARKER = "oracle-gemini-deep-research-submenu";
const START_RESEARCH_MARKER = "oracle-gemini-start-research-v4";
const PREVIOUS_START_RESEARCH_MARKER = "oracle-gemini-start-research-v3";
const OLDER_START_RESEARCH_MARKER = "oracle-gemini-start-research-v2";
const OLD_START_RESEARCH_MARKER = "oracle-gemini-start-research";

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
  const startResearchNeedle = `        await provider.actions.submitPrompt(browser.page, options.prompt);
        // Step 3: Wait for the initial response to appear`;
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
                    console.log(chalk.dim(\`Starting Gemini research plan: \${clickedLabel}\`));
                    await browser.page.waitForTimeout(1000);
                    researchStarted = true;
                    break;
                }
                const progress = await researchConfig.getProgress(browser.page);
                const researching = await researchConfig.isResearching(browser.page);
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
    source.includes(PREVIOUS_START_RESEARCH_MARKER) ||
    source.includes(OLDER_START_RESEARCH_MARKER) ||
    source.includes(OLD_START_RESEARCH_MARKER) ||
    source.includes(stopResponseNeedle) ||
    source.includes(stopResponseReplacement) ||
    source.includes(toolNeedle) ||
    source.includes(activationNeedle) ||
    source.includes(startResearchNeedle);
  if (!source.includes(PATCH_MARKER)) {
    patched = patched
      .replace(toolNeedle, toolReplacement)
      .replace(activationNeedle, activationReplacement);
  }
  if (!patched.includes(stopResponseReplacement)) {
    patched = patched.replaceAll(stopResponseNeedle, stopResponseReplacement);
  }
  if (!source.includes(START_RESEARCH_MARKER)) {
    patched = patched
      .replace(PREVIOUS_START_RESEARCH_MARKER, START_RESEARCH_MARKER)
      .replace(OLDER_START_RESEARCH_MARKER, START_RESEARCH_MARKER)
      .replace(
        "const confirmationDeadline = Date.now() + 60_000;",
        "const confirmationDeadline = Date.now() + 180_000;",
      )
      .replace(oldStartResearchBlock, startResearchReplacement)
      .replace(startResearchNeedle, startResearchReplacement);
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
