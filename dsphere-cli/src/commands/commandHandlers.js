import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import {
    applyRemoteRunnerSettings,
    config,
    getCliMemoryWorkspaceId,
    resolveDefaultJobFolderPath,
    RUNNER_BASE_DIR,
    setRunnerJobFolderPath
} from '../config.js';
import { ApiClient } from '../apiClient.js';
import { RdtaskQueue } from '../queues/rdtask.js';
import { scanLocalProjectRules } from '../integration/ruleScanner.js';
import { scanInstalledVibeCodeAgents } from '../integration/vibeCodeAgentScanner.js';
import { createDesktopRunnerController } from '../main.js';
import { readSession, getSessionUserId, promptInput } from '../sessionStore.js';
import { WsClient } from '../wsClient.js';
import { applyCachedConfig, syncConfigFromServer } from '../core/runnerConfigSync.js';
import { lastSyncTimestamp } from '../core/configCache.js';
import { buildProductManualPrompt, resolveManualLocalProject } from '../queues/manualTask.js';
import {
    ensureLocalMemoryLayout,
    readLocalMemoryAck,
    readUnsyncedLocalMemoryEnvelopes,
    resolveWorkspaceMemoryDir
} from '../memory/localMemoryStore.js';
import { syncLocalMemoryAllPending } from '../memory/memorySyncClient.js';
import { createMemorySyncOnProgress } from '../memory/memorySyncProgress.js';
import { syncPendingAutomationTaskArchives } from '../memory/browserExtensionTaskArchive.js';
import { createOpsCommandHandlers } from './modules/ops/opsCommandHandlers.js';
import { createArchiveCommandHandlers } from './modules/ops/archiveCommandHandlers.js';
import { createRdtaskCommandHandlers } from './modules/workflows/rdtaskCommandHandlers.js';
import { createSkillsCommandHandlers } from './modules/skills/skillsCommandHandlers.js';
import { createManualCommandHandlers } from './modules/workflows/manualCommandHandlers.js';
import { createRunnerLifecycleHandlers } from './modules/ops/runnerLifecycleCommandHandlers.js';
import { printBanner, cmdHelp } from './modules/help/helpCommandHandlers.js';
import { createModelCommandHandlers } from './modules/admin/modelCommandHandlers.js';
import { createScanRulesCommandHandlers } from './modules/workflows/scanRulesCommandHandlers.js';
import {
    BOLD,
    DIM,
    ITALIC,
    UNDER,
    RESET,
    RED,
    GREEN,
    YELLOW,
    BLUE,
    MAGENTA,
    CYAN,
    WHITE,
    GRAY,
    BR_RED,
    BR_GREEN,
    BR_YELLOW,
    BR_BLUE,
    BR_MAGENTA,
    BR_CYAN,
    BG_GREEN,
    BG_RED,
    BG_YELLOW,
    BG_BLUE,
    BG_CYAN,
    BG_GRAY,
    W,
    S,
    c,
    tone,
    promptLabel,
    printInteractionCue,
    printSection,
    printKv,
    printJson,
    printSuccess,
    printWarn,
    printError,
    printInfo,
    printHint,
    printRole,
    printBody,
    printMeta,
    printDivider,
    renderConversationBlock,
    withLoading
} from './ui/console.js';

export {
    BOLD,
    DIM,
    RESET,
    RED,
    WHITE,
    GRAY,
    BR_RED,
    BR_GREEN,
    BR_YELLOW,
    BR_BLUE,
    BR_MAGENTA,
    BR_CYAN,
    BG_GREEN,
    BG_RED,
    BG_YELLOW,
    BG_BLUE,
    BG_CYAN,
    BG_GRAY,
    S,
    c,
    tone,
    promptLabel,
    printInteractionCue,
    printSection,
    printKv,
    printJson,
    printSuccess,
    printWarn,
    printError,
    printInfo,
    printHint,
    printRole,
    printBody,
    printMeta,
    printDivider,
    renderConversationBlock,
    withLoading
} from './ui/console.js';
const toTitleCase = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

const badge = (bg, text) => c(bg + BOLD + WHITE, ` ${text} `);
const formatModelCategories = (categories) => {
    const list = Array.isArray(categories)
        ? categories.map((item) => String(item || '').trim()).filter(Boolean)
        : [];
    if (list.length <= 0) return c(GRAY, '(none)');
    return list.map((item) => c(BR_BLUE, `[${item}]`)).join(` ${c(GRAY, S.bullet)} `);
};

const STATUS_COLORS = {
    queued: BR_YELLOW,
    claimed: BR_BLUE,
    completed: BR_GREEN,
    invalid: BR_RED,
    online: BR_GREEN,
    offline: GRAY,
    busy: BR_YELLOW,
    running: BR_GREEN,
    stopped: BR_RED,
    pending: BR_YELLOW,
};

const STATUS_ICONS = {
    queued: S.dot, claimed: S.arrow, completed: S.check, invalid: S.cross,
    online: S.dot, offline: S.dot, busy: S.dot,
    running: S.dot, stopped: S.cross, pending: S.dot,
};

const colorStatus = (status) => {
    const key = String(status || '').toLowerCase();
    const color = STATUS_COLORS[key] || WHITE;
    const icon = STATUS_ICONS[key] || '';
    return icon ? c(color, `${icon} ${status}`) : c(color, status);
};

const resolveJobFolderPath = () => {
    if (config.jobFolderPath) return config.jobFolderPath;
    return null;
};

const ensureSigninAndFetchRunnerConfigForStart = async ({ flags } = {}) => {
    if (!getSessionUserId()) {
        const message = 'User is not signed in. Please run `dsphere signin` first.';
        if (flags?.json) {
            printJson({ started: false, error: 'not_signed_in', message });
        } else {
            printError(message);
        }
        process.exit(1);
    }

    const ws = new WsClient();
    try {
        const { resolveRunnerHostOs } = await import('../core/resolveRunnerHostOs.js');
        const hostOs = resolveRunnerHostOs();
        const requestPayload = {
            userId: String(getSessionUserId()),
            hostOs
        };
        let remoteConfig = await ws.request('runner.config.get', requestPayload);

        const tryAutoProvision = async () => {
            const jobFolderPath = resolveDefaultJobFolderPath();
            remoteConfig = await ws.request('runner.config.upsert', {
                ...requestPayload,
                jobFolderPath,
                userRole: config.userRole || 'developer'
            });
            if (!flags?.json) {
                printHint(`No runner config found; auto-provisioned default runner-workspace: ${jobFolderPath}`);
            }
        };

        if (!remoteConfig || typeof remoteConfig !== 'object') {
            await tryAutoProvision();
        }
        if (!remoteConfig || typeof remoteConfig !== 'object') {
            throw new Error('Runner config is unavailable from server.');
        }
        let remoteJobFolderPath = String(remoteConfig?.jobFolderPath || '').trim();
        if (!remoteJobFolderPath) {
            await tryAutoProvision();
            remoteJobFolderPath = String(remoteConfig?.jobFolderPath || '').trim();
        }
        const remoteUserRole = String(remoteConfig?.userRole || '').trim().toLowerCase();
        if (!remoteJobFolderPath) {
            throw new Error('Runner config is missing runner-workspace path. Configure it in Technical Center -> Runner Config.');
        }
        setRunnerJobFolderPath(remoteJobFolderPath);
        if (remoteUserRole) {
            config.userRole = remoteUserRole;
        }
        applyRemoteRunnerSettings(remoteConfig?.settings || {});
        return true;
    } catch (error) {
        const message = String(error?.message || 'Failed to fetch runner config from server.');
        if (flags?.json) {
            printJson({ started: false, error: 'config_fetch_failed', message });
        } else {
            printError(message);
            printHint('Runner start requires signed-in user and server-side runner config.');
        }
        process.exit(1);
    } finally {
        try { ws.socket?.close(1000, 'sync-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};

const makeQueue = () => new RdtaskQueue({
    jobFolderPath: resolveJobFolderPath(),
    machineName: config.machineName,
    userRole: config.userRole,
    userId: getSessionUserId()
});

const parseFlags = (argv) => {
    const flags = {};
    const positional = [];
    let i = 0;
    while (i < argv.length) {
        const arg = argv[i];
        if (arg.startsWith('--')) {
            const key = arg.slice(2);
            const eqIndex = key.indexOf('=');
            if (eqIndex >= 0) {
                flags[key.slice(0, eqIndex)] = key.slice(eqIndex + 1);
            } else {
                const next = argv[i + 1];
                if (next && !next.startsWith('--')) {
                    flags[key] = next;
                    i++;
                } else {
                    flags[key] = true;
                }
            }
        } else {
            positional.push(arg);
        }
        i++;
    }
    return { flags, positional };
};

export const toBoolFlag = (value, defaultValue = false) => {
    if (value === undefined || value === null) return Boolean(defaultValue);
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    const raw = String(value).trim().toLowerCase();
    if (!raw) return Boolean(defaultValue);
    if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') return false;
    if (raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on') return true;
    return Boolean(defaultValue);
};

export const summarizeBrowserProgressEvent = (event = {}) => {
    const type = String(event?.type || '').trim().toLowerCase();
    const stage = String(event?.stage || '').trim();
    const url = String(event?.url || '').trim();
    const nextGoal = String(event?.nextGoal || event?.next_goal || '').trim();
    const actionType = String(event?.actionType || '').trim();
    const stepInstruction = String(event?.stepInstruction || '').trim();
    const message = String(event?.message || '').trim();
    const screenshotPath = String(event?.screenshotPath || '').trim();
    if (type === 'ai_interaction') {
        const parts = [
            stage ? `stage=${stage}` : '',
            url ? `url=${url}` : '',
            nextGoal ? `next=${nextGoal}` : ''
        ].filter(Boolean);
        const text = parts.join(' | ');
        if (text) return text.slice(0, 360);
    }
    if (type === 'step_start') {
        const parts = [
            actionType ? `action=${actionType}` : '',
            stepInstruction ? `step=${stepInstruction}` : '',
            screenshotPath ? `shot=${screenshotPath}` : '',
            message ? `msg=${message}` : ''
        ].filter(Boolean);
        const text = parts.join(' | ');
        if (text) return text.slice(0, 360);
    }
    return message || type || 'browser progress';
};

export const hostFromBrowserProgressEvent = (event = {}, goal = '') => {
    const tryParseHost = (value) => {
        const text = String(value || '').trim();
        if (!text) return '';
        try { return String(new URL(text).host || '').trim().toLowerCase(); } catch { return ''; }
    };
    return tryParseHost(event?.host) || tryParseHost(event?.url) || tryParseHost(goal) || null;
};

const resolveDisplayUser = () => {
    const session = readSession();
    const name = String(session?.name || '').trim();
    const email = String(session?.email || '').trim();
    if (name) return { value: name, source: 'name', session };
    if (email) return { value: email, source: 'email', session };
    if (getSessionUserId()) return { value: String(getSessionUserId()), source: 'userId', session };
    return { value: null, source: 'none', session };
};

export { cmdHelp, printBanner };

const modelHandlers = createModelCommandHandlers({
    config,
    WsClient,
    S,
    WHITE,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_YELLOW,
    BOLD,
    c,
    toTitleCase,
    resolveJobFolderPath,
    resolveDisplayUser,
    formatModelCategories,
    printJson,
    printSection,
    printKv,
    printWarn,
    withLoading,
    syncConfigFromServer
});

export const cmdConfig = modelHandlers.cmdConfig;
export const cmdAiModels = modelHandlers.cmdAiModels;

const opsHandlers = createOpsCommandHandlers({
    fs,
    path,
    config,
    RED,
    WHITE,
    GRAY,
    BR_GREEN,
    BR_YELLOW,
    BR_RED,
    BR_CYAN,
    c,
    printJson,
    printSection,
    printInfo,
    printKv,
    printError,
    printWarn,
    printSuccess,
    getCliMemoryWorkspaceId,
    syncPendingAutomationTaskArchives,
    ensureLocalMemoryLayout,
    readLocalMemoryAck,
    readUnsyncedLocalMemoryEnvelopes,
    resolveWorkspaceMemoryDir,
    syncLocalMemoryAllPending,
    createMemorySyncOnProgress
});

export const cmdAutomationTasksSync = opsHandlers.cmdAutomationTasksSync;
export const cmdMemoryHealth = opsHandlers.cmdMemoryHealth;

const runnerLifecycleHandlers = createRunnerLifecycleHandlers({
    fs,
    path,
    process,
    spawn,
    fileURLToPath,
    config,
    RUNNER_BASE_DIR,
    S,
    WHITE,
    GRAY,
    CYAN,
    YELLOW,
    BOLD,
    BR_CYAN,
    BR_GREEN,
    BR_YELLOW,
    c,
    colorStatus,
    printJson,
    printKv,
    printHint,
    printWarn,
    printError,
    printSuccess,
    printSection,
    withLoading,
    syncConfigFromServer,
    applyCachedConfig,
    lastSyncTimestamp,
    ensureSigninAndFetchRunnerConfigForStart,
    resolveJobFolderPath,
    resolveDisplayUser,
    toTitleCase,
    printBanner,
    createDesktopRunnerController
});

export const cmdStartForeground = runnerLifecycleHandlers.cmdStartForeground;
export const cmdStart = runnerLifecycleHandlers.cmdStart;
export const cmdStop = runnerLifecycleHandlers.cmdStop;
export const cmdPid = runnerLifecycleHandlers.cmdPid;
export const cmdStatus = runnerLifecycleHandlers.cmdStatus;

const rdtaskHandlers = createRdtaskCommandHandlers({
    process,
    config,
    ApiClient,
    STATUS_COLORS,
    S,
    WHITE,
    GRAY,
    BR_MAGENTA,
    BR_YELLOW,
    BR_CYAN,
    BR_GREEN,
    BR_RED,
    BOLD,
    c,
    colorStatus,
    printJson,
    printSection,
    printKv,
    printSuccess,
    printWarn,
    printError,
    printHint,
    withLoading,
    syncConfigFromServer,
    makeQueue,
    scanInstalledVibeCodeAgents
});

export const cmdRdtaskList = rdtaskHandlers.cmdRdtaskList;
export const cmdRdtaskCreate = rdtaskHandlers.cmdRdtaskCreate;
export const cmdRdtaskClaim = rdtaskHandlers.cmdRdtaskClaim;
export const cmdRdtaskMove = rdtaskHandlers.cmdRdtaskMove;
export const cmdRdtaskDelete = rdtaskHandlers.cmdRdtaskDelete;
export const cmdRdtaskUpdate = rdtaskHandlers.cmdRdtaskUpdate;
export const cmdRdtaskPrompt = rdtaskHandlers.cmdRdtaskPrompt;
export const cmdRdtaskCursor = rdtaskHandlers.cmdRdtaskCursor;

const manualHandlers = createManualCommandHandlers({
    fs,
    path,
    process,
    config,
    ApiClient,
    resolveManualLocalProject,
    buildProductManualPrompt,
    S,
    WHITE,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BOLD,
    c,
    colorStatus,
    printJson,
    printSection,
    printKv,
    printSuccess,
    printWarn,
    printError,
    printHint,
    withLoading,
    syncConfigFromServer,
    makeQueue
});

export const cmdManualQueue = manualHandlers.cmdManualQueue;
export const cmdManualInit = manualHandlers.cmdManualInit;
export const cmdManualStatus = manualHandlers.cmdManualStatus;
export const cmdManualUpload = manualHandlers.cmdManualUpload;

const scanRulesHandlers = createScanRulesCommandHandlers({
    path,
    process,
    scanLocalProjectRules,
    S,
    WHITE,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_YELLOW,
    BR_RED,
    BR_MAGENTA,
    BOLD,
    c,
    printJson,
    printSection,
    printKv,
    printError,
    withLoading
});

export const cmdScanRules = scanRulesHandlers.cmdScanRules;

const archiveHandlers = createArchiveCommandHandlers({
    fs,
    path,
    process,
    S,
    W,
    c,
    YELLOW,
    GRAY,
    WHITE,
    BR_CYAN,
    BR_GREEN,
    BR_MAGENTA,
    BOLD,
    printJson,
    printSection,
    printKv,
    printWarn,
    printError,
    promptInput
});

export const cmdArchives = archiveHandlers.cmdArchives;
export const cmdArchive = archiveHandlers.cmdArchive;
export const parseSkillIdFlag = archiveHandlers.parseSkillIdFlag;
export const promptSkillConfirmation = archiveHandlers.promptSkillConfirmation;

const skillsHandlers = createSkillsCommandHandlers({
    process,
    config,
    ws: new WsClient(),
    S,
    WHITE,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_YELLOW,
    BR_MAGENTA,
    BOLD,
    c,
    printJson,
    printSection,
    printKv,
    printSuccess,
    printWarn,
    printError,
    printHint,
    withLoading
});

export const cmdSkillsList = skillsHandlers.cmdSkillsList;
export const cmdSkillsSearch = skillsHandlers.cmdSkillsSearch;
export const cmdSkillsInstall = skillsHandlers.cmdSkillsInstall;
export const cmdSkillsUninstall = skillsHandlers.cmdSkillsUninstall;
export const cmdSkillsInfo = skillsHandlers.cmdSkillsInfo;
export const cmdSkillsMatch = skillsHandlers.cmdSkillsMatch;
export const cmdSkillsMy = skillsHandlers.cmdSkillsMy;