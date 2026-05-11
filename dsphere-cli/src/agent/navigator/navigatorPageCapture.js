import { config } from '../../config.js';
import { compileDomCached, compileDomMultiProfile } from '../dom-compiler/compileCache.js';
import { archiveCapturedPageArtifacts } from './navigatorArtifacts.js';

const SCREENSHOT_RETRY_DELAY_MS = 3000;
const SCREENSHOT_MAX_RETRIES = 2;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

/**
 * Take a single screenshot via bridge.
 * @returns {{ dataBase64: string, mimeType: string, width: number, height: number, pageUrl: string, pageTitle: string } | null}
 */
export const takeScreenshot = async (bridgeClient) => {
    const result = await bridgeClient.executeAction(
        { type: 'screenshot' },
        { tabUrl: null, timeoutMs: 15_000 }
    );
    const ar = result?.actionResult || {};
    if (ar.ok && ar.screenshot?.dataBase64) {
        return {
            dataBase64: ar.screenshot.dataBase64,
            mimeType: ar.screenshot.mimeType || 'image/png',
            width: ar.screenshot.width || 0,
            height: ar.screenshot.height || 0,
            pageUrl: String(ar.pageUrl || result?.pageUrl || '').trim(),
            pageTitle: String(ar.pageTitle || result?.pageTitle || '').trim()
        };
    }
    return null;
};

/**
 * Capture current page state: HTML DOM via crawl-html session (all frames merged,
 * SPA-aware), compiled markdown, and screenshot.
 */
export const capturePageState = async ({
    bridgeClient,
    crawlSessionId,
    serverUrl,
    session,
    bridgeHelpers,
    ws,
    targetUrl,
    afterActionSettleMs = 0,
    maxPollMs,
    refScreenshotBase64,
    fallbackHtml = '',
    fallbackCaptureSource = 'bridge-action-fallback',
    screenshotRetryDelayMs = SCREENSHOT_RETRY_DELAY_MS,
    screenshotMaxRetries = SCREENSHOT_MAX_RETRIES,
    taskSessionId = '',
    workspaceDir = '',
    awaitCrawlHtmlPage,
    pollCrawlHtmlPage
}) => {
    if (afterActionSettleMs > 0 && !config.navigatorAdaptiveSettleEnabled) {
        await sleep(afterActionSettleMs);
    }

    let html = '';
    let navHtml = '';
    let url = '';
    let title = '';
    let captureSource = 'none';
    let compiledMarkdown = '';
    let navCompiledMarkdown = '';
    let screenshot = null;
    let screenshotRetries = 0;
    let actionCandidates = [];

    const hasCrawl = crawlSessionId && serverUrl && session && bridgeHelpers;

    const doPollAndCompile = async () => {
        if (!hasCrawl) return;
        try {
            const pushed = await awaitCrawlHtmlPage({
                ws,
                crawlSessionId,
                session,
                targetUrl: targetUrl || null,
                maxWaitMs: maxPollMs
            });
            let page = pushed.page;
            if (!page) {
                page = await pollCrawlHtmlPage({
                    serverUrl,
                    session,
                    crawlSessionId,
                    targetUrl: targetUrl || null,
                    bridgeHelpers,
                    maxWaitMs: pushed.fallback ? maxPollMs : 5000
                });
            }
            if (page?.html) {
                html = page.html;
                navHtml = page.navHtml || '';
                url = page.url || '';
                title = page.pageTitle || '';
                captureSource = `crawl-html:${page.capturePhase || 'initial'}`;
            }
        } catch { /* crawl-html capture failed — proceed without HTML */ }

        if (html && navHtml && html === navHtml) {
            try {
                const multiResult = await compileDomMultiProfile(html, ['balanced', 'navigate']);
                compiledMarkdown = String(multiResult.balanced?.markdown || '').trim();
                navCompiledMarkdown = String(multiResult.navigate?.markdown || '').trim();
            } catch { /* best-effort */ }
        } else {
            if (html) {
                try {
                    const compiled = await compileDomCached(html, { profile: 'balanced' });
                    compiledMarkdown = String(compiled?.markdown || '').trim();
                } catch { /* best-effort */ }
            }
            if (navHtml) {
                try {
                    const compiled = await compileDomCached(navHtml, { profile: 'navigate' });
                    navCompiledMarkdown = String(compiled?.markdown || '').trim();
                } catch { /* best-effort */ }
            }
        }
    };

    const doScreenshot = async () => {
        try {
            screenshot = await takeScreenshot(bridgeClient);
            while (
                screenshot &&
                refScreenshotBase64 &&
                screenshot.dataBase64 === refScreenshotBase64 &&
                screenshotRetries < Math.max(0, Number(screenshotMaxRetries) || 0)
            ) {
                screenshotRetries++;
                await sleep(Math.max(0, Number(screenshotRetryDelayMs) || 0));
                const fresh = await takeScreenshot(bridgeClient);
                if (fresh) screenshot = fresh;
            }
        } catch { /* screenshot is optional */ }
    };

    const doPageContext = async () => {
        try {
            const result = await bridgeClient.executeAction(
                { type: 'pageContext' },
                { tabUrl: targetUrl || null, timeoutMs: 15_000 }
            );
            const actionResult = result?.actionResult || {};
            const pageContext = actionResult?.pageContext && typeof actionResult.pageContext === 'object'
                ? actionResult.pageContext
                : {};
            if (!url) url = String(pageContext.url || actionResult.pageUrl || '').trim();
            if (!title) title = String(pageContext.title || actionResult.pageTitle || '').trim();
            actionCandidates = Array.isArray(pageContext.actionCandidates)
                ? pageContext.actionCandidates.slice(0, 40).map((item) => ({
                    candidateId: String(item?.candidateId || '').trim(),
                    kind: String(item?.kind || '').trim(),
                    tagName: String(item?.tagName || '').trim(),
                    role: String(item?.role || '').trim(),
                    label: String(item?.label || '').trim(),
                    labelNorm: String(item?.labelNorm || '').trim(),
                    selectorHint: String(item?.selectorHint || '').trim(),
                    name: String(item?.name || '').trim(),
                    placeholder: String(item?.placeholder || '').trim(),
                    href: String(item?.href || '').trim(),
                    centerX: Number(item?.centerX) || 0,
                    centerY: Number(item?.centerY) || 0,
                    width: Number(item?.width) || 0,
                    height: Number(item?.height) || 0,
                    confidence: Number(item?.confidence) || 0
                })).filter((item) => item.candidateId)
                : [];
        } catch {
            actionCandidates = [];
        }
    };

    if (config.navigatorParallelCaptureEnabled) {
        await Promise.all([doPollAndCompile(), doScreenshot(), doPageContext()]);
    } else {
        await doPollAndCompile();
        await doScreenshot();
        await doPageContext();
    }

    if (screenshot) {
        if (!url) url = screenshot.pageUrl || '';
        if (!title) title = screenshot.pageTitle || '';
    }

    // When crawl-html polling misses within a reduced replay window, preserve
    // archive continuity by falling back to executor-returned HTML.
    const fallbackHtmlText = String(fallbackHtml || '').trim();
    if (!html && fallbackHtmlText) {
        html = fallbackHtmlText;
        if (!captureSource || captureSource === 'none') {
            captureSource = String(fallbackCaptureSource || 'bridge-action-fallback');
        }
        if (!compiledMarkdown) {
            try {
                const compiled = await compileDomCached(html, { profile: 'balanced' });
                compiledMarkdown = String(compiled?.markdown || '').trim();
            } catch { /* best-effort */ }
        }
    }

    archiveCapturedPageArtifacts({
        taskSessionId,
        crawlSessionId,
        workspaceDir,
        url: url || targetUrl || '',
        title,
        html,
        compiledMarkdown,
        navHtml,
        navCompiledMarkdown,
        captureSource
    });

    return {
        html,
        navHtml,
        url,
        title,
        compiledMarkdown,
        navCompiledMarkdown,
        screenshot,
        captureSource,
        screenshotRetries,
        actionCandidates
    };
};

