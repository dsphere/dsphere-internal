import { applyRemoteRunnerSettings, config, resolveDefaultJobFolderPath, setRunnerJobFolderPath } from './config.js';
import { ApiClient } from './apiClient.js';
import { ArtifactUploader } from './runner/artifactUploader.js';
import { ExecutionService } from './runner/executionService.js';
import { HeartbeatService } from './runner/heartbeatService.js';
import { JobPoller } from './runner/jobPoller.js';
import { scanPendingCommandChainCheckpoints } from './automation/executor/commandChainCheckpoint.js';
import { scanPendingTaskProgress } from './automation/executor/taskProgressStore.js';
import { RdtaskQueue } from './queues/rdtask.js';
import { getSessionUserId, readSession } from './sessionStore.js';
import { resolveRunnerHostOs } from './core/resolveRunnerHostOs.js';
import { formatFileLogTimestamp, formatFileLogTimestampForFilename } from './core/fileLogTimestamp.js';
import { syncInstalledVibeCodeAgents, VIBE_CODE_AGENT_SCAN_INTERVAL_MS } from './integration/vibeCodeAgentScanner.js';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import util from 'util';

const resolveLockPath = () => path.join(config.workspaceDir, '.runner.lock.json');
let runnerLogStream = null;
let restoreConsole = null;
const toTitleCase = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

const buildRunnerLogPath = () => {
    const startedAt = formatFileLogTimestampForFilename();
    return path.join(config.logDir, `runner-${startedAt}-${process.pid}.log`);
};

const setupRunnerFileLogging = async () => {
    await fsPromises.mkdir(config.logDir, { recursive: true });
    const logPath = buildRunnerLogPath();
    const stream = fs.createWriteStream(logPath, { flags: 'a' });
    const originalConsole = {
        log: console.log.bind(console),
        warn: console.warn.bind(console),
        error: console.error.bind(console)
    };
    const wrap = (level) => (...args) => {
        originalConsole[level](...args);
        try {
            const line = `${formatFileLogTimestamp()} [${String(level).toUpperCase()}] ${util.format(...args)}\n`;
            stream.write(line);
        } catch {
            // Ignore log serialization failures.
        }
    };
    console.log = wrap('log');
    console.warn = wrap('warn');
    console.error = wrap('error');
    restoreConsole = () => {
        console.log = originalConsole.log;
        console.warn = originalConsole.warn;
        console.error = originalConsole.error;
        restoreConsole = null;
    };
    runnerLogStream = stream;
    return logPath;
};

const closeRunnerFileLogging = async () => {
    if (!runnerLogStream) return;
    const stream = runnerLogStream;
    runnerLogStream = null;
    await new Promise((resolve) => {
        stream.end(resolve);
    });
    if (restoreConsole) restoreConsole();
};

const isProcessAlive = (pid) => {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};

const acquireInstanceLock = async () => {
    const lockPath = resolveLockPath();
    await fsPromises.mkdir(config.workspaceDir, { recursive: true });
    try {
        const raw = await fsPromises.readFile(lockPath, 'utf8');
        const existing = JSON.parse(raw);
        const existingPid = Number(existing?.pid || 0);
        if (isProcessAlive(existingPid) && existingPid !== process.pid) {
            throw new Error(`Another dsphere-cli instance is already running (pid=${existingPid}).`);
        }
    } catch (error) {
        if (error?.code !== 'ENOENT') {
            // Ignore malformed stale lock files and replace them below.
            if (!String(error?.message || '').includes('already running')) {
                console.warn('[Runner] Unable To Read Previous Lock File, Replacing It.');
            } else {
                throw error;
            }
        }
    }
    await fsPromises.writeFile(lockPath, JSON.stringify({
        pid: process.pid,
        machineName: config.machineName,
        startedAt: formatFileLogTimestamp()
    }, null, 2), 'utf8');
};

const releaseInstanceLock = async () => {
    const lockPath = resolveLockPath();
    try {
        const raw = await fsPromises.readFile(lockPath, 'utf8');
        const current = JSON.parse(raw);
        if (Number(current?.pid) === process.pid) {
            await fsPromises.unlink(lockPath);
        }
    } catch {
        // ignore lock cleanup failures
    }
};

const resolveUserId = () => {
    const id = getSessionUserId();
    return id || null;
};

const resolveRunnerConsoleUser = () => {
    const session = readSession();
    const sessionName = String(session?.name || '').trim();
    if (sessionName) return sessionName;
    const sessionEmail = String(session?.email || '').trim();
    if (sessionEmail) return sessionEmail;
    return String(getSessionUserId() || '-');
};

const resolveRunnerConsoleRole = () => toTitleCase(config.userRole || '-');

const applyRemoteConfig = (remoteConfig) => {
    const remoteJobFolderPath = String(remoteConfig?.jobFolderPath || '').trim();
    const remoteUserRole = String(remoteConfig?.userRole || '').trim().toLowerCase();
    if (remoteJobFolderPath) {
        setRunnerJobFolderPath(remoteJobFolderPath);
    }
    if (remoteUserRole) {
        config.userRole = remoteUserRole;
    }
    applyRemoteRunnerSettings(remoteConfig?.settings || {});
};

const ensureJobFolderExists = async (folderPath) => {
    if (!folderPath) return;
    try {
        await fsPromises.mkdir(folderPath, { recursive: true });
        const wsDir = path.join(folderPath, '.runner-workspace');
        await fsPromises.mkdir(wsDir, { recursive: true });
    } catch { /* best-effort */ }
};

const autoProvisionRunnerConfig = async (api, userId) => {
    const hostOs = resolveRunnerHostOs();
    const jobFolderPath = resolveDefaultJobFolderPath();
    console.log(`[Runner] No remote config found — auto-provisioning: hostOs=${hostOs} jobFolderPath=${jobFolderPath}`);
    try {
        const created = await api.upsertRunnerConfig({
            userId,
            hostOs,
            jobFolderPath,
            userRole: config.userRole || 'developer',
        });
        if (created) {
            applyRemoteConfig(created);
            await ensureJobFolderExists(config.jobFolderPath);
            console.log(`[Runner] Auto-provisioned runner config: jobFolder=${jobFolderPath}`);
            return true;
        }
    } catch (error) {
        console.warn('[Runner] Auto-provision failed:', error.message);
    }
    setRunnerJobFolderPath(jobFolderPath);
    await ensureJobFolderExists(jobFolderPath);
    console.log(`[Runner] Using default local job folder: ${jobFolderPath}`);
    return true;
};

const syncRunnerConfigFromServer = async (api) => {
    const userId = resolveUserId();
    if (!userId) return false;
    try {
        const remoteConfig = await api.getRunnerConfig(userId, resolveRunnerHostOs());
        if (remoteConfig) {
            applyRemoteConfig(remoteConfig);
            return true;
        }
        return autoProvisionRunnerConfig(api, userId);
    } catch (error) {
        console.warn('[Runner] Unable To Load Runner Config From Server:', error.message);
        return false;
    }
};

export const createDesktopRunnerController = ({ exitOnShutdown = false } = {}) => {
    let started = false;
    let stopping = false;
    let logPath = null;
    let api = null;
    let heartbeat = null;
    let poller = null;
    let pollerPromise = null;
    let sigintHandler = null;
    let sigtermHandler = null;
    let vibeCodeAgentSyncTimer = null;
    let vibeCodeAgentSyncInFlight = false;
    let vibeCodeAgentLastSyncAt = null;
    let vibeCodeAgentLastDetectedCount = null;

    const detachProcessHandlers = () => {
        if (sigintHandler) {
            process.off('SIGINT', sigintHandler);
            sigintHandler = null;
        }
        if (sigtermHandler) {
            process.off('SIGTERM', sigtermHandler);
            sigtermHandler = null;
        }
    };

    const attachProcessHandlers = (stopFn) => {
        sigintHandler = () => { void stopFn('SIGINT'); };
        sigtermHandler = () => { void stopFn('SIGTERM'); };
        process.on('SIGINT', sigintHandler);
        process.on('SIGTERM', sigtermHandler);
        process.on('unhandledRejection', (error) => {
            console.error('[Runner] unhandled rejection:', error);
        });
        process.on('uncaughtException', (error) => {
            console.error('[Runner] uncaught exception:', error);
        });
    };

    let configSyncTimer = null;

    const rebuildRdtaskQueue = () => {
        if (!poller) return;
        poller.rdtaskQueue = new RdtaskQueue({
            jobFolderPath: config.jobFolderPath,
            machineName: config.machineName,
            userRole: config.userRole,
            userId: getSessionUserId()
        });
    };

    const scheduleConfigRefresh = (delayMs = 20000) => {
        if (configSyncTimer) return;
        configSyncTimer = setTimeout(async () => {
            configSyncTimer = null;
            if (stopping || !started) return;
            const prevJobFolderPath = String(config.jobFolderPath || '');
            const prevUserRole = String(config.userRole || '');
            const synced = await syncRunnerConfigFromServer(api);
            if (synced) {
                const nextJobFolderPath = String(config.jobFolderPath || '');
                const nextUserRole = String(config.userRole || '');
                if (nextJobFolderPath !== prevJobFolderPath || nextUserRole !== prevUserRole) {
                    rebuildRdtaskQueue();
                    console.log(`[Runner] Config Changed: runner-workspace=${nextJobFolderPath || '-'} Role=${toTitleCase(nextUserRole || '-')}`);
                }
            } else {
                console.warn('[Runner] Periodic Config Refresh Failed; Keeping Current Local Runtime Config.');
            }
            scheduleConfigRefresh(30000);
        }, delayMs);
    };

    const runVibeCodeAgentSync = async (source = 'periodic') => {
        if (!started || stopping) return;
        if (vibeCodeAgentSyncInFlight) return;
        const userId = getSessionUserId();
        if (!userId) {
            if (source === 'startup') {
                console.log('[Runner] Skipping Vibe code-agent sync: user not signed in.');
            }
            return;
        }
        vibeCodeAgentSyncInFlight = true;
        try {
            const result = await syncInstalledVibeCodeAgents({
                apiClient: api,
                userId,
                onLog: (line) => console.log(line)
            });
            if (result?.skipped) {
                console.log(`[Runner] Vibe code-agent sync skipped: ${result.reason || 'unknown'}`);
            } else {
                vibeCodeAgentLastSyncAt = new Date().toISOString();
                vibeCodeAgentLastDetectedCount = Number(result?.detectedCount || 0);
            }
        } catch (error) {
            console.warn('[Runner] Vibe code-agent sync failed:', String(error?.message || error));
        } finally {
            vibeCodeAgentSyncInFlight = false;
        }
    };

    const startVibeCodeAgentSyncLoop = () => {
        if (vibeCodeAgentSyncTimer) clearInterval(vibeCodeAgentSyncTimer);
        void runVibeCodeAgentSync('startup');
        vibeCodeAgentSyncTimer = setInterval(() => {
            void runVibeCodeAgentSync('periodic');
        }, VIBE_CODE_AGENT_SCAN_INTERVAL_MS);
    };

    const getVibeCodeAgentSyncStatus = () => ({
        lastSyncAt: vibeCodeAgentLastSyncAt,
        lastDetectedCount: Number.isFinite(vibeCodeAgentLastDetectedCount)
            ? Number(vibeCodeAgentLastDetectedCount)
            : null,
        inFlight: vibeCodeAgentSyncInFlight,
        intervalMs: Number(VIBE_CODE_AGENT_SCAN_INTERVAL_MS || 0)
    });

    const start = async () => {
        if (started) return getStatus();
        logPath = await setupRunnerFileLogging();
        await acquireInstanceLock();
        api = new ApiClient();
        const synced = await syncRunnerConfigFromServer(api);
        heartbeat = new HeartbeatService(api);
        const execution = new ExecutionService();
        const artifactUploader = new ArtifactUploader(api);
        poller = new JobPoller({
            apiClient: api,
            heartbeatService: heartbeat,
            executionService: execution,
            artifactUploader,
            statusExtrasProvider: () => ({
                vibeCodeAgentSync: getVibeCodeAgentSyncStatus()
            })
        });

        console.log('[Runner] Starting Desktop Runner...');

        rebuildRdtaskQueue();
        if (!synced) {
            console.log('[Runner] Config Sync Pending — Will Retry After Sign-In Or Session Becomes Available');
        }
        scheduleConfigRefresh();

        try {
            const runner = await heartbeat.beat('online');
            if (runner?.id) {
                console.log(`[Runner] runnerAgentId=${runner.id}`);
            }
        } catch (error) {
            console.error('[Runner] Initial Heartbeat Failed, Daemon Will Keep Retrying:', error.message);
        }
        try {
            const pendingChains = scanPendingCommandChainCheckpoints(config.workspaceDir);
            if (pendingChains.length > 0) {
                console.log(
                    `[Runner] Pending command-chain checkpoints: ${pendingChains.length} `
                    + '(resume when DSPHERE_COMMAND_CHAIN_CHECKPOINT=1 and the same relay job runs)'
                );
                for (const row of pendingChains.slice(0, 5)) {
                    const ck = row.checkpoint || {};
                    console.log(
                        `[Runner]   task=${row.taskSegment} stepIndex=${ck.stepIndex}/${Math.max(0, Number(ck.totalSteps || 0) - 1)}`
                    );
                }
            }
        } catch {
            /* ignore checkpoint scan errors */
        }
        try {
            const pendingProgress = scanPendingTaskProgress(config.workspaceDir);
            if (pendingProgress.length > 0) {
                console.log(
                    `[Runner] Pending task-progress entries: ${pendingProgress.length}`
                );
                for (const row of pendingProgress.slice(0, 5)) {
                    const p = row.progress || {};
                    console.log(
                        `[Runner]   task=${row.taskSegment} stage=${p.stage || '?'} `
                        + `step=${p.stepIndex || 0}/${p.totalSteps || '?'} `
                        + `retries=${p.retryCount || 0} `
                        + `failure=${p.failureSnapshot ? 'yes' : 'no'}`
                    );
                }
            }
        } catch {
            /* ignore progress scan errors */
        }
        heartbeat.start();
        started = true;
        stopping = false;
        startVibeCodeAgentSyncLoop();
        pollerPromise = poller.start();
        attachProcessHandlers(stop);
        return getStatus();
    };

    const stop = async (signal = 'manual') => {
        if (!started || stopping) return getStatus();
        stopping = true;
        if (configSyncTimer) { clearTimeout(configSyncTimer); configSyncTimer = null; }
        if (vibeCodeAgentSyncTimer) { clearInterval(vibeCodeAgentSyncTimer); vibeCodeAgentSyncTimer = null; }
        console.log(`[Runner] ${toTitleCase(signal)} Received, Shutting Down...`);
        detachProcessHandlers();
        try {
            poller?.stop();
            heartbeat?.stop();
            try {
                await heartbeat?.beat('offline');
            } catch {
                // ignore shutdown heartbeat errors
            }
            if (pollerPromise) {
                await pollerPromise.catch((error) => {
                    console.error('[Runner] Poll Loop Terminated With Error:', error?.message || error);
                });
            }
            await releaseInstanceLock();
        } finally {
            started = false;
            stopping = false;
            pollerPromise = null;
            await closeRunnerFileLogging();
        }
        if (exitOnShutdown) {
            process.exit(0);
        }
        return getStatus();
    };

    const getStatus = () => ({
        started,
        stopping,
        logPath,
        runnerAgentId: heartbeat?.runnerAgentId || null,
        heartbeatStatus: heartbeat?.getStatus?.() || null,
        pollerStatus: poller?.getStatus?.() || null,
        vibeCodeAgentSync: getVibeCodeAgentSyncStatus(),
        config: {
            serverUrl: config.serverUrl,
            machineName: config.machineName,
            userRole: config.userRole,
            userId: getSessionUserId() || null,
            jobFolderPath: config.jobFolderPath || null
        }
    });

    return {
        start,
        stop,
        getStatus
    };
};

export const boot = async () => {
    const controller = createDesktopRunnerController({ exitOnShutdown: true });
    await controller.start();
    return controller;
};
