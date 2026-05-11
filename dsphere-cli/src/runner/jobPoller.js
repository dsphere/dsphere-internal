import { config } from '../config.js';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { writeSchedulerSnapshot } from '../commands/modules/ops/schedulerCommand.js';
import { cmdMessage } from '../commands/modules/nlp/naturalLanguageCommand.js';
import { resolveCommandHandler } from '../commands/commandRegistry.js';
import { parseFlags } from '../commands/shared/flags.js';
import { RdtaskQueue } from '../queues/rdtask.js';
import { SkillInstallQueue } from '../queues/skillInstallQueue.js';
import { buildProductManualPrompt, resolveManualLocalProject } from '../queues/manualTask.js';
import { scanLocalProjectRules } from '../integration/ruleScanner.js';
import { scanInstalledVibeCodeAgents } from '../integration/vibeCodeAgentScanner.js';
import { JobExecutor, buildWebCliRelayTaskSpec, splitShellLikeArgs } from '../automation/executor/index.js';
import { createBridgeActionClient } from '../automation/executor/bridgeActionClient.js';
import { readSession, getSessionUserId } from '../sessionStore.js';
import { shouldRunPrefetch, prefetchAndValidateRoutes } from '../agent/navigator/routePrefetcher.js';
import {
    normalizeServerUrl,
    buildBridgeUrl,
    buildAuthHeaders as buildBridgeAuthHeaders,
    withBridgeUserIdQuery,
    bridgeActorBodyFields,
    requestJson as bridgeRequestJson,
    TERMINAL_BRIDGE_STATES
} from '../commands/modules/browser/bridgeClientHelpers.js';
import {
    runCrawlHtmlWorkflow,
    findActiveCrawlHtmlSession,
    stopCrawlHtmlSession
} from '../commands/modules/browser/crawlHtmlBridgeWorkflow.js';
import { pullRemoteCacheEntries } from '../memory/memoryCacheSync.js';
import {
    formatRelayLogChunk,
    stripLeadingClockTimestamp,
    printNormalizedConsoleLines
} from '../core/cliLogger.js';
import { applyRelayTaskContextToDirectCommand, setActiveRelayContext } from './relayDirectCommandContext.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ANSI_GREEN = '\x1b[32m';
const ANSI_RED = '\x1b[31m';
const ANSI_RESET = '\x1b[0m';
const green = (text) => `${ANSI_GREEN}${String(text || '')}${ANSI_RESET}`;
const red = (text) => `${ANSI_RED}${String(text || '')}${ANSI_RESET}`;
const SCHEDULER_CHANNELS = ['webCliRelay', 'manual', 'ruleScan', 'rdtask', 'skillInstall', 'qaRun', 'dsphereOrchestrator'];
const PRIORITY_TIERS = {
    HIGH: ['webCliRelay'],
    MEDIUM: ['manual', 'ruleScan', 'rdtask', 'skillInstall', 'dsphereOrchestrator'],
    LOW: ['qaRun']
};
const CREDIT_WEIGHT = {
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1
};

const RELAY_LOG_FLUSH_MS = 220;
const relayWorkerModuleUrl = new URL('./relayWorker.js', import.meta.url);
const CRAWL_HTML_AUTH_RETRY_COOLDOWN_MS = 5 * 60 * 1000;
const CODE_AGENT_ARTIFACT_MARKER_RE = /\[CodeAgentArtifact\]\s+markdown_saved\s+path=([^\r\n]+)/g;
const WORKING_DIR_RE = /Working Directory:\s*([^\r\n]+)/i;

const isLikelyAuthFailure = (error) => {
    const message = String(error?.message || '').toLowerCase();
    const code = String(error?.code || error?.cause?.code || '').toLowerCase();
    return (
        code.includes('http_401')
        || code.includes('http_403')
        || message.includes('authentication required')
        || message.includes('missing_page_access')
        || message.includes('not signed in')
        || message.includes('request failed (401)')
        || message.includes('request failed (403)')
    );
};

const toLogChunk = (...args) => args
    .map((arg) => {
        if (typeof arg === 'string') return arg;
        if (arg instanceof Error) return String(arg.stack || arg.message || arg);
        try {
            return typeof arg === 'object' ? JSON.stringify(arg) : String(arg);
        } catch {
            return String(arg);
        }
    })
    .join(' ');

const runnerLog = (...args) => {
    if (args.length <= 0) {
        printNormalizedConsoleLines('');
        return;
    }
    printNormalizedConsoleLines(toLogChunk(...args), { stripClockTimestamp: false });
};

const runnerError = (...args) => {
    if (args.length <= 0) {
        printNormalizedConsoleLines('');
        return;
    }
    printNormalizedConsoleLines(toLogChunk(...args), { stripClockTimestamp: false });
};

const runnerWarn = (...args) => {
    if (args.length <= 0) {
        printNormalizedConsoleLines('');
        return;
    }
    printNormalizedConsoleLines(toLogChunk(...args), { stripClockTimestamp: false });
};

const normalizeCurlyQuotes = (s) => s
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'");

const summarizeRelayMessageForLog = (messageText = '') => {
    const text = String(messageText || '').replace(/\r/g, '').trim();
    if (!text) return '';
    if (/^\s*\[AGENTIC WORKSPACE TASK\]/i.test(text)) {
        return '[AGENTIC WORKSPACE TASK] <content redacted>';
    }
    const firstLine = String(text.split('\n')[0] || '').trim();
    return firstLine.length > 220 ? `${firstLine.slice(0, 220)}...` : firstLine;
};

const buildPrivateOssProxyUrl = ({ filePath, rawUrl }) => {
    const keyFromPath = String(filePath || '').trim();
    if (keyFromPath) {
        return `/api/oss/proxy?key=${encodeURIComponent(keyFromPath)}&stream=1`;
    }
    const url = String(rawUrl || '').trim();
    if (!url) return '';
    if (url.startsWith('/api/oss/proxy')) {
        const join = url.includes('?') ? '&' : '?';
        return url.includes('stream=') ? url : `${url}${join}stream=1`;
    }
    try {
        const parsed = new URL(url);
        if (parsed.hostname.includes('aliyuncs.com')) {
            const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
            if (key) return `/api/oss/proxy?key=${encodeURIComponent(key)}&stream=1`;
        }
    } catch {
        // ignore parse error and fallback below
    }
    return url;
};

const extractCodeAgentMarkdownPaths = (...chunks) => {
    const combined = chunks.map((item) => String(item || '')).join('\n');
    if (!combined) return [];
    const out = [];
    let match;
    while ((match = CODE_AGENT_ARTIFACT_MARKER_RE.exec(combined)) !== null) {
        const raw = String(match?.[1] || '').trim();
        if (!raw) continue;
        out.push(raw);
    }
    return Array.from(new Set(out));
};

const extractWorkingDirectory = (...chunks) => {
    const combined = chunks.map((item) => String(item || '')).join('\n');
    const match = combined.match(WORKING_DIR_RE);
    return match ? String(match[1] || '').trim() : '';
};

const scanArtifactsFolder = async (artifactsDir, maxFiles = 100) => {
    if (!artifactsDir) return [];
    const results = [];
    const scanDir = async (dir, depth = 0) => {
        if (depth > 5 || results.length >= maxFiles) return;
        try {
            const entries = await fs.readdir(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (results.length >= maxFiles) break;
                const fullPath = path.join(dir, entry.name);
                if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
                if (entry.isDirectory()) {
                    await scanDir(fullPath, depth + 1);
                } else if (entry.isFile()) {
                    try {
                        const stat = await fs.stat(fullPath);
                        if (stat.size > 0 && stat.size < 10 * 1024 * 1024) {
                            results.push(fullPath);
                        }
                    } catch {
                        // skip inaccessible files
                    }
                }
            }
        } catch {
            // skip inaccessible directories
        }
    };
    await scanDir(artifactsDir);
    return results;
};

/**
 * Try to parse a "dsphere <command> ..." prefix from message text.
 * Uses shell-like tokenization to respect quoted arguments.
 * Returns { handler, flags, positional } if a known command is found, null otherwise.
 */
const tryResolveDirectCommand = (messageText) => {
    const trimmed = normalizeCurlyQuotes(String(messageText || '').trim());
    const noDsphere = trimmed.replace(/^dsphere\s+/i, '');
    const tokens = splitShellLikeArgs(noDsphere);
    const commandName = String(tokens[0] || '').toLowerCase();
    if (!commandName) return null;
    const handler = resolveCommandHandler(commandName);
    if (!handler) return null;
    const rest = tokens.slice(1);
    const { flags, positional } = parseFlags(rest);
    return { handler, commandName, flags, positional, argv: rest };
};

/**
 * Run a CLI command in-process (same Node as `dsphere start`).
 * Dispatches as direct command if possible, falls back to `dsphere message` planner.
 * Optional `flushLog` streams captured stdout/stderr to the server for the web CLI live log.
 */
const runDsphereMessageRelayInProcess = async (messageText, { flushLog, relayJobId, shouldAbort, api, userId } = {}) => {
    const prevEnv = process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS;
    process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS = '1';

    if (api && relayJobId) {
        setActiveRelayContext({ api, relayJobId, userId });
    }

    let pendingRelay = '';
    let relayTimer = null;
    const flushPendingRelay = async () => {
        if (!flushLog || !pendingRelay) return;
        const chunk = pendingRelay;
        pendingRelay = '';
        const formatted = formatRelayLogChunk(chunk);
        if (!formatted) return;
        await flushLog(formatted).catch(() => {});
    };
    const scheduleRelayFlush = () => {
        if (!flushLog) return;
        if (relayTimer) return;
        relayTimer = setTimeout(() => {
            relayTimer = null;
            void flushPendingRelay();
        }, RELAY_LOG_FLUSH_MS);
    };
    const appendRelayCapture = (raw) => {
        if (!flushLog || raw === undefined || raw === null || raw === '') return;
        const s = typeof raw === 'string' ? raw : String(raw);
        pendingRelay += s;
        scheduleRelayFlush();
    };

    const out = { text: '' };
    const err = { text: '' };
    const patchWrite = (stream, bucket, originalWrite) => {
        return (chunk, encoding, callback) => {
            let enc = encoding;
            let cb = callback;
            if (typeof encoding === 'function') {
                cb = encoding;
                enc = undefined;
            }
            let asText;
            try {
                if (Buffer.isBuffer(chunk)) asText = chunk.toString(enc || 'utf8');
                else asText = String(chunk);
                bucket.text += asText;
                appendRelayCapture(asText);
            } catch {
                asText = String(chunk);
                bucket.text += asText;
                appendRelayCapture(asText);
            }
            // Do not passthrough intercepted relay stdout/stderr directly to terminal.
            // We emit one canonical stream via JobExecutor `relay_stdout`/`relay_stderr`
            // (timestamped by runner log pipeline), which avoids duplicate blocks.
            if (cb) queueMicrotask(cb);
            return true;
        };
    };
    const prevOutWrite = process.stdout.write;
    const prevErrWrite = process.stderr.write;
    const prevExitCode = process.exitCode;
    process.stdout.write = patchWrite(process.stdout, out, prevOutWrite);
    process.stderr.write = patchWrite(process.stderr, err, prevErrWrite);
    process.exitCode = undefined;
    let code = 0;
    try {
        if (typeof shouldAbort === 'function' && await shouldAbort()) {
            const cancelErr = new Error('relay_job_cancelled');
            cancelErr.code = 'relay_job_cancelled';
            throw cancelErr;
        }
        runnerLog(green('[Relay] Received message: ') + summarizeRelayMessageForLog(messageText));
        const direct = tryResolveDirectCommand(messageText);
        if (direct) {
            const contextualDirect = applyRelayTaskContextToDirectCommand({ direct, relayJobId });
            runnerLog(`[Relay] Direct command dispatch: dsphere ${direct.commandName}`);
            await contextualDirect.handler({
                flags: contextualDirect.flags,
                positional: contextualDirect.positional,
                argv: contextualDirect.argv
            });
        } else {
            const messageHandler = resolveCommandHandler('message') || cmdMessage;
            await messageHandler({
                flags: {
                    message: messageText,
                    ...(relayJobId ? { 'relay-job-id': String(relayJobId) } : {})
                },
                positional: []
            });
        }
        code = process.exitCode !== undefined && process.exitCode !== 0 ? Number(process.exitCode) : 0;
    } catch (e) {
        err.text += (err.text ? '\n' : '') + String(e?.message || e);
        code = 1;
    } finally {
        setActiveRelayContext(null);
        if (relayTimer) {
            clearTimeout(relayTimer);
            relayTimer = null;
        }
        await flushPendingRelay();
        if (prevEnv === undefined) {
            delete process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS;
        } else {
            process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS = prevEnv;
        }
        process.stdout.write = prevOutWrite;
        process.stderr.write = prevErrWrite;
        process.exitCode = prevExitCode;
    }
    return { code, stdout: out.text, stderr: err.text };
};

const runDsphereMessageRelayInWorker = async (messageText, { flushLog, relayJobId, shouldAbort } = {}) => {
    const timeoutMs = Math.max(30_000, Math.min(15 * 60 * 1000, Number(config.relayWorkerTimeoutMs || 300_000)));
    return await new Promise((resolve, reject) => {
        let settled = false;
        const worker = new Worker(relayWorkerModuleUrl, {
            workerData: {
                messageText: String(messageText || ''),
                relayJobId: relayJobId ? String(relayJobId) : ''
            }
        });
        let abortWatcher = null;
        let abortCheckInFlight = false;
        const finish = (result, error = null) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (abortWatcher) {
                clearInterval(abortWatcher);
                abortWatcher = null;
            }
            worker.removeAllListeners();
            if (error) {
                reject(error);
                return;
            }
            resolve(result);
        };
        const timer = setTimeout(() => {
            void worker.terminate().catch(() => {});
            finish(null, new Error('relay_worker_timeout'));
        }, timeoutMs);
        if (typeof shouldAbort === 'function') {
            abortWatcher = setInterval(async () => {
                if (settled || abortCheckInFlight) return;
                abortCheckInFlight = true;
                try {
                    const cancelled = await shouldAbort();
                    if (!cancelled || settled) return;
                    void worker.terminate().catch(() => {});
                    const err = new Error('relay_job_cancelled');
                    err.code = 'relay_job_cancelled';
                    finish(null, err);
                } catch {
                    // Keep execution resilient on cancel polling errors.
                } finally {
                    abortCheckInFlight = false;
                }
            }, 700);
        }
        worker.on('message', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'log' && flushLog && msg.chunk) {
                const formatted = formatRelayLogChunk(String(msg.chunk));
                if (formatted) {
                    void flushLog(formatted).catch(() => {});
                }
                return;
            }
            if (msg.type === 'done') {
                finish({
                    code: Number.isFinite(Number(msg.code)) ? Number(msg.code) : 1,
                    stdout: String(msg.stdout || ''),
                    stderr: String(msg.stderr || '')
                });
            }
        });
        worker.on('error', (error) => {
            finish(null, error);
        });
        worker.on('exit', (code) => {
            if (!settled && code !== 0) {
                finish(null, new Error(`relay_worker_exit_${code}`));
            }
        });
    });
};
const toJson = (value) => {
    try {
        return JSON.stringify(value);
    } catch {
        return '[unserializable]';
    }
};

export class JobPoller {
    constructor({ apiClient, heartbeatService, executionService, artifactUploader, statusExtrasProvider = null }) {
        this.api = apiClient;
        this.heartbeat = heartbeatService;
        this.execution = executionService;
        this.artifactUploader = artifactUploader;
        this.running = false;
        this.lastRunnerRegistrationAttemptAt = 0;
        this.lastIdleLogAt = 0;
        this.lastWaitingRunnerLogAt = 0;
        this.lastActivityAt = null;
        this.currentJob = null;
        this.lastClaimedRdtask = null;
        this.lastInstalledSkill = null;
        this.rdtaskQueue = new RdtaskQueue({
            jobFolderPath: config.jobFolderPath,
            machineName: config.machineName,
            userRole: config.userRole
        });
        this.skillInstallQueue = new SkillInstallQueue({
            jobFolderPath: config.jobFolderPath,
            workspaceDir: config.workspaceDir,
            machineName: config.machineName
        });
        this.inFlightByChannel = {
            webCliRelay: 0,
            manual: 0,
            ruleScan: 0,
            rdtask: 0,
            skillInstall: 0,
            qaRun: 0,
            dsphereOrchestrator: 0    // Task 2: dsphere V1 agent orchestrator channel
        };
        this.channelSchedule = this.buildChannelSchedule();
        this.channelCredits = Object.fromEntries(SCHEDULER_CHANNELS.map((channel) => [channel, 0]));
        this.schedulerCursor = 0;
        this.lastBackpressureLogAt = 0;
        this.workerPoolSize = 1;
        this.lastAutomationArchiveSyncAt = 0;
        this.lastRemoteCachePullAt = 0;
        this._routePrefetchRunning = false;
        this.statusExtrasProvider = typeof statusExtrasProvider === 'function' ? statusExtrasProvider : null;
        /** One-shot hint when user id is missing (orchestrator lease requires a signed-in user). */
        this._orchestratorWarnedNoUser = false;
    }

    async maybeSyncAutomationArchives(workerId) {
        if (Number(workerId) !== 1) return;
        const intervalMs = Math.max(
            30_000,
            Number(process.env.DSPHERE_AUTOMATION_ARCHIVE_SYNC_MS || 120_000) || 120_000
        );
        const now = Date.now();
        if ((now - Number(this.lastAutomationArchiveSyncAt || 0)) < intervalMs) return;
        this.lastAutomationArchiveSyncAt = now;
        try {
            const { syncPendingAutomationTaskArchives } = await import('../memory/browserExtensionTaskArchive.js');
            await syncPendingAutomationTaskArchives({ limit: 25, silent: true });
        } catch {
            // Non-fatal: runner continues polling jobs.
        }
    }

    async maybeStartCrawlHtmlWorkflow(workerId) {
        if (Number(workerId) !== 1) return;
        if (this._crawlHtmlWorkflowRunning) return;
        if (Number(this._crawlHtmlAuthRetryAfterTs || 0) > Date.now()) return;
        const now = Date.now();
        if ((now - Number(this._lastCrawlHtmlCheckAt || 0)) < 10_000) return;
        this._lastCrawlHtmlCheckAt = now;
        if (!getSessionUserId()) return;

        const session = readSession();
        if (!session) return;
        const serverUrl = normalizeServerUrl(config.serverUrl);
        const helpers = {
            session,
            serverUrl,
            requestJson: bridgeRequestJson,
            buildBridgeUrl,
            buildAuthHeaders: buildBridgeAuthHeaders,
            withBridgeUserIdQuery,
            bridgeActorBodyFields
        };

        let existing;
        try {
            existing = await findActiveCrawlHtmlSession(helpers);
            this._crawlHtmlAuthRetryAfterTs = 0;
        } catch (error) {
            if (isLikelyAuthFailure(error)) {
                // Back off crawl-html polling for a while but do NOT wipe the
                // runner's own session — crawl-html is only one of many
                // things the runner does, and an auth hiccup on this single
                // endpoint shouldn't forfeit the login. Wiping the session
                // here used to silently break claudeApiKey provisioning on
                // the next cycle (bug 1 of 2026-04-22).
                this._crawlHtmlAuthRetryAfterTs = Date.now() + CRAWL_HTML_AUTH_RETRY_COOLDOWN_MS;
                runnerWarn('[Runner] Crawl-html check disabled after auth/session failure. Will retry later.');
            }
            return;
        }
        if (!existing?.sessionId) return;
        if (String(existing.status || '').toLowerCase() !== 'active') return;

        // Sessions started by the navigator engine are drained during its own cleanup
        const wsId = String(existing.workspaceId || '').trim();
        if (wsId.startsWith('nav-crawl-')) return;

        runnerLog(
            green(`[Runner] Detected active crawl-html session: ${existing.sessionId}`)
            + ` (pages: ${existing.pageCount ?? 0}, status: ${existing.status || '-'})`
        );
        this._crawlHtmlWorkflowRunning = true;

        void (async () => {
            try {
                const result = await runCrawlHtmlWorkflow({
                    ...helpers,
                    workspaceDir: config.workspaceDir,
                    taskSessionId: existing.sessionId,
                    existingSessionId: existing.sessionId,
                    onLog: (line) => runnerLog(`[Runner] ${line}`),
                    onPageArchived: ({ url, index }) => {
                        runnerLog(green(`[Runner] Crawl-html page ${index} archived: ${url}`));
                    },
                    shouldAbort: () => !this.running,
                    enableArtifactArchive: true
                });
                runnerLog(
                    `[Runner] Crawl-html workflow finished. ${result.archivedCount} page(s) archived.`
                );
            } catch (err) {
                runnerError('[Runner] Crawl-html workflow error:', err?.message || err);
            } finally {
                this._crawlHtmlWorkflowRunning = false;
            }
        })();
    }

    async stopActiveCrawlHtmlAfterRelayCancel(reason = 'web-cli-relay-cancelled') {
        if (!getSessionUserId()) return;
        const session = readSession();
        if (!session) return;
        const serverUrl = normalizeServerUrl(config.serverUrl);
        const helpers = {
            session,
            serverUrl,
            requestJson: bridgeRequestJson,
            buildBridgeUrl,
            buildAuthHeaders: buildBridgeAuthHeaders,
            withBridgeUserIdQuery,
            bridgeActorBodyFields
        };
        try {
            const existing = await findActiveCrawlHtmlSession(helpers);
            if (!existing?.sessionId) return;
            if (String(existing.status || '').toLowerCase() !== 'active') return;
            await stopCrawlHtmlSession({
                sessionId: existing.sessionId,
                ...helpers,
                reason
            });
            runnerError(red(`[Runner] Cancel cleanup: stopped crawl-html session ${existing.sessionId}`));
        } catch (error) {
            runnerWarn(`[Runner] Cancel cleanup: crawl-html stop skipped (${String(error?.message || error || 'unknown')})`);
        }
    }

    async maybePullRemoteMemoryCache(workerId) {
        if (Number(workerId) !== 1) return;
        if (!getSessionUserId()) return;
        const intervalMs = Math.max(
            5_000,
            Number(process.env.DSPHERE_RUNNER_REMOTE_CACHE_PULL_MS || 15_000) || 15_000
        );
        const now = Date.now();
        if ((now - Number(this.lastRemoteCachePullAt || 0)) < intervalMs) return;
        this.lastRemoteCachePullAt = now;
        try {
            const pullResult = await pullRemoteCacheEntries({ onLog: () => {} });
            const navRoutePulled = Number(pullResult?.pulledByType?.['navigation-route-cache'] || 0);
            if (navRoutePulled > 0) {
                runnerLog(
                    green(`[Runner] Recording -> local cache synced: ${navRoutePulled} navigation-route-cache entr${navRoutePulled === 1 ? 'y' : 'ies'} pulled`)
                );
            }
        } catch {
            // Non-fatal: background runner continues job polling.
        }
    }

    maybePrefetchNavigationRoutes(workerId) {
        if (Number(workerId) !== 1) return;
        if (this._routePrefetchRunning) return;
        if (!shouldRunPrefetch()) return;
        if (!getSessionUserId()) return;
        const session = readSession();
        if (!session) return;

        this._routePrefetchRunning = true;
        const serverUrl = normalizeServerUrl(config.serverUrl);
        void (async () => {
            try {
                const bridgeClient = createBridgeActionClient({
                    session,
                    serverUrl,
                    flags: {},
                    requestJson: bridgeRequestJson,
                    buildBridgeUrl,
                    buildAuthHeaders: buildBridgeAuthHeaders,
                    withBridgeUserIdQuery,
                    bridgeActorBodyFields,
                    TERMINAL_STATES: TERMINAL_BRIDGE_STATES
                });
                await prefetchAndValidateRoutes({
                    bridgeClient,
                    workspaceDir: config.workspaceDir,
                    onLog: (line) => runnerLog(`[Runner] ${line}`)
                });
            } catch {
                // Non-fatal: runner continues polling jobs.
            } finally {
                this._routePrefetchRunning = false;
            }
        })().catch(() => {
            this._routePrefetchRunning = false;
        });
    }

    async startClaimedRdtask(localTask) {
        const taskTitle = localTask?.title || localTask?.id || 'unknown';
        try {
            if (!getSessionUserId()) {
                throw new Error('userId is required to resolve local project mapping');
            }
            const localProjects = await this.api.getRunnerLocalProjects(getSessionUserId());
            const detectedScan = await scanInstalledVibeCodeAgents();
            const launch = await this.rdtaskQueue.startJobInCursor({
                filePath: localTask?.filePath,
                localProjects: Array.isArray(localProjects) ? localProjects : [],
                detectedAgents: Array.isArray(detectedScan?.agents) ? detectedScan.agents : []
            });
            this.lastActivityAt = new Date().toISOString();
            runnerLog(
                `[Runner] Started local rdtask "${taskTitle}" `
                + `(pid=${launch?.pid || '-'} command=${launch?.command || '-'})`
            );
            return true;
        } catch (error) {
            runnerError(`[Runner] Failed to start claimed local rdtask "${taskTitle}":`, error.message);
            return false;
        }
    }

    buildChannelSchedule() {
        if (config.schedulerPrioritySchedulingEnabled) {
            return [
                ...PRIORITY_TIERS.HIGH,
                ...PRIORITY_TIERS.MEDIUM,
                ...PRIORITY_TIERS.LOW
            ];
        }
        const weights = {
            webCliRelay: Math.max(1, Number(config.schedulerWeightWebCliRelay || 1)),
            manual: Math.max(1, Number(config.schedulerWeightManual || 1)),
            ruleScan: Math.max(1, Number(config.schedulerWeightRuleScan || 1)),
            rdtask: Math.max(1, Number(config.schedulerWeightRdtask || 1)),
            skillInstall: Math.max(1, Number(config.schedulerWeightSkillInstall || 1)),
            qaRun: Math.max(1, Number(config.schedulerWeightQaRun || 1))
        };
        const rows = [];
        for (const channel of SCHEDULER_CHANNELS) {
            const repeat = Math.max(1, Math.min(20, Number(weights[channel] || 1)));
            for (let i = 0; i < repeat; i += 1) rows.push(channel);
        }
        return rows.length > 0 ? rows : [...SCHEDULER_CHANNELS];
    }

    refreshSchedulerConfig() {
        this.channelSchedule = this.buildChannelSchedule();
        if (!this.channelCredits || typeof this.channelCredits !== 'object') {
            this.channelCredits = Object.fromEntries(SCHEDULER_CHANNELS.map((channel) => [channel, 0]));
        }
        if (this.schedulerCursor >= this.channelSchedule.length) {
            this.schedulerCursor = 0;
        }
    }

    getChannelPriority(channel) {
        if (PRIORITY_TIERS.HIGH.includes(channel)) return 'HIGH';
        if (PRIORITY_TIERS.LOW.includes(channel)) return 'LOW';
        return 'MEDIUM';
    }

    getChannelTaskTypeTier(channel) {
        if (channel === 'webCliRelay') return 'browser';
        if (channel === 'manual' || channel === 'rdtask') return 'lightweight';
        if (channel === 'ruleScan' || channel === 'skillInstall' || channel === 'qaRun') return 'apiFile';
        return 'lightweight';
    }

    computeDynamicGlobalConcurrency() {
        const cpuCores = Math.max(1, Number(os.cpus()?.length || 1));
        const memoryGb = Math.max(1, Number(os.totalmem() || 0) / (1024 ** 3));
        const byCpu = Math.floor(cpuCores * 0.75);
        const byMem = Math.floor(memoryGb * 1.5);
        const computed = Math.max(1, Math.min(16, byCpu, byMem));
        return computed;
    }

    getEffectiveGlobalLimit() {
        const staticLimit = Math.max(1, Number(config.schedulerMaxConcurrentGlobal || 1));
        if (!config.schedulerDynamicConcurrencyEnabled) return staticLimit;
        return Math.max(staticLimit, this.computeDynamicGlobalConcurrency());
    }

    getChannelLimit(channel) {
        let configured = 1;
        if (channel === 'webCliRelay') configured = Math.max(1, Number(config.schedulerMaxConcurrentWebCliRelay || 1));
        else if (channel === 'manual') configured = Math.max(1, Number(config.schedulerMaxConcurrentManual || 1));
        else if (channel === 'ruleScan') configured = Math.max(1, Number(config.schedulerMaxConcurrentRuleScan || 1));
        else if (channel === 'rdtask') configured = Math.max(1, Number(config.schedulerMaxConcurrentRdtask || 1));
        else if (channel === 'skillInstall') configured = Math.max(1, Number(config.schedulerMaxConcurrentSkillInstall || 1));
        else if (channel === 'qaRun') configured = Math.max(1, Number(config.schedulerMaxConcurrentQaRun || 1));
        if (!config.schedulerDynamicConcurrencyEnabled) return configured;
        const globalLimit = this.getEffectiveGlobalLimit();
        const tier = this.getChannelTaskTypeTier(channel);
        const tierCap = tier === 'browser'
            ? Math.max(1, Number(config.schedulerTaskTypeLimitBrowser || 2))
            : tier === 'apiFile'
                ? Math.max(1, Number(config.schedulerTaskTypeLimitApiFile || 8))
                : Math.max(1, Number(config.schedulerTaskTypeLimitLightweight || 12));
        return Math.max(configured, Math.min(globalLimit, tierCap));
    }

    getInFlightTotal() {
        return Object.values(this.inFlightByChannel).reduce((sum, value) => sum + Number(value || 0), 0);
    }

    canDispatchChannel(channel) {
        const channelLimit = this.getChannelLimit(channel);
        const current = Number(this.inFlightByChannel[channel] || 0);
        if (current >= channelLimit) {
            return { allowed: false, reason: 'channel-limit' };
        }
        const globalLimit = this.getEffectiveGlobalLimit();
        if (this.getInFlightTotal() >= globalLimit) {
            return { allowed: false, reason: 'global-limit' };
        }
        return { allowed: true, reason: '' };
    }

    accumulateChannelCredits() {
        for (const channel of SCHEDULER_CHANNELS) {
            const priority = this.getChannelPriority(channel);
            const add = CREDIT_WEIGHT[priority] || 1;
            this.channelCredits[channel] = Math.max(0, Number(this.channelCredits[channel] || 0)) + add;
        }
    }

    consumeChannelCredit(channel) {
        this.channelCredits[channel] = Math.max(0, Number(this.channelCredits[channel] || 0) - 1);
    }

    pickCreditBasedChannel(handlers = {}) {
        this.accumulateChannelCredits();
        const sorted = [...SCHEDULER_CHANNELS].sort((a, b) => {
            const ca = Number(this.channelCredits[a] || 0);
            const cb = Number(this.channelCredits[b] || 0);
            if (cb !== ca) return cb - ca;
            return SCHEDULER_CHANNELS.indexOf(a) - SCHEDULER_CHANNELS.indexOf(b);
        });
        for (const channel of sorted) {
            if (typeof handlers[channel] !== 'function') continue;
            const gate = this.canDispatchChannel(channel);
            if (!gate.allowed) continue;
            return channel;
        }
        return null;
    }

    async runScheduledChannel(channel, handler) {
        const gate = this.canDispatchChannel(channel);
        if (!gate.allowed) return false;
        this.inFlightByChannel[channel] = Number(this.inFlightByChannel[channel] || 0) + 1;
        try {
            return await handler();
        } finally {
            this.inFlightByChannel[channel] = Math.max(0, Number(this.inFlightByChannel[channel] || 1) - 1);
        }
    }

    async processOneJob() {
        this.refreshSchedulerConfig();
        if (!Array.isArray(this.channelSchedule) || this.channelSchedule.length <= 0) {
            this.channelSchedule = [...SCHEDULER_CHANNELS];
            this.schedulerCursor = 0;
        }
        const handlers = {
            webCliRelay: () => this.processOneWebCliRelayJob(),
            manual: () => this.processOneManualJob(),
            ruleScan: () => this.processOneRuleScanJob(),
            rdtask: () => this.processOneRdtaskJob(),
            skillInstall: () => this.processOneSkillInstallJob(),
            qaRun: () => this.processOneQaRunJob(),
            dsphereOrchestrator: () => this.processOneDsphereOrchestratorJob()    // Task 2
        };
        if (config.schedulerCreditPolicyEnabled) {
            const picked = this.pickCreditBasedChannel(handlers);
            if (picked) {
                const dispatched = await this.runScheduledChannel(picked, handlers[picked]);
                if (dispatched) {
                    this.consumeChannelCredit(picked);
                    return;
                }
            }
        }
        const startIndex = this.schedulerCursor % this.channelSchedule.length;
        let blockedByBackpressure = false;
        for (let step = 0; step < this.channelSchedule.length; step += 1) {
            const index = (startIndex + step) % this.channelSchedule.length;
            const channel = this.channelSchedule[index];
            const handler = handlers[channel];
            if (typeof handler !== 'function') continue;
            const gate = this.canDispatchChannel(channel);
            if (!gate.allowed) {
                blockedByBackpressure = true;
                continue;
            }
            const dispatched = await this.runScheduledChannel(channel, handler);
            if (dispatched) {
                this.schedulerCursor = (index + 1) % this.channelSchedule.length;
                return;
            }
        }
        this.schedulerCursor = (startIndex + 1) % this.channelSchedule.length;
        if (blockedByBackpressure) {
            const now = Date.now();
            if (now - this.lastBackpressureLogAt >= 15000) {
                this.lastBackpressureLogAt = now;
                runnerLog(
                    '[Runner] Backpressure: scheduler limits reached '
                    + `(inFlight=${this.getInFlightTotal()}/${this.getEffectiveGlobalLimit()} `
                    + `manual=${this.inFlightByChannel.manual}/${this.getChannelLimit('manual')} `
                    + `ruleScan=${this.inFlightByChannel.ruleScan}/${this.getChannelLimit('ruleScan')} `
                    + `rdtask=${this.inFlightByChannel.rdtask}/${this.getChannelLimit('rdtask')} `
                    + `skillInstall=${this.inFlightByChannel.skillInstall}/${this.getChannelLimit('skillInstall')} `
                    + `qaRun=${this.inFlightByChannel.qaRun}/${this.getChannelLimit('qaRun')} `
                    + `webCliRelay=${this.inFlightByChannel.webCliRelay}/${this.getChannelLimit('webCliRelay')})`
                );
            }
            return;
        }
        this.lastIdleLogAt = Date.now();
    }

    async processOneRdtaskJob() {
        if (!this.rdtaskQueue.isEnabled()) return false;
        try {
            const localTask = await this.rdtaskQueue.claimNextTask();
            if (!localTask) return false;
            this.lastActivityAt = new Date().toISOString();
            this.lastClaimedRdtask = {
                id: localTask.id || null,
                title: localTask.title || null,
                sourceProjectName: localTask.sourceProjectName || null,
                sourceProjectFilePath: localTask.sourceProjectFilePath || null,
                filePath: localTask.filePath || null
            };
            runnerLog(
                green(`[Runner] Claimed local rdtask "${localTask.title || localTask.id || 'unknown'}" `)
                + `[project=${localTask.sourceProjectName} path=${localTask.sourceProjectFilePath}]`
            );
            await this.startClaimedRdtask(localTask);
            return true;
        } catch (error) {
            runnerError('[Runner] Failed to claim local rdtask:', error.message);
            return false;
        }
    }

    async processOneSkillInstallJob() {
        if (!this.skillInstallQueue.isEnabled()) return false;
        let task = null;
        try {
            task = await this.skillInstallQueue.claimNextTask();
            if (!task?.id) return false;
            const predictedInstallDir = path.join(
                this.skillInstallQueue.workspaceDir,
                'skills',
                'marketplace',
                String(task.skillRecordId || 'skill').trim() || 'skill'
            );
            runnerLog(
                green(`[Runner] Skill Install Job Received: ${task.id} `)
                + `(skill=${task.skillRecordId || '-'} name=${task.name || '-'} localPath=${predictedInstallDir})`
            );
            const result = await this.skillInstallQueue.installTaskToDisk(task);
            await this.skillInstallQueue.completeTask(task, result);
            this.lastActivityAt = new Date().toISOString();
            this.lastInstalledSkill = {
                taskId: String(task.id),
                skillRecordId: String(task.skillRecordId || ''),
                installedAt: this.lastActivityAt,
                installDir: result?.installDir || null,
                packagePath: result?.packagePath || null
            };
            runnerLog(
                `[Runner] Skill Install Job Completed: ${task.id} `
                + `(${task.skillRecordId || '-'} localPath=${result?.installDir || predictedInstallDir || '-'})`
            );
            return true;
        } catch (error) {
            const message = String(error?.message || error);
            if (task) {
                await this.skillInstallQueue.failTask(task, message).catch(() => {});
            }
            runnerError('[Runner] Failed to process skill install job:', message);
            return false;
        }
    }

    /**
     * Task 2 (dsphere V1): lease one orchestrator task and hand it off to the
     * orchestrator runtime. The task’s code agent (e.g. claude_code vs cursor) is
     * stored on the server from the web UI; we do not require a local claude
     * binary before leasing. `daemon_id` / `agent_id` identify this runner, not
     * the model/agent kind (that comes from the leased job’s `agentType`).
     */
    async processOneDsphereOrchestratorJob() {
        if (!getSessionUserId()) {
            if (!this._orchestratorWarnedNoUser) {
                this._orchestratorWarnedNoUser = true;
                runnerWarn(
                    '[Runner] Orchestrator: not polling — no user id. Run `dsphere login` or set DSPHERE_CLI_USER_ID / RUNNER_CLI_USER_ID.'
                );
            }
            return false;
        }

        const daemonId = String(process.env.DSPHERE_ORCHESTRATOR_DAEMON_ID || '').trim()
            || os.hostname()
            || 'local';
        const agentId = String(process.env.DSPHERE_ORCHESTRATOR_AGENT_ID || '').trim()
            || `u${getSessionUserId()}-dsphere-orchestrator`;

        let job = null;
        try {
            job = await this.api.leaseNextOrchestratorJob({
                daemonId,
                agentId,
                capabilities: {}
            });
        } catch (err) {
            runnerError('[Runner] Orchestrator lease failed:', err?.message || err);
            return false;
        }
        if (!job?.taskId) return false;

        this.lastActivityAt = new Date().toISOString();
        const at = String(job.agentType || 'claude_code').trim() || 'claude_code';
        runnerLog(green(`[Runner] Orchestrator task claimed: ${job.taskId} (${job.taskType}, agentType=${at})`));

        // Tasks 3-5 implement orchestratorRuntime.js. Until then, this stub path
        // marks the task failed so the channel wiring is observable end-to-end.
        let runOrchestratorTask = null;
        try {
            const mod = await import('../orchestrator/orchestratorRuntime.js');
            runOrchestratorTask = mod?.runOrchestratorTask || null;
        } catch {
            runOrchestratorTask = null;
        }
        if (typeof runOrchestratorTask !== 'function') {
            try {
                await this.api.updateOrchestratorTaskStatus({ taskId: job.taskId, status: 'failed' });
            } catch (err) {
                runnerError('[Runner] Orchestrator status update failed:', err?.message || err);
            }
            runnerError('[Runner] orchestratorRuntime.runOrchestratorTask not yet implemented (Tasks 3-5 pending)');
            return true;
        }

        try {
            await runOrchestratorTask({ job, api: this.api });
        } catch (err) {
            runnerError(`[Runner] Orchestrator task failed: ${err?.message || err}`);
            try {
                await this.api.updateOrchestratorTaskStatus({ taskId: job.taskId, status: 'failed' });
            } catch (statusErr) {
                runnerError('[Runner] Orchestrator status update failed:', statusErr?.message || statusErr);
            }
        }
        return true;
    }

    async processOneWebCliRelayJob() {
        if (!getSessionUserId()) return false;
        let leasedJobId = null;
        let relayExecutor = null;
        let switchedToBusy = false;
        let relayCancelled = false;
        let relayLiveLogBuffer = '';
        try {
            const lease = await this.api.leaseNextWebCliRelayJob({
                userId: String(getSessionUserId()),
                runnerAgentId: this.heartbeat.runnerAgentId || undefined
            });
            const job = lease?.job || null;
            if (!job?.id || !job.messageText) return false;
            leasedJobId = job.id;
            runnerLog(
                green(`[Runner] Web CLI relay job ${job.id} `)
                + `(chars=${String(job.messageText).length})`
            );
            runnerLog(green('[Runner] Message: ') + summarizeRelayMessageForLog(job.messageText));
            let lastCancelCheckAt = 0;
            const isRelayCancelled = async () => {
                if (relayCancelled) return true;
                const now = Date.now();
                if ((now - lastCancelCheckAt) < 700) return false;
                lastCancelCheckAt = now;
                try {
                    const snap = await this.api.getWebCliRelayJob({
                        userId: String(getSessionUserId()),
                        jobId: String(job.id)
                    });
                    relayCancelled = String(snap?.status || '').toLowerCase() === 'cancelled';
                } catch {
                    // Ignore polling failures; continue job unless cancel is confirmed.
                }
                return relayCancelled;
            };
            if (await isRelayCancelled()) {
                runnerError(red(`[Runner] Web CLI relay job cancelled before execution: ${job.id}`));
                await this.stopActiveCrawlHtmlAfterRelayCancel('web-cli-relay-cancelled-before-execution');
                return true;
            }
            const taskSpec = buildWebCliRelayTaskSpec({ job });
            relayExecutor = new JobExecutor({
                runCommand: async () => ({
                    source: '',
                    commandName: '',
                    args: [],
                    code: 0,
                    signal: null,
                    elapsedMs: 0,
                    stdout: '',
                    stderr: ''
                }),
                workspaceDir: config.workspaceDir,
                logger: (line) => {
                    const normalized = String(line || '');
                    if (
                        normalized.startsWith('relay_stdout ')
                        || normalized.startsWith('relay_stderr ')
                    ) {
                        // Relay body is printed from streamed chunks below.
                        // Skip end-of-task echo to avoid duplicate CLI blocks.
                        return;
                    }
                    runnerLog(`[Runner][JobExecutor] ${line}`);
                }
            });
            relayExecutor.enableLogArchive({ taskId: taskSpec.taskId });
            const flushRelayLog = async (chunk) => {
                const rawText = String(chunk || '');
                const text = rawText
                    .split(/\r?\n/)
                    .filter((line) => !String(line || '').startsWith('[CodeAgentArtifact] markdown_saved path='))
                    .join('\n');
                if (text) relayLiveLogBuffer += text.endsWith('\n') ? text : `${text}\n`;
                if (text) {
                    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
                    for (const rawLine of lines) {
                        const line = String(rawLine || '');
                        if (!line.trim()) continue;
                        const cliLine = stripLeadingClockTimestamp(line);
                        runnerLog(cliLine);
                    }
                }
                await this.api.appendWebCliRelayLog({
                    userId: String(getSessionUserId()),
                    jobId: job.id,
                    chunk: text
                });
            };
            await this.heartbeat.beat('busy').catch(() => {});
            switchedToBusy = true;
            const relayResult = await relayExecutor.executeQueuedTask({
                taskSpec,
                execute: async () => await (config.relayInProcess
                    ? runDsphereMessageRelayInProcess(job.messageText, {
                        relayJobId: job.id,
                        flushLog: flushRelayLog,
                        shouldAbort: isRelayCancelled,
                        api: this.api,
                        userId: getSessionUserId()
                    })
                    : runDsphereMessageRelayInWorker(job.messageText, {
                    relayJobId: job.id,
                    flushLog: flushRelayLog,
                    shouldAbort: isRelayCancelled
                }))
            });
            if (await isRelayCancelled()) {
                runnerError(red(`[Runner] Web CLI relay job cancelled during execution: ${job.id}`));
                await this.stopActiveCrawlHtmlAfterRelayCancel('web-cli-relay-cancelled-during-execution');
                relayExecutor.closeLogArchive();
                return true;
            }
            const { code, stdout, stderr } = relayResult.relayResult || {};
            const workingDir = extractWorkingDirectory(job.messageText || '', relayLiveLogBuffer);
            const taskArtifactsDir = workingDir
                ? path.join(workingDir, 'automation', `relay-${job.id}`, 'artifacts')
                : null;
            const artifactPaths = taskArtifactsDir
                ? await scanArtifactsFolder(taskArtifactsDir, 100).catch(() => [])
                : extractCodeAgentMarkdownPaths(stdout, stderr, relayLiveLogBuffer);
            const artifactUploadPrefix = `relay-${job.id}`;
            for (const artifactPath of artifactPaths) {
                try {
                    await fs.access(artifactPath);
                    const relativePath = taskArtifactsDir
                        ? path.relative(taskArtifactsDir, artifactPath)
                        : path.basename(artifactPath);
                    const uploadFileName = `${artifactUploadPrefix}/${relativePath}`;
                    const upload = await this.api.uploadFileStreaming(
                        artifactPath,
                        'web-cli-relay-artifacts',
                        { fileName: uploadFileName }
                    );
                    const artifactUrl = String(upload?.ossUrl || upload?.url || '').trim();
                    const artifactFilePath = String(upload?.filePath || '').trim();
                    const artifactAccessUrl = buildPrivateOssProxyUrl({
                        filePath: artifactFilePath,
                        rawUrl: artifactUrl
                    });
                    if (artifactAccessUrl) {
                        await flushRelayLog(`Artifact: ${artifactAccessUrl}\n`);
                    } else {
                        await flushRelayLog('Artifact: uploaded path=unknown\n');
                    }
                } catch (uploadErr) {
                    await flushRelayLog(`Artifact: upload_failed path=${artifactPath} error=${String(uploadErr?.message || uploadErr || 'unknown')}\n`);
                }
            }
            if (
                relayExecutor
                && !String(stdout || '').trim()
                && String(relayLiveLogBuffer || '').trim()
            ) {
                // Some relay paths can resolve with empty stdout while live chunks
                // were streamed via appendWebCliRelayLog; persist them in archive.
                relayExecutor.logMultiline('relay_stdout ', relayLiveLogBuffer);
            }
            await this.api.completeWebCliRelayJob({
                userId: String(getSessionUserId()),
                jobId: job.id,
                exitCode: code,
                stdout,
                stderr
            });
            this.lastActivityAt = new Date().toISOString();
            if (code !== 0 && String(stderr || '').trim()) {
                runnerError(`[Runner] Relay error (${job.id}): ${String(stderr).trim().slice(0, 500)}`);
            }
            runnerLog(`[Runner] Web CLI relay job completed: ${job.id} exit=${code}`);
            if (relayExecutor.logFilePath) {
                runnerLog(`[Runner] Log archived: ${relayExecutor.logFilePath}`);
            }
            relayExecutor.closeLogArchive();
            return true;
        } catch (error) {
            if (relayExecutor) {
                let archiveRelayLog = String(relayLiveLogBuffer || '');
                if (!archiveRelayLog.trim() && leasedJobId) {
                    try {
                        const latest = await this.api.getWebCliRelayJob({
                            userId: String(getSessionUserId()),
                            jobId: String(leasedJobId)
                        });
                        archiveRelayLog = String(
                            latest?.runningLog
                            || latest?.running_log
                            || latest?.resultStdout
                            || latest?.result_stdout
                            || ''
                        );
                    } catch {
                        // best-effort archive recovery; keep original error handling
                    }
                }
                if (archiveRelayLog.trim()) {
                    // When relay execution throws (timeout/cancel/error) before executeQueuedTask
                    // emits final stdout, persist streamed CLI lines into automation.log.
                    relayExecutor.logMultiline('relay_stdout ', archiveRelayLog);
                }
            }
            relayExecutor?.closeLogArchive();
            const message = String(error?.message || error);
            const errorCode = String(error?.code || '').trim().toLowerCase();
            if (errorCode === 'relay_job_cancelled' || relayCancelled) {
                if (leasedJobId) {
                    runnerError(red(`[Runner] Web CLI relay job cancelled: ${leasedJobId}`));
                }
                await this.stopActiveCrawlHtmlAfterRelayCancel('web-cli-relay-cancelled');
                return Boolean(leasedJobId);
            }
            if (leasedJobId) {
                try {
                    await this.api.failWebCliRelayJob({
                        userId: String(getSessionUserId()),
                        jobId: leasedJobId,
                        message
                    });
                } catch {
                    /* ignore */
                }
            }
            runnerError('[Runner] Web CLI relay job failed:', message);
            return Boolean(leasedJobId);
        } finally {
            if (switchedToBusy) {
                await this.heartbeat.beat('online').catch(() => {});
            }
        }
    }

    async ensureRunnerRegisteredForQa() {
        const runnerAgentId = this.heartbeat.runnerAgentId;
        if (runnerAgentId) return runnerAgentId;
        const now = Date.now();
        const shouldRetryRegister = now - this.lastRunnerRegistrationAttemptAt >= config.pollIntervalMs;
        if (!shouldRetryRegister) {
            if (now - this.lastWaitingRunnerLogAt >= 30000) {
                runnerLog('[Runner] Waiting for runner registration before polling QA jobs...');
                this.lastWaitingRunnerLogAt = now;
            }
            return null;
        }
        this.lastRunnerRegistrationAttemptAt = now;
        try {
            const runner = await this.heartbeat.beat('online');
            const id = runner?.id || this.heartbeat.runnerAgentId;
            runnerLog(`[Runner] Registered runner agent${id ? ` (id=${id})` : ''}, polling for QA jobs...`);
        } catch (error) {
            runnerError('[Runner] Runner registration heartbeat failed:', error.message);
        }
        return this.heartbeat.runnerAgentId || null;
    }

    async processOneQaRunJob() {
        const runnerAgentId = await this.ensureRunnerRegisteredForQa();
        if (!runnerAgentId) return false;
        const lease = await this.api.leaseNextJob({
            runnerAgentId,
            capabilities: { concurrency: 1, platform: process.platform }
        });
        if (config.verbose) {
            runnerLog('[Runner] Lease response:', toJson({
                hasJob: Boolean(lease?.job),
                runId: lease?.job?.id || null,
                status: lease?.job?.status || null,
                caseName: lease?.job?.caseName || lease?.job?.testCaseTitle || null,
                jobName: lease?.job?.jobName || null,
                scriptFilePath: lease?.job?.scriptFilePath || null,
                scriptFileUrl: lease?.job?.scriptFileUrl || null,
                scriptContentLength: String(lease?.job?.scriptContent || '').length
            }));
        }
        const job = lease?.job || null;
        if (!job) return false;

        const caseName = String(job.caseName || job.testCaseTitle || '').trim() || 'Unknown Case';
        const jobName = String(job.jobName || '').trim() || 'QA Run';
        this.currentJob = {
            id: job.id,
            jobName,
            caseName,
            startedAt: new Date().toISOString()
        };
        this.lastActivityAt = new Date().toISOString();
        runnerLog(green(`[Runner] Leased job "${jobName}" for case "${caseName}"`));
        const runDir = this.execution.getRunDir(job.id);
        try {
            await this.heartbeat.beat('busy');
            const result = await this.execution.run(job);
            await this.artifactUploader.uploadLog(job.id, result.logPath);
            await this.artifactUploader.uploadExecutionArtifacts(job.id, result.artifacts || []);
            const completeResponse = await this.api.completeRun(job.id, {
                status: result.status,
                resultSummary: {
                    durationMs: result.durationMs,
                    exitCode: result.exitCode,
                    exitSignal: result.exitSignal,
                    artifactCount: Array.isArray(result.artifacts) ? result.artifacts.length : 0
                }
            });
            if (config.verbose) {
                runnerLog('[Runner] Complete response:', toJson({
                    runId: completeResponse?.id || job.id,
                    status: completeResponse?.status || result.status,
                    runnerAgentId: completeResponse?.runnerAgentId || null,
                    updatedAt: completeResponse?.updatedAt || null
                }));
            }
            const mode = String(result.executionMode || 'test');
            runnerLog(`[Runner] "${jobName}" Completed with ${result.status} [mode=${mode}] (case: "${caseName}")`);
        } catch (error) {
            runnerError(`[Runner] "${jobName}" Failed for case "${caseName}":`, error.message);
            try {
                const failResponse = await this.api.completeRun(job.id, {
                    status: 'failed',
                    resultSummary: {
                        message: error.message
                    }
                });
                if (config.verbose) {
                    runnerLog('[Runner] Complete response:', toJson({
                        runId: failResponse?.id || job.id,
                        status: failResponse?.status || 'failed',
                        runnerAgentId: failResponse?.runnerAgentId || null,
                        updatedAt: failResponse?.updatedAt || null
                    }));
                }
            } catch (completeErr) {
                runnerError(`[Runner] Failed to report completion for "${jobName}":`, completeErr.message);
            }
        } finally {
            await this.heartbeat.beat('online').catch(() => {});
            await this.execution.cleanupRunWorkspace(runDir);
            this.currentJob = null;
        }
        return true;
    }

    async processOneRuleScanJob() {
        if (!getSessionUserId()) return false;
        let leasedJobId = null;
        let ruleJob = null;
        try {
            ruleJob = await this.api.leaseNextRuleScanJob({
                runnerAgentId: this.heartbeat.runnerAgentId || null,
                machineName: config.machineName,
                userId: String(getSessionUserId())
            });
            if (!ruleJob?.id) return false;
            leasedJobId = String(ruleJob.id);
            runnerLog(
                green(`[Runner] Rule Scan Job Received: ${leasedJobId} `)
                + `(productLine=${ruleJob.productLineName || '-'} project=${ruleJob.sourceProjectName || '-'})`
            );
            const localProjects = await this.api.getRunnerLocalProjects(getSessionUserId());
            const localProject = resolveManualLocalProject({
                localProjects,
                productLineName: ruleJob.productLineName,
                projectPathOverride: ruleJob.sourceProjectPath || undefined,
                projectNameOverride: ruleJob.sourceProjectName || undefined
            });
            const scanResult = await scanLocalProjectRules({
                projectPath: localProject.projectPath,
                projectName: localProject.projectName,
                productLine: ruleJob.productLineName,
                uploadResultFileList: true
            });
            await this.api.completeRuleScanJob({
                jobId: leasedJobId,
                leaseId: String(ruleJob.leaseId || '').trim() || undefined,
                userId: String(getSessionUserId()),
                productLineId: String(ruleJob.productLineId || '').trim() || null,
                productLineName: String(ruleJob.productLineName || localProject.productLine || '').trim() || null,
                sourceProjectName: localProject.projectName,
                sourceProjectPath: localProject.projectPath,
                summary: scanResult?.summary || {},
                generatedRules: Array.isArray(scanResult?.generatedRules) ? scanResult.generatedRules : [],
                resultFiles: Array.isArray(scanResult?.uploadedResultFiles) ? scanResult.uploadedResultFiles : []
            });
            this.lastActivityAt = new Date().toISOString();
            runnerLog(`[Runner] Rule Scan Job Completed: ${leasedJobId} (${ruleJob.productLineName || '-'})`);
            return true;
        } catch (error) {
            const message = String(error?.message || error);
            if (leasedJobId) {
                try {
                    await this.api.failRuleScanJob({
                        jobId: leasedJobId,
                        leaseId: String(ruleJob?.leaseId || '').trim() || undefined,
                        userId: String(getSessionUserId()),
                        message
                    });
                } catch {
                    // ignore secondary failure
                }
            }
            runnerError('[Runner] Failed to process rule scan job:', message);
            return false;
        }
    }

    async processOneManualJob() {
        if (!getSessionUserId()) return false;
        let leasedJobId = null;
        try {
            const manualJob = await this.api.leaseNextManualJob({
                runnerAgentId: this.heartbeat.runnerAgentId || null,
                machineName: config.machineName
            });
            if (!manualJob?.id) return false;
            leasedJobId = manualJob.id;

            const localProjects = await this.api.getRunnerLocalProjects(getSessionUserId());
            const localProject = resolveManualLocalProject({
                localProjects,
                productLineName: manualJob.productLineName,
                projectPathOverride: manualJob.projectPath || undefined,
                projectNameOverride: manualJob.projectName || undefined
            });
            const prompt = buildProductManualPrompt({
                jobId: manualJob.id,
                productLineName: manualJob.productLineName,
                projectName: localProject.projectName,
                projectPath: localProject.projectPath
            });
            const pseudoTask = {
                id: manualJob.id,
                title: `${manualJob.productLineName || localProject.productLine} Product Manual`,
                productLine: { name: manualJob.productLineName || localProject.productLine }
            };
            const launch = await this.rdtaskQueue.startCursorBuiltin(
                localProject,
                prompt,
                `manual-job:${manualJob.id}`,
                pseudoTask,
                { forcedCursorAgentPath: String(localProject.cursorCliPath || '').trim() || undefined }
            );

            await this.api.updateManualJobStatus({
                jobId: manualJob.id,
                status: 'running',
                progressPercent: 15,
                message: 'Cursor scan task launched by runner daemon',
                cursorPid: launch?.pid || null,
                cursorCommand: launch?.command || '',
                runnerAgentId: this.heartbeat.runnerAgentId || null,
                runnerMachineName: config.machineName
            });
            this.lastActivityAt = new Date().toISOString();
            runnerLog(`[Runner] Product Manual Job Started: ${manualJob.id} (${manualJob.productLineName || '-'})`);
            return true;
        } catch (error) {
            const message = String(error?.message || error);
            if (leasedJobId) {
                try {
                    await this.api.failManualJob({ jobId: leasedJobId, message });
                } catch {
                    // ignore secondary failure
                }
            }
            runnerError('[Runner] Failed to process product manual job:', message);
            return false;
        }
    }

    async start() {
        this.running = true;
        const globalLimit = this.getEffectiveGlobalLimit();
        const requestedWorkers = Math.max(1, Number(config.schedulerWorkerPoolSize || 1));
        this.workerPoolSize = Math.max(1, Math.min(globalLimit, requestedWorkers));
        runnerLog(`[Runner] Poll loop started (interval=${config.pollIntervalMs}ms, workers=${this.workerPoolSize})`);
        const workers = Array.from({ length: this.workerPoolSize }, (_unused, idx) => this.runWorkerLoop(idx + 1));
        await Promise.all(workers);
    }

    async runWorkerLoop(workerId) {
        while (this.running) {
            try {
                await this.processOneJob();
            } catch (error) {
                runnerError(`[Runner] Poll worker #${workerId} error:`, error.message);
            }
            if (workerId === 1) {
                try { writeSchedulerSnapshot(this.getStatus()); } catch { /* best-effort */ }
            }
            await this.maybeSyncAutomationArchives(workerId);
            await this.maybePullRemoteMemoryCache(workerId);
            await this.maybeStartCrawlHtmlWorkflow(workerId);
            this.maybePrefetchNavigationRoutes(workerId);
            await sleep(config.pollIntervalMs);
        }
    }

    stop() {
        this.running = false;
    }

    getStatus() {
        const inFlightTotal = this.getInFlightTotal();
        const globalLimit = this.getEffectiveGlobalLimit();

        const channelOverload = {};
        const channelStarvation = {};
        for (const ch of SCHEDULER_CHANNELS) {
            const inf = Number(this.inFlightByChannel[ch] || 0);
            const lim = this.getChannelLimit(ch);
            channelOverload[ch] = inf >= lim;
            channelStarvation[ch] = inf === 0 && lim > 0;
        }
        const globalOverloaded = inFlightTotal >= globalLimit;

        const baseStatus = {
            running: this.running,
            currentJob: this.currentJob,
            lastClaimedRdtask: this.lastClaimedRdtask,
            lastInstalledSkill: this.lastInstalledSkill,
            lastActivityAt: this.lastActivityAt,
            rdtaskQueueEnabled: this.rdtaskQueue.isEnabled(),
            skillInstallQueueEnabled: this.skillInstallQueue.isEnabled(),
            scheduler: {
                inFlightByChannel: { ...this.inFlightByChannel },
                inFlightTotal,
                channelScheduleLength: this.channelSchedule.length,
                schedulerCursor: this.schedulerCursor,
                limits: {
                    global: globalLimit,
                    workerPoolSize: this.workerPoolSize,
                    manual: this.getChannelLimit('manual'),
                    ruleScan: this.getChannelLimit('ruleScan'),
                    rdtask: this.getChannelLimit('rdtask'),
                    skillInstall: this.getChannelLimit('skillInstall'),
                    qaRun: this.getChannelLimit('qaRun'),
                    webCliRelay: this.getChannelLimit('webCliRelay')
                },
                weights: {
                    webCliRelay: Number(config.schedulerWeightWebCliRelay || 1),
                    manual: Number(config.schedulerWeightManual || 1),
                    ruleScan: Number(config.schedulerWeightRuleScan || 1),
                    rdtask: Number(config.schedulerWeightRdtask || 1),
                    skillInstall: Number(config.schedulerWeightSkillInstall || 1),
                    qaRun: Number(config.schedulerWeightQaRun || 1)
                },
                policy: {
                    dynamicConcurrencyEnabled: Boolean(config.schedulerDynamicConcurrencyEnabled),
                    prioritySchedulingEnabled: Boolean(config.schedulerPrioritySchedulingEnabled),
                    creditPolicyEnabled: Boolean(config.schedulerCreditPolicyEnabled)
                },
                visibility: {
                    globalOverloaded,
                    channelOverload,
                    channelStarvation
                }
            }
        };
        const extras = this.statusExtrasProvider?.();
        if (!extras || typeof extras !== 'object' || Array.isArray(extras)) {
            return baseStatus;
        }
        return {
            ...baseStatus,
            ...extras
        };
    }
}
