/**
 * `dsphere crawl-html` — follows the same bridge task pattern as `dsphere browse`:
 *
 *   1. CLI creates a bridge task (bridge.cli.crawlHtml) via the shared bridge endpoint.
 *   2. Extension claims the task (same alarm-based polling as web extraction).
 *   3. Extension handler creates a server-side crawl session, reports sessionId via progressEvents.
 *   4. CLI polls the bridge task until it sees the sessionId, then starts the page-archiving workflow.
 *   5. Ctrl+C → cancels the bridge task (same cancelation pattern as web extraction).
 */
import crypto from 'node:crypto';
import { config } from '../../../config.js';
import {
    ensureSignedInSession,
    resolveSessionUserId,
    normalizeServerUrl,
    buildBridgeUrl,
    buildAuthHeaders,
    bridgeActorBodyFields,
    withBridgeUserIdQuery,
    requestJson,
    sleep,
    TERMINAL_BRIDGE_STATES
} from '../browser/bridgeClientHelpers.js';
import {
    runCrawlHtmlWorkflow,
    findActiveCrawlHtmlSession,
    stopCrawlHtmlSession
} from '../browser/crawlHtmlBridgeWorkflow.js';
import {
    printError,
    printInfo,
    printSuccess,
    printWarn,
    printKv,
    c,
    GRAY
} from '../../commandHandlers.js';

const BRIDGE_TASK_TYPE = 'bridge.cli.crawlHtml';
const MAX_WAIT_FOR_CLAIM_MS = 120_000;
const INIT_WAIT_FOR_CLAIM_MS = 60_000;
const POLL_INTERVAL_MS = 2_000;

const extractSessionIdFromProgressEvents = (task) => {
    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    for (const evt of events) {
        const sid = evt?.payload?.sessionId;
        if (sid && (evt.type === 'crawl_html_active' || evt.type === 'crawl_html_progress')) {
            return String(sid);
        }
    }
    return null;
};

const cancelBridgeTask = async ({ taskSessionId, session, serverUrl }) => {
    const headers = buildAuthHeaders(session);
    try {
        await requestJson({
            url: withBridgeUserIdQuery(
                buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}/cancel`),
                session
            ),
            method: 'POST',
            headers,
            body: {
                ...bridgeActorBodyFields(session),
                reason: 'CLI user cancelled (SIGINT)',
                source: 'cli'
            }
        });
    } catch {
        /* best-effort */
    }
};

/**
 * `--init` mode: start crawl session + extension monitor, return immediately.
 * Used as the first step in automated browser+crawl command chains.
 */
const cmdCrawlHtmlInit = async ({ flags = {} } = {}) => {
    try {
        const session = ensureSignedInSession();
        const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
        const helpers = {
            session, serverUrl, requestJson, buildBridgeUrl,
            buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields
        };
        const headers = buildAuthHeaders(session);

        const existingSession = await findActiveCrawlHtmlSession(helpers).catch(() => null);
        if (existingSession?.sessionId) {
            printSuccess(`[crawl-html --init] Session already active: ${existingSession.sessionId}`);
            return;
        }

        printInfo('[crawl-html --init] Creating bridge task for extension…');
        const correlationId = `cli-crawl-html-${Date.now()}`;
        const created = await requestJson({
            url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
            method: 'POST',
            headers,
            body: {
                ...bridgeActorBodyFields(session),
                taskType: BRIDGE_TASK_TYPE,
                taskPayload: { workspaceId: `crawl-html-${crypto.randomUUID().slice(0, 8)}` },
                correlationId,
                traceId: correlationId
            }
        });
        const bridgeTaskId = created.taskSessionId;
        printInfo(`[crawl-html --init] Waiting for extension to claim… (up to ${INIT_WAIT_FOR_CLAIM_MS / 1000}s)`);

        const started = Date.now();
        let crawlSessionId = null;
        while (!crawlSessionId && (Date.now() - started) < INIT_WAIT_FOR_CLAIM_MS) {
            await sleep(POLL_INTERVAL_MS);

            const popupSession = await findActiveCrawlHtmlSession(helpers).catch(() => null);
            if (popupSession?.sessionId) {
                crawlSessionId = popupSession.sessionId;
                break;
            }

            try {
                const task = await requestJson({
                    url: withBridgeUserIdQuery(
                        buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(bridgeTaskId)}`),
                        session
                    ),
                    method: 'GET',
                    headers
                });
                if (TERMINAL_BRIDGE_STATES.has(String(task?.status || '').toLowerCase())) {
                    printWarn(`[crawl-html --init] Bridge task ended: ${task.status}`);
                    break;
                }
                crawlSessionId = extractSessionIdFromProgressEvents(task);
            } catch { /* poll error, retry */ }
        }

        if (!crawlSessionId) {
            printError('[crawl-html --init] Extension did not start a crawl session in time.');
            process.exitCode = 1;
            return;
        }
        printSuccess(`[crawl-html --init] Session active: ${crawlSessionId}`);
    } catch (err) {
        printError(String(err?.message || err));
        process.exitCode = 1;
    }
};

/**
 * `--finalize` mode: drain remaining pending pages, stop session, return results.
 * Used as the last step in automated browser+crawl command chains.
 */
const cmdCrawlHtmlFinalize = async ({ flags = {} } = {}) => {
    try {
        const session = ensureSignedInSession();
        const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
        const enableArtifactArchive = flags?.['no-crawl-artifact-archive'] !== true;
        const helpers = {
            session, serverUrl, requestJson, buildBridgeUrl,
            buildAuthHeaders, withBridgeUserIdQuery, bridgeActorBodyFields
        };

        const activeSession = await findActiveCrawlHtmlSession(helpers).catch(() => null);
        if (!activeSession?.sessionId) {
            printWarn('[crawl-html --finalize] No active crawl session found — nothing to finalize.');
            return;
        }
        const sessionId = activeSession.sessionId;
        printKv('[crawl-html --finalize] Session', c(GRAY, sessionId));

        await stopCrawlHtmlSession({
            sessionId, ...helpers, reason: 'CLI finalize'
        }).catch((err) => {
            printWarn(`[crawl-html --finalize] Stop request error (continuing drain): ${err?.message || err}`);
        });

        const result = await runCrawlHtmlWorkflow({
            ...helpers,
            workspaceDir: config.workspaceDir,
            taskSessionId: sessionId,
            existingSessionId: sessionId,
            onLog: (line) => printInfo(line),
            onPageArchived: ({ url, index, capturePhase }) => {
                if (capturePhase === 'incremental') {
                    printSuccess(`Page updated (incremental): ${url}`);
                } else {
                    printSuccess(`Page ${index} archived: ${url}`);
                }
            },
            shouldAbort: () => false,
            enableArtifactArchive
        });

        const incrementalNote = result.incrementalUpdateCount > 0
            ? `, ${result.incrementalUpdateCount} incremental update(s)`
            : '';
        printSuccess(`[crawl-html --finalize] Done. ${result.archivedCount} page(s) archived${incrementalNote}.`);
        printKv('Session', c(GRAY, result.sessionId));
        printKv('Workspace', c(GRAY, result.workspacePath));
    } catch (err) {
        printError(String(err?.message || err));
        process.exitCode = 1;
    }
};

export const cmdCrawlHtml = async ({ positional = [], flags = {} } = {}) => {
    if (flags?.init) return cmdCrawlHtmlInit({ flags });
    if (flags?.finalize) return cmdCrawlHtmlFinalize({ flags });

    try {
        const session = ensureSignedInSession();
        const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
        const enableArtifactArchive = flags?.['no-crawl-artifact-archive'] !== true;

        const userId = resolveSessionUserId(session);
        printKv('Server URL', c(GRAY, serverUrl));
        printKv('User ID', c(GRAY, userId));
        printKv('Workspace', c(GRAY, config.workspaceDir));

        const helpers = {
            session,
            serverUrl,
            requestJson,
            buildBridgeUrl,
            buildAuthHeaders,
            withBridgeUserIdQuery,
            bridgeActorBodyFields
        };
        const headers = buildAuthHeaders(session);

        let crawlSessionId = null;
        let bridgeTaskId = null;

        // Step 1: Check for an existing active crawl session (popup-started or previous run).
        const existingSession = await findActiveCrawlHtmlSession(helpers).catch(() => null);
        if (existingSession?.sessionId) {
            crawlSessionId = existingSession.sessionId;
            printKv('Found existing crawl session', c(GRAY, crawlSessionId));
            printKv('Session status', c(GRAY, existingSession.status || 'unknown'));
            printKv('Pages in session', c(GRAY, String(existingSession.pageCount ?? 0)));
        }

        // Step 2: No existing session → create a bridge task (same pattern as `dsphere browse`).
        if (!crawlSessionId) {
            printInfo('Creating bridge task for extension to start crawling…');
            printInfo('(You can also click "Start Crawl HTML" in the extension popup — the CLI will detect it.)');
            const correlationId = `cli-crawl-html-${Date.now()}`;
            const createBody = {
                ...bridgeActorBodyFields(session),
                taskType: BRIDGE_TASK_TYPE,
                taskPayload: { workspaceId: `crawl-html-${crypto.randomUUID().slice(0, 8)}` },
                correlationId,
                traceId: correlationId
            };
            const created = await requestJson({
                url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
                method: 'POST',
                headers,
                body: createBody
            });
            bridgeTaskId = created.taskSessionId;
            printKv('Bridge task created', c(GRAY, bridgeTaskId));
            printInfo('Waiting for extension to claim task and start crawl session…');
            printInfo('(Extension polls every ~30s for unpacked dev builds. This is normal.)');

            // Step 3: Poll bridge task AND also check for popup-created sessions.
            const started = Date.now();
            while (!crawlSessionId && (Date.now() - started) < MAX_WAIT_FOR_CLAIM_MS) {
                await sleep(POLL_INTERVAL_MS);

                // Check for popup-created session (user may have clicked popup instead of waiting for bridge)
                const popupSession = await findActiveCrawlHtmlSession(helpers).catch(() => null);
                if (popupSession?.sessionId) {
                    crawlSessionId = popupSession.sessionId;
                    printKv('Found popup-started crawl session', c(GRAY, crawlSessionId));
                    break;
                }

                try {
                    const task = await requestJson({
                        url: withBridgeUserIdQuery(
                            buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(bridgeTaskId)}`),
                            session
                        ),
                        method: 'GET',
                        headers
                    });

                    if (TERMINAL_BRIDGE_STATES.has(String(task?.status || '').toLowerCase())) {
                        printWarn(`Bridge task ended with status: ${task.status}`);
                        if (task.error) printError(String(task.error?.message || task.error));
                        break;
                    }

                    crawlSessionId = extractSessionIdFromProgressEvents(task);
                    if (crawlSessionId) {
                        printKv('Extension started crawl session', c(GRAY, crawlSessionId));
                    } else {
                        const elapsed = ((Date.now() - started) / 1000).toFixed(0);
                        printInfo(`Still waiting for extension… (${elapsed}s)`);
                    }
                } catch (err) {
                    printInfo(`Poll error: ${err?.message || err}`);
                }
            }

            if (!crawlSessionId) {
                printError('Extension did not start a crawl session in time.');
                printInfo('Troubleshooting:');
                printInfo('  1. Is the browser extension installed and signed in?');
                printInfo('  2. Rebuild: cd dsphere-cli/src/agent/browser-extension && npm run build');
                printInfo('  3. Reload the extension on chrome://extensions');
                printInfo('  4. Open the service worker console and look for [DSphere bridge] logs.');
                printInfo(`  5. Verify the extension is signed in as userId=${userId} on server ${serverUrl}`);
                printInfo('  6. Or click "Start Crawl HTML" in the extension popup, then re-run this command.');
                process.exitCode = 1;
                return;
            }
        }

        // Step 4: Run the page-archiving workflow (poll crawl session for captured pages).
        let aborted = false;
        const onSigInt = () => {
            aborted = true;
            if (bridgeTaskId) {
                void cancelBridgeTask({ taskSessionId: bridgeTaskId, session, serverUrl });
            }
        };
        process.on('SIGINT', onSigInt);

        try {
            const result = await runCrawlHtmlWorkflow({
                ...helpers,
                workspaceDir: config.workspaceDir,
                taskSessionId: crawlSessionId,
                existingSessionId: crawlSessionId,
                onLog: (line) => printInfo(line),
                onPageArchived: ({ url, index, capturePhase }) => {
                    if (capturePhase === 'incremental') {
                        printSuccess(`Page updated (incremental): ${url}`);
                    } else {
                        printSuccess(`Page ${index} archived: ${url}`);
                    }
                },
                shouldAbort: () => aborted,
                enableArtifactArchive
            });

            const incrementalNote = result.incrementalUpdateCount > 0
                ? `, ${result.incrementalUpdateCount} incremental update(s)`
                : '';
            printSuccess(`Crawl HTML finished. ${result.archivedCount} page(s) archived${incrementalNote}.`);
            printKv('Session', c(GRAY, result.sessionId));
            printKv('Workspace', c(GRAY, result.workspacePath));
        } finally {
            process.removeListener('SIGINT', onSigInt);
        }
    } catch (err) {
        printError(String(err?.message || err));
        process.exitCode = 1;
    }
};
