/**
 * CLI-side workflow for crawl HTML mode: attaches to (or creates) a server session,
 * polls for captured pages from the browser extension, compiles HTML to markdown,
 * and archives both raw HTML and compiled markdown in the runner workspace.
 */
import fs from 'node:fs';
import path from 'node:path';
import { compileDomCached } from '../../../agent/dom-compiler/compileCache.js';
import { createCrawlWorkspace } from '../../../automation/executor/crawlWorkspace.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

const safeSlug = (url, maxLen = 80) => {
    try {
        const u = new URL(url);
        const seg = (u.pathname + (u.search || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
        return seg.slice(0, maxLen) || 'page';
    } catch {
        return String(url || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, maxLen) || 'page';
    }
};

/**
 * Find an active crawl-html session already created by the browser extension popup.
 * Returns null when none exists.
 */
export const findActiveCrawlHtmlSession = async ({
    session,
    serverUrl,
    requestJson,
    buildBridgeUrl,
    buildAuthHeaders,
    withBridgeUserIdQuery
}) => {
    const headers = buildAuthHeaders(session);
    const res = await requestJson({
        url: withBridgeUserIdQuery(
            buildBridgeUrl(serverUrl, '/api/dspherecli/crawl-html-sessions/active'),
            session
        ),
        method: 'GET',
        headers
    });
    return res?.session || null;
};

/**
 * @param {{
 *   session: object,
 *   serverUrl: string,
 *   workspaceDir: string,
 *   taskSessionId: string,
 *   existingSessionId?: string|null,
 *   requestJson: function,
 *   buildBridgeUrl: function,
 *   buildAuthHeaders: function,
 *   withBridgeUserIdQuery: function,
 *   bridgeActorBodyFields: function,
 *   onLog?: (s: string) => void,
 *   onPageArchived?: (info: { url: string, pageId: string, index: number, capturePhase: string }) => void,
 *   shouldAbort?: () => boolean,
 *   pollMs?: number,
 *   enableArtifactArchive?: boolean
 * }} opts
 */
export const runCrawlHtmlWorkflow = async ({
    session,
    serverUrl,
    workspaceDir,
    taskSessionId,
    existingSessionId = null,
    requestJson,
    buildBridgeUrl,
    buildAuthHeaders,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    onLog = () => {},
    onPageArchived = () => {},
    shouldAbort = () => false,
    pollMs = 2000,
    enableArtifactArchive = true
}) => {
    const startedAtIso = new Date().toISOString();
    const headers = buildAuthHeaders(session);
    let sessionId = String(existingSessionId || '').trim();

    if (sessionId) {
        onLog(`[crawl-html] attaching to existing session: ${sessionId}`);
    } else {
        onLog('[crawl-html] creating server session…');
        const created = await requestJson({
            url: withBridgeUserIdQuery(
                buildBridgeUrl(serverUrl, '/api/dspherecli/crawl-html-sessions'),
                session
            ),
            method: 'POST',
            headers,
            body: {
                ...bridgeActorBodyFields(session),
                workspaceId: taskSessionId
            }
        });
        sessionId = created.sessionId;
        onLog(`[crawl-html] session created: ${sessionId}`);
    }

    const ws = createCrawlWorkspace({
        workspaceDir,
        taskSessionId,
        enableArtifactArchive
    });

    let archivedCount = 0;
    let incrementalUpdateCount = 0;
    let endedBy = 'unknown';
    let logSeqCursor = 0;

    const compileAndArchivePage = async (page) => {
        const html = String(page.html || '');
        const pageNavHtml = String(page.navHtml || '');
        const url = String(page.url || '').trim();
        const pageTitle = String(page.pageTitle || '').trim();
        const capturePhase = String(page.capturePhase || 'initial');
        const isIncremental = capturePhase === 'incremental';

        if (isIncremental) {
            onLog(`[crawl-html:incremental] content change detected → re-archiving: ${url}`);
        }

        ws.writeUrlArtifact(url, 'raw.html', html);
        if (pageNavHtml) {
            ws.writeUrlArtifact(url, 'raw-nav.html', pageNavHtml);
        }

        let markdown = '';
        let compiledJson = null;
        try {
            const compiled = await compileDomCached(html, { profile: 'balanced' });
            markdown = String(compiled?.markdown || '');
            compiledJson = compiled?.json ?? null;
        } catch (err) {
            onLog(`[crawl-html] compile error for ${url}: ${err?.message || err}`);
        }

        if (markdown) {
            ws.writeUrlArtifact(url, 'compiled.md', markdown);
        }

        if (pageNavHtml) {
            try {
                const navCompiled = await compileDomCached(pageNavHtml, { profile: 'navigate' });
                const navMd = String(navCompiled?.markdown || '');
                if (navMd) ws.writeUrlArtifact(url, 'compiled-nav.md', navMd);
            } catch { /* best-effort */ }
        }
        if (compiledJson) {
            ws.writeUrlArtifact(url, 'compiled.json', JSON.stringify(compiledJson, null, 2));
        }

        ws.writeUrlArtifact(url, 'page-meta.json', JSON.stringify({
            url,
            pageTitle,
            pageId: page.pageId,
            capturedAt: page.capturedAt,
            archivedAt: new Date().toISOString(),
            capturePhase,
            rawHtmlBytes: html.length,
            compiledMarkdownBytes: markdown.length
        }, null, 2));

        await requestJson({
            url: withBridgeUserIdQuery(
                buildBridgeUrl(
                    serverUrl,
                    `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(sessionId)}/pages/${encodeURIComponent(page.pageId)}/archived`
                ),
                session
            ),
            method: 'POST',
            headers,
            body: {
                ...bridgeActorBodyFields(session),
                compiledMarkdown: markdown
            }
        });

        if (isIncremental) {
            incrementalUpdateCount += 1;
            onLog(`[crawl-html:incremental] re-archived (update #${incrementalUpdateCount}): ${url} (${(html.length / 1024).toFixed(0)}KB html, ${(markdown.length / 1024).toFixed(0)}KB md)`);
        } else {
            archivedCount += 1;
            onLog(`[crawl-html] archived page ${archivedCount}: ${url} (${(html.length / 1024).toFixed(0)}KB html, ${(markdown.length / 1024).toFixed(0)}KB md)`);
            onPageArchived({ url, pageId: page.pageId, index: archivedCount, capturePhase });
        }
    };

    onLog('[crawl-html] polling for captured pages… (open new tabs in the browser)');

    while (true) {
        if (shouldAbort()) {
            endedBy = 'abort_requested';
            break;
        }
        let data;
        try {
            data = await requestJson({
                url: withBridgeUserIdQuery(
                    buildBridgeUrl(
                        serverUrl,
                        `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(sessionId)}/pages/pending?sinceLogSeq=${encodeURIComponent(String(logSeqCursor))}`
                    ),
                    session
                ),
                method: 'GET',
                headers
            });
        } catch (err) {
            onLog(`[crawl-html] poll error: ${err?.message || err}`);
            await sleep(pollMs);
            continue;
        }

        const extensionLogs = Array.isArray(data?.logs) ? data.logs : [];
        for (const evt of extensionLogs) {
            const msg = String(evt?.message || '').trim();
            if (!msg) continue;
            onLog(`[extension/${String(evt?.level || 'info').trim() || 'info'}] ${msg}`);
        }
        logSeqCursor = Number.isFinite(Number(data?.logSeq))
            ? Math.max(logSeqCursor, Math.floor(Number(data.logSeq)))
            : logSeqCursor;

        const sessionStopped = data?.sessionStatus === 'stopped';
        const pending = Array.isArray(data?.pending) ? data.pending : [];

        if (pending.length > 0) {
            const initial = pending.filter(p => (p.capturePhase || 'initial') !== 'incremental');
            const incremental = pending.filter(p => p.capturePhase === 'incremental');
            const parts = [];
            if (initial.length) parts.push(`${initial.length} new page(s)`);
            if (incremental.length) parts.push(`${incremental.length} incremental update(s)`);
            onLog(`[crawl-html] fetched ${pending.length} pending: ${parts.join(', ')}`);
        }

        for (const page of pending) {
            if (shouldAbort()) break;
            try {
                await compileAndArchivePage(page);
            } catch (err) {
                const phase = page.capturePhase === 'incremental' ? 'crawl-html:incremental' : 'crawl-html';
                onLog(`[${phase}] archive error for ${page.url}: ${err?.message || err}`);
            }
        }

        if (sessionStopped) {
            endedBy = 'session_stopped';
            onLog('[crawl-html] session stopped — all pending pages drained.');
            break;
        }

        await sleep(pollMs);
    }

    const summary = incrementalUpdateCount > 0
        ? `Total archived: ${archivedCount}, incremental updates: ${incrementalUpdateCount}`
        : `Total archived: ${archivedCount}`;
    if (endedBy === 'unknown') endedBy = 'completed';
    onLog(`[crawl-html] workflow finished. ${summary}`);
    try {
        const workflowSummaryPath = path.join(ws.paths.root, 'workflow-summary.json');
        fs.writeFileSync(
            workflowSummaryPath,
            `${JSON.stringify({
                sessionId,
                taskSessionId,
                existingSessionId: String(existingSessionId || '').trim() || null,
                archivedCount,
                incrementalUpdateCount,
                endedBy,
                startedAt: startedAtIso,
                finishedAt: new Date().toISOString(),
                workspacePath: ws.paths.root
            }, null, 2)}\n`,
            'utf8'
        );
    } catch (err) {
        onLog(`[crawl-html] workflow summary write failed: ${err?.message || err}`);
    }
    return {
        sessionId,
        archivedCount,
        incrementalUpdateCount,
        workspacePath: ws.paths.root
    };
};

/**
 * Stop an active crawl HTML session on the server.
 */
export const stopCrawlHtmlSession = async ({
    sessionId,
    session,
    serverUrl,
    requestJson,
    buildBridgeUrl,
    buildAuthHeaders,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    reason = 'CLI stop'
}) => {
    const headers = buildAuthHeaders(session);
    return requestJson({
        url: withBridgeUserIdQuery(
            buildBridgeUrl(serverUrl, `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(sessionId)}/stop`),
            session
        ),
        method: 'POST',
        headers,
        body: {
            ...bridgeActorBodyFields(session),
            reason
        }
    });
};
