/**
 * `dsphere navigate` — browser-navigator agent.
 *
 * Navigates from a start URL to a target page using a Plan-Execute-Verify AI loop.
 *
 * Usage:
 *   dsphere navigate <startUrl> --target "exhibitor detail page" [--target-pattern "/exhibitors/*"]
 *   dsphere navigate <startUrl> --target "pricing page" --no-cache --max-steps 15 --json
 */
import { config } from '../../../config.js';
import { WsClient } from '../../../wsClient.js';
import { createBridgeActionClient } from '../../../automation/executor/bridgeActionClient.js';
import {
    ensureSignedInSession,
    resolveSessionUserId,
    normalizeServerUrl,
    buildBridgeUrl,
    buildAuthHeaders,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    requestJson,
    TERMINAL_BRIDGE_STATES
} from '../browser/bridgeClientHelpers.js';
import {
    printJson,
    printError,
    printSuccess,
    printInfo,
    printHint,
    printKv,
    printSection,
    c, S, BOLD, DIM, WHITE, GRAY, BR_CYAN, BR_GREEN, BR_YELLOW, BR_RED
} from '../../commandHandlers.js';
import { runNavigatorEngine } from '../../../agent/navigator/navigatorEngine.js';
import { createNavigatorLogPrinter } from '../../../agent/navigator/navigatorLogPrinter.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import { writeCachedRoute } from '../../../agent/navigator/navigationRouteCache.js';
import { printNormalizedConsoleLines } from '../../../core/cliLogger.js';
import {
    parseFilterParamOverridesFromFlags,
    parseReplayBaseUrlOverrideFromFlags,
    parseReplayAssertionsFromFlags,
    parseReplayStepOverridesFromFlags
} from './navigatorCommand.parsers.js';

const TERMINAL_STATES = new Set(['completed', 'failed', 'expired']);
const ASSERTION_MARKER = 'DSPHERE_ASSERTION_REPORT_JSON=';

const printCliLine = (line = '') => printNormalizedConsoleLines(line);

const hydrateRecordedReplayRoute = async ({
    noCache,
    noCacheWrite,
    configWorkspaceDir,
    session,
    serverUrl,
    startUrl,
    target,
    targetPattern,
    replayRecordingId,
    sourceIdentity,
    flags
}) => {
    if (noCache || !configWorkspaceDir) return null;
    if (noCacheWrite) {
        if (!flags?.json) {
            printInfo('Replay hydration skipped: cache writes are disabled by --no-cache-write.');
        }
        return null;
    }
    try {
        const replayCandidateUrl = withBridgeUserIdQuery(
            `${buildBridgeUrl(serverUrl, '/api/dspherecli/browser-recordings/replay-candidate')}`
            + `?workspaceId=${encodeURIComponent(String(config.workspaceId || 'browser-extension-default'))}`
            + `&goal=${encodeURIComponent(target)}`
            + `&startUrl=${encodeURIComponent(startUrl)}`
            + `&targetPattern=${encodeURIComponent(targetPattern || '')}`
            + `&recordingId=${encodeURIComponent(String(replayRecordingId || '').trim())}`
            + `&sourceIdentity=${encodeURIComponent(String(sourceIdentity || '').trim())}`,
            session
        );
        const candidate = await requestJson({
            url: replayCandidateUrl,
            method: 'GET',
            headers: buildAuthHeaders(session)
        });
        if (!candidate) {
            if (String(replayRecordingId || '').trim()) {
                throw new Error(`Replay recording route not found: ${String(replayRecordingId || '').trim()}`);
            }
            if (!flags?.json) {
                printInfo('Replay hydration skipped: no recorded candidate matched this goal/start URL.');
            }
            return null;
        }
        if (!Array.isArray(candidate.route) || candidate.route.length <= 0) {
            if (!flags?.json) {
                printInfo('Replay hydration skipped: candidate had no usable route steps.');
            }
            return null;
        }
        const writeResult = writeCachedRoute({
            startUrl,
            target,
            targetPattern,
            route: candidate.route,
            finalUrl: String(candidate.finalUrl || '').trim()
        }, configWorkspaceDir);
        if (!writeResult) {
            if (!flags?.json) {
                printInfo('Replay hydration skipped: failed to persist candidate route into local cache.');
            }
            return null;
        }
        if (!flags?.json) {
            printInfo(`Loaded recorded replay candidate (${candidate.route.length} steps, score=${candidate.matchScore || 0}).`);
        }
        return {
            recordingId: candidate.recordingId,
            matchScore: candidate.matchScore,
            steps: candidate.route.length
        };
    } catch (error) {
        if (!flags?.json) {
            const errMsg = String(error?.message || '').trim() || 'unknown_error';
            printInfo(`Replay hydration request failed: ${errMsg}`);
        }
        return null;
    }
};

const printNavigatorHeader = ({ startUrl, target, targetPattern, flags }) => {
    if (flags?.json) return;
    printCliLine('');
    printCliLine(`  ${c(BR_CYAN + BOLD, S.diamond)}  ${c(BOLD + WHITE, 'Browser Navigator')}`);
    printCliLine(`  ${c(GRAY, S.boxH.repeat(54))}`);
    printKv('Start URL', c(BR_CYAN, startUrl));
    printKv('Target', c(WHITE, target));
    if (targetPattern) printKv('URL Pattern', c(GRAY, targetPattern));
    printKv('Mode', c(GRAY, 'Plan → Execute → Verify loop'));
    printCliLine(`  ${c(GRAY, S.boxH.repeat(54))}`);
    printCliLine('');
};

export const cmdNavigate = async ({ positional = [], flags = {} } = {}) => {
    const startUrl = String(positional[0] || flags?.url || '').trim();
    const target = String(flags?.target || positional[1] || '').trim();
    const targetPattern = String(flags?.['target-pattern'] || '').trim();
    const replayRecordingId = String(flags?.['replay-recording-id'] || '').trim();
    const sourceIdentity = String(flags?.['source-identity'] || '').trim();

    if (!startUrl) {
        printError('Start URL is required.');
        printHint('Usage: dsphere navigate <url> --target "description of target page"');
        process.exitCode = 1;
        return;
    }
    if (!target) {
        printError('Target description is required.');
        printHint('Usage: dsphere navigate <url> --target "description of target page"');
        process.exitCode = 1;
        return;
    }

    try {
        new URL(startUrl);
    } catch {
        printError(`Invalid URL: ${startUrl}`);
        process.exitCode = 1;
        return;
    }

    const noCache = flags?.['no-cache'] === true;
    const noCacheWrite = flags?.['no-cache-write'] === true;
    const taskSessionId = String(flags?.['task-session-id'] || '').trim() || undefined;
    const strictReplay = flags?.['strict-replay'] === true;
    let filterParamOverrides = {};
    let assertionBundle;
    let replayStepOverrides = [];
    let baseUrlOverride = '';
    try {
        filterParamOverrides = parseFilterParamOverridesFromFlags(flags);
        assertionBundle = parseReplayAssertionsFromFlags(flags);
        replayStepOverrides = parseReplayStepOverridesFromFlags(flags);
        baseUrlOverride = parseReplayBaseUrlOverrideFromFlags(flags);
    } catch (error) {
        printError(String(error?.message || 'Invalid replay payload.'));
        process.exitCode = 1;
        return;
    }
    const maxSteps = (() => {
        const raw = parseInt(String(flags?.['max-steps'] || '').trim(), 10);
        return Number.isFinite(raw) && raw > 0 ? raw : undefined;
    })();

    const session = ensureSignedInSession();
    const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
    const userId = resolveSessionUserId(session);

    const ws = new WsClient({ serverUrl });

    const bridgeClient = createBridgeActionClient({
        session,
        serverUrl,
        flags,
        ws,
        requestJson,
        buildBridgeUrl,
        buildAuthHeaders,
        withBridgeUserIdQuery,
        bridgeActorBodyFields,
        TERMINAL_STATES
    });

    printNavigatorHeader({ startUrl, target, targetPattern, flags });

    const log = createNavigatorLogPrinter(flags);

    const bridgeHelpers = {
        requestJson, buildBridgeUrl, buildAuthHeaders,
        withBridgeUserIdQuery, bridgeActorBodyFields
    };

    const guard = createShutdownGuard({ label: 'Stopping navigator (cleaning up crawl-html session)', silent: flags?.json });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });

    let result;
    try {
        await hydrateRecordedReplayRoute({
            noCache,
            noCacheWrite,
            configWorkspaceDir: config.workspaceDir,
            session,
            serverUrl,
            startUrl,
            target,
            targetPattern,
            replayRecordingId,
            sourceIdentity,
            flags
        });
        result = await runNavigatorEngine({
            startUrl,
            target,
            targetPattern,
            bridgeClient,
            ws,
            serverUrl,
            session,
            bridgeHelpers,
            workspaceDir: config.workspaceDir,
            maxSteps,
            noCache,
            noCacheWrite,
            filterParamOverrides,
            assertionBundle,
            replayStepOverrides,
            baseUrlOverride,
            strictReplay,
            userId,
            log,
            onCleanupReady: (fn) => { guard.register(fn); },
            taskSessionId
        });
    } catch (err) {
        printError(`Navigator failed: ${err.message}`);
        if (flags?.json) {
            printJson({ ok: false, error: err.message });
        }
        result = { ok: false, error: err.message };
    } finally {
        guard.dispose();
        try { ws.socket?.terminate(); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }

    const verbose = !flags?.json;
    if (result.ok) {
        if (verbose) {
            console.log(`\n  ${c(GRAY, S.boxH.repeat(54))}`);
            printSuccess('Target page reached!');
            printKv('URL', c(BR_CYAN, result.url));
            printKv('Steps', c(WHITE, String(result.steps)));
            printKv('Verifications', c(WHITE, String(result.verificationCount)));
            printKv('Cache Hit', c(GRAY, result.cacheHit ? 'yes' : 'no'));
            printKv('Replay Source', c(GRAY, String(result.replaySource || 'planner')));
            if (result.route?.length) {
                printKv('Route Steps', c(GRAY, String(result.route.length)));
            }
            if (result.assertionReport) {
                const summary = result.assertionReport;
                printKv('Assertions', c(WHITE, `${summary.passed}/${summary.total} passed`));
            }
        }
    } else {
        if (verbose) {
            console.log(`\n  ${c(GRAY, S.boxH.repeat(54))}`);
            printError(`Navigation failed: ${result.error || 'unknown'}`);
            printKv('Steps', c(WHITE, String(result.steps || 0)));
            printKv('Verifications', c(WHITE, String(result.verificationCount || 0)));
            if (result.assertionReport) {
                const summary = result.assertionReport;
                printKv('Assertions', c(WHITE, `${summary.passed}/${summary.total} passed`));
            }
        }
    }

    if (result.assertionReport) {
        const encodedAssertionReport = Buffer.from(JSON.stringify(result.assertionReport), 'utf8').toString('base64');
        printCliLine(`${ASSERTION_MARKER}${encodedAssertionReport}`);
    }

    if (flags?.json) {
        printJson({
            ok: result.ok,
            url: result.url || null,
            htmlLength: result.html?.length || 0,
            compiledMarkdownLength: result.compiledMarkdown?.length || 0,
            steps: result.steps || 0,
            verificationCount: result.verificationCount || 0,
            cacheHit: result.cacheHit || false,
            replaySource: result.replaySource || 'planner',
            routeSteps: result.route?.length || 0,
            assertionStatus: result.assertionStatus || (result.assertionReport ? 'failed' : 'skipped'),
            assertionReport: result.assertionReport || null,
            error: result.error || null
        });
    }

    process.exitCode = result.ok ? 0 : 1;

    // Force-exit only in standalone CLI context to drain lingering handles.
    // In-process (relay/automation) execution must not kill the runner daemon.
    const inDaemon = process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS || process.env.DSPHERE_CLI_AUTOMATION_SESSION_ID;
    if (!inDaemon) {
        setTimeout(() => process.exit(), 3000).unref();
    }
};
