/**
 * bridge.cli.crawlHtml — CLI-initiated crawl HTML session.
 *
 * Starts the crawl-html capture session and returns immediately so the
 * extension's bridge poller is free to claim subsequent tasks (e.g.
 * bridge.generic.web_task for navigation, click, scroll, etc.).
 *
 * The capture session itself lives independently in crawlHtmlCaptureSession.js
 * — driven by chrome.tabs.onUpdated events, not by this bridge task.
 * The CLI stops the session via the server API when done.
 */
import { getExtensionCrawlHtmlApi } from './taskRunnerExtensionState.js';

/**
 * @param {object} task
 * @param {object} context
 */
export const runBridgeCrawlHtmlSession = async (task, context) => {
    const crawlApi = getExtensionCrawlHtmlApi();
    if (!crawlApi) {
        throw new Error('Crawl HTML API not initialized in extension');
    }

    const workspaceId = String(
        task?.taskPayload?.workspaceId || ''
    ).trim() || undefined;

    await context.reportProgress?.({
        type: 'crawl_html_starting',
        message: 'Starting crawl HTML capture session from CLI bridge task.'
    });

    const started = await crawlApi.startSession({ workspaceId });

    await context.reportProgress?.({
        type: 'crawl_html_active',
        message: `Crawl HTML session active: ${started.sessionId}`,
        payload: { sessionId: started.sessionId }
    });

    return {
        output: {
            format: 'json',
            columns: [],
            rows: [],
            metadata: {
                crawlHtmlSession: true,
                sessionId: started.sessionId,
                nonBlocking: true
            },
            artifacts: []
        }
    };
};
