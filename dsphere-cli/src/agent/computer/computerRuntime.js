import fsPromises from 'fs/promises';
import path from 'path';
import { config } from '../../config.js';
import {
    probeExtensionBridgeResponding,
    extractFirstUrlFromGoal,
    runBrowserExtensionHandoffCli
} from '../../integration/extensionBridgeProbe.js';
import { WsClient } from '../../wsClient.js';
import { buildAutomationProfile } from '../../automation/taskClassifier.js';
import { queryLocalMemoryFallbackHints, queryServerMemoryHints } from '../../memory/memoryRetrievalClient.js';
import {
    loadInstalledApplicationsCatalog,
    refreshInstalledApplicationsCatalog,
    getInstalledApplicationsCatalogStatus,
    resolveApplicationTarget,
    launchResolvedApplication,
    normalizeAppToken
} from './computerCatalog.js';
import { createApplicationCandidateRequester } from './applicationCandidate.js';
import { createSnapshotTools } from './snapshot.js';
import { createMouseActionHandler } from './mouseHandler.js';
import { createKeyboardActionHandler } from './keyboardHandler.js';
import { createBrowserOperationHandler } from './browserHandler.js';
import { createComputerDecisionEngine } from './computerDecisionEngine.js';
import { createComputerPlatform } from './computerPlatformWindows.js';
import { createComputerSnapshotMemory } from './computerSnapshotMemory.js';

const COMPUTER_PROVIDER = 'computer-use';
const sanitize = (value) => String(value || '').trim();
export { refreshInstalledApplicationsCatalog, getInstalledApplicationsCatalogStatus, captureComputerSnapshot };

const ensureDir = async (targetPath) => {
    await fsPromises.mkdir(targetPath, { recursive: true });
};

const timestampToken = () => {
    const now = new Date();
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return [
        now.getFullYear(),
        pad(now.getMonth() + 1),
        pad(now.getDate()),
        '_',
        pad(now.getHours()),
        pad(now.getMinutes()),
        pad(now.getSeconds()),
        '_',
        pad(now.getMilliseconds(), 3)
    ].join('');
};

const appendLogLineSafe = async (logPath, line) => {
    try {
        await fsPromises.appendFile(logPath, `${sanitize(line)}\n`, 'utf8');
    } catch {
        // ignore log write failures
    }
};

const isOpenOnlyGoal = (goalText) => {
    const raw = sanitize(goalText).toLowerCase();
    if (!raw) return false;
    const hasOpenVerb = /\b(open|launch|start)\b/.test(raw);
    if (!hasOpenVerb) return false;
    // If goal asks for additional actions, it's not open-only.
    const hasFollowUpAction = /\b(type|click|input|write|press|scroll|search|navigate|fill|select|submit|send)\b/.test(raw)
        || /\band\b/.test(raw)
        || /\bthen\b/.test(raw)
        || /\bafter\b/.test(raw);
    return !hasFollowUpAction;
};

const parseJsonFromText = (value) => {
    const text = sanitize(value);
    if (!text) return null;
    const tryParse = (candidate) => {
        try {
            const parsed = JSON.parse(candidate);
            return parsed && typeof parsed === 'object' ? parsed : null;
        } catch {
            return null;
        }
    };
    try {
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (fenced?.[1]) {
            const parsedFence = tryParse(fenced[1].trim());
            if (parsedFence) return parsedFence;
        }
        // Scan balanced JSON objects so we can recover from surrounding prose.
        let start = -1;
        let depth = 0;
        let inString = false;
        let escaped = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (ch === '\\') {
                    escaped = true;
                } else if (ch === '"') {
                    inString = false;
                }
                continue;
            }
            if (ch === '"') {
                inString = true;
                continue;
            }
            if (ch === '{') {
                if (depth === 0) start = i;
                depth += 1;
                continue;
            }
            if (ch === '}') {
                if (depth > 0) depth -= 1;
                if (depth === 0 && start >= 0) {
                    const parsed = tryParse(text.slice(start, i + 1));
                    if (parsed) return parsed;
                    start = -1;
                }
            }
        }
        return null;
    }
};

const extractDecision = (payload = {}) => {
    const candidates = [
        payload?.decision,
        payload?.answer,
        payload?.aiAnswer,
        payload?.planningConversation,
        payload?.aiPlan
    ];
    for (const item of candidates) {
        const parsed = parseJsonFromText(item);
        if (parsed) return parsed;
    }
    return null;
};

const {
    psLiteral,
    runPowerShell,
    runAppleScript,
    runCommand,
    waitForWindow,
    focusApplicationWindow,
    verifyForegroundWindow,
    launchApplicationByName
} = createComputerPlatform({
    sanitize,
    parseJsonFromText,
    normalizeAppToken
});

const parsePromptActionCommand = (value) => {
    const raw = sanitize(value);
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (lower === 'done' || lower === '"done"' || lower === "'done'") {
        return { type: 'finish' };
    }
    const clickHit = lower.match(/^(click|double_click|right_click)\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/);
    if (clickHit) {
        const clickType = clickHit[1];
        return {
            type: clickType === 'double_click' ? 'mouse_click' : 'mouse_click',
            x: Number(clickHit[2]),
            y: Number(clickHit[3]),
            button: clickType === 'double_click' ? 'double' : (clickType === 'right_click' ? 'right' : 'left')
        };
    }
    const typeHit = raw.match(/^type\s*\(\s*["']?([\s\S]*?)["']?\s*\)$/i);
    if (typeHit) return { type: 'keyboard_text', text: String(typeHit[1] || '') };
    const pressHit = raw.match(/^press\s*\(\s*["']?([a-z0-9_+\- ]{1,80})["']?\s*\)$/i);
    if (pressHit) return { type: 'key_press', key: sanitize(pressHit[1]) };
    const scrollHit = raw.match(/^scroll\s*\(\s*["']?(up|down)["']?\s*\)$/i);
    if (scrollHit) return { type: 'mouse_scroll', direction: sanitize(scrollHit[1]).toLowerCase() };
    const waitHit = raw.match(/^wait\s*\(\s*([0-9]+(?:\.[0-9]+)?)\s*\)$/i);
    if (waitHit) return { type: 'wait', ms: Math.round(Number(waitHit[1]) * 1000) };
    return null;
};

const normalizeAction = (candidate = {}) => {
    if (typeof candidate === 'string') {
        const parsedFromString = parsePromptActionCommand(candidate);
        if (parsedFromString) return normalizeAction(parsedFromString);
    }
    const action = candidate && typeof candidate === 'object' ? candidate : {};
    const commandLike = sanitize(
        action.command
        || action.nextStep
        || action.next_step
        || action.nextAction
        || action.next_action
        || action.output
        || (typeof action.action === 'string' ? action.action : '')
    );
    const parsedFromCommand = parsePromptActionCommand(commandLike);
    const rawType = sanitize(action.type || action.actionType || action.kind || action.action || action.name).toLowerCase();
    const mappedType = ({
        click: 'mouse_click',
        double_click: 'mouse_click',
        right_click: 'mouse_click',
        type: 'keyboard_text',
        press: 'key_press',
        scroll: 'mouse_scroll',
        done: 'finish'
    })[rawType] || rawType;
    const allowed = new Set([
        'open_app', 'script',
        'mouse_move', 'mouse_click',
        'mouse_scroll',
        'keyboard_text', 'key_press',
        'wait', 'finish'
    ]);
    const type = allowed.has(mappedType)
        ? mappedType
        : (parsedFromCommand?.type && allowed.has(parsedFromCommand.type) ? parsedFromCommand.type : 'wait');
    const x = Number.isFinite(Number(action.x)) ? Number(action.x) : Number(parsedFromCommand?.x);
    const y = Number.isFinite(Number(action.y)) ? Number(action.y) : Number(parsedFromCommand?.y);
    const seconds = Number(action.seconds || action.waitSeconds || action.wait_seconds);
    const normalizedMs = Number.isFinite(seconds)
        ? Math.round(seconds * 1000)
        : Number(action.ms || parsedFromCommand?.ms);
    const normalizedButton = sanitize(action.button || parsedFromCommand?.button || '').toLowerCase();
    const normalizedDirection = sanitize(action.direction || action.scrollDirection || action.scroll_direction || parsedFromCommand?.direction || '').toLowerCase();
    return {
        type,
        app: sanitize(action.app || action.application || action.path),
        targetAppName: sanitize(action.targetAppName || action.target_app_name || action.target || action.app || action.application),
        expectedForegroundApp: sanitize(action.expectedForegroundApp || action.expected_foreground_app || action.targetAppName || action.app || action.application),
        args: sanitize(action.args || ''),
        cwd: sanitize(action.cwd || ''),
        script: String(action.script || action.command || ''),
        x,
        y,
        button: normalizedButton || (type === 'mouse_click' ? 'left' : ''),
        direction: normalizedDirection || 'down',
        text: String(action.text || parsedFromCommand?.text || ''),
        key: sanitize(action.key || parsedFromCommand?.key || ''),
        skipFocusCheck: Boolean(action.skipFocusCheck),
        ms: Math.max(100, Math.min(60_000, Number.isFinite(normalizedMs) ? normalizedMs : 1000)),
        summary: sanitize(action.summary || action.reason || '')
    };
};

const inferAppNameFromGoalText = (text) => {
    const raw = sanitize(text).toLowerCase();
    if (!raw) return '';
    const openHit = raw.match(/\b(?:open|launch|start)\s+([a-z0-9][a-z0-9 ._-]{1,40})\b/i);
    if (openHit?.[1]) return sanitize(openHit[1]).replace(/\s+(and|then)\b.*$/i, '').trim();
    return '';
};

const inferAppCandidateFromMemoryContext = ({ goal, memoryTaskText }) => {
    const fromGoal = inferAppNameFromGoalText(goal);
    const memoryText = sanitize(memoryTaskText);
    if (!memoryText) {
        return fromGoal
            ? {
                ok: true,
                appName: fromGoal,
                possiblePaths: [],
                keywords: [fromGoal],
                reason: 'goal_inferred',
                route: 'memory.local',
                promptText: '',
                aiResponseText: ''
            }
            : {
                ok: false,
                appName: '',
                possiblePaths: [],
                keywords: [],
                reason: 'memory_missing',
                route: 'memory.local',
                promptText: '',
                aiResponseText: ''
            };
    }
    const candidates = [];
    const openedLine = memoryText.match(/Application opened:\s*([^\n(]+?)\s+via/ig) || [];
    for (const line of openedLine) {
        const hit = String(line).match(/Application opened:\s*([^\n(]+?)\s+via/i);
        if (hit?.[1]) candidates.push(sanitize(hit[1]).replace(/\.exe$/i, ''));
    }
    const bootstrapLine = memoryText.match(/bootstrap_open\s+([^\s]+)\s+via/ig) || [];
    for (const line of bootstrapLine) {
        const hit = String(line).match(/bootstrap_open\s+([^\s]+)\s+via/i);
        if (hit?.[1]) candidates.push(sanitize(hit[1]).replace(/\.exe$/i, ''));
    }
    const appBootstrap = memoryText.match(/app-bootstrap app="([^"]+)"/ig) || [];
    for (const line of appBootstrap) {
        const hit = String(line).match(/app-bootstrap app="([^"]+)"/i);
        if (hit?.[1]) candidates.push(sanitize(hit[1]).replace(/\.exe$/i, ''));
    }
    const normalizedGoal = sanitize(fromGoal).toLowerCase();
    if (!normalizedGoal) {
        return {
            ok: false,
            appName: '',
            possiblePaths: [],
            keywords: [],
            reason: 'goal_no_open_target',
            route: 'memory.local',
            promptText: '',
            aiResponseText: ''
        };
    }
    const selected = candidates.find((name) => {
        const token = sanitize(name).toLowerCase();
        return token && (token.includes(normalizedGoal) || normalizedGoal.includes(token));
    }) || fromGoal;
    const appName = sanitize(selected);
    if (!appName) {
        return {
            ok: false,
            appName: '',
            possiblePaths: [],
            keywords: [],
            reason: 'memory_no_app_hint',
            route: 'memory.local',
            promptText: '',
            aiResponseText: ''
        };
    }
    return {
        ok: true,
        appName,
        possiblePaths: [],
        keywords: [appName],
        reason: candidates.length > 0 ? 'memory_hint_match' : 'goal_inferred',
        route: 'memory.local',
        promptText: '',
        aiResponseText: ''
    };
};

const selectPreferredComputerModel = (models = []) => {
    const rows = Array.isArray(models) ? models : [];
    const imageModels = rows.filter((item) => {
        const categories = Array.isArray(item?.categories)
            ? item.categories.map((v) => sanitize(v).toLowerCase()).filter(Boolean)
            : [];
        return categories.includes('image');
    });
    if (imageModels.length <= 0) return null;
    return imageModels[0];
};

const fetchComputerUseModel = async () => {
    const ws = new WsClient();
    try {
        const payload = await ws.request('runner.aiModels.active.withSecrets', {}, Math.max(config.requestTimeoutMs, 20_000));
        return selectPreferredComputerModel(Array.isArray(payload?.models) ? payload.models : []);
    } catch {
        return null;
    } finally {
        try { ws.socket?.close(1000, 'computer-ai-model-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};

const buildMemoryAwareTaskText = async ({ goal, workspaceId, automationProfile = null }) => {
    const safeGoal = sanitize(goal);
    const safeWorkspaceId = sanitize(workspaceId || config.workspaceDir || process.cwd());
    if (!safeGoal || !safeWorkspaceId) return { taskText: safeGoal, hintCount: 0 };
    let hintPayload = null;
    try {
        hintPayload = await queryServerMemoryHints({
            workspaceId: safeWorkspaceId,
            goal: safeGoal,
            commandName: 'computer',
            callerType: 'human_cli',
            automationProfile,
            limit: 8
        });
    } catch {
        hintPayload = null;
    }
    if (!hintPayload || !Array.isArray(hintPayload.hints) || hintPayload.hints.length <= 0) {
        hintPayload = await queryLocalMemoryFallbackHints({
            workspaceId: safeWorkspaceId,
            workspaceDir: config.workspaceDir,
            goal: safeGoal,
            limit: 8
        }).catch(() => null);
    }
    const hints = Array.isArray(hintPayload?.hints) ? hintPayload.hints : [];
    const summarized = hints.map((hint) => sanitize(hint?.summary)).filter(Boolean).slice(0, 6);
    if (summarized.length <= 0) return { taskText: safeGoal, hintCount: 0 };
    return {
        taskText: [
            `Task: ${safeGoal}`,
            automationProfile ? `Automation Profile: ${JSON.stringify(automationProfile.workflow || automationProfile)}` : '',
            '',
            'Historical memory hints (soft priors):',
            ...summarized.map((line, idx) => `${idx + 1}. ${line}`)
        ].join('\n'),
        hintCount: hints.length
    };
};

const computerDecisionEngine = createComputerDecisionEngine({
    fsPromises,
    WsClient,
    config,
    sanitize,
    normalizeAction,
    parseJsonFromText,
    extractDecision
});
const {
    requestStepDecision,
    buildDeterministicProfileDecision,
    inferGoalVerificationSpec,
    evaluateGoalCompletionForStep,
    defaults: goalCheckDefaults
} = computerDecisionEngine;

const requestApplicationCandidate = createApplicationCandidateRequester({
    WsClient,
    config,
    sanitize,
    parseJsonFromText,
    extractDecision,
    inferAppNameFromGoalText
});

const { captureActiveWindowScreenshot, captureComputerSnapshot } = createSnapshotTools({
    sanitize,
    parseJsonFromText,
    runPowerShell,
    psLiteral,
    ensureDir,
    focusApplicationWindow,
    waitForWindow,
    loadInstalledApplicationsCatalog,
    resolveApplicationTarget,
    launchResolvedApplication,
    runAppleScript,
    runCommand,
    config,
    timestampToken
});

const { executeMouseAction } = createMouseActionHandler({
    sanitize,
    parseJsonFromText,
    runPowerShell,
    psLiteral,
    focusApplicationWindow,
    verifyForegroundWindow
});

const { executeKeyboardAction } = createKeyboardActionHandler({
    sanitize,
    runPowerShell,
    psLiteral,
    focusApplicationWindow,
    verifyForegroundWindow
});

const computerSnapshotMemory = createComputerSnapshotMemory({
    fsPromises,
    normalizeAppToken
});
const browserOperationHandler = createBrowserOperationHandler({
    sanitize,
    normalizeAction
});

const executeComputerAction = async ({ action, appContext = null }) => {
    const safeType = sanitize(action?.type).toLowerCase();
    if (safeType === 'wait' || safeType === 'finish') {
        if (safeType === 'wait') await new Promise((resolve) => setTimeout(resolve, Math.max(100, Number(action?.ms) || 1000)));
        return { ok: true, outcome: safeType };
    }
    if (process.platform !== 'win32' && process.platform !== 'darwin') {
        return { ok: false, error: `computer local actions currently support Windows/macOS only (current=${sanitize(process.platform)})` };
    }
    if (safeType === 'open_app') {
        const app = sanitize(action?.targetAppName || action?.expectedForegroundApp || action?.app);
        if (!app) return { ok: false, error: 'open_app requires app' };
        const resolved = await resolveApplicationTarget({
            appName: app,
            possiblePaths: [],
            keywords: [app],
            catalog: Array.isArray(appContext?.catalog) ? appContext.catalog : []
        });
        let launched = null;
        if (resolved.ok) {
            launched = await launchResolvedApplication(resolved);
        } else {
            launched = await launchApplicationByName({ appName: app });
        }
        if (!launched.ok) return { ok: false, error: sanitize(launched.error || 'open_app_launch_failed') };
        const focused = await focusApplicationWindow({ expectedAppName: app });
        const waited = await waitForWindow({ expectedAppName: app, timeoutMs: 10_000 });
        const verified = waited.ok ? waited : await verifyForegroundWindow({ expectedAppName: app });
        if (!verified.ok && !focused.ok) {
            return { ok: false, error: `open_app_focus_failed: ${sanitize(verified.error || focused.error)}` };
        }
        return {
            ok: true,
            outcome: `open_app source=${sanitize(resolved?.source || process.platform)} command=${sanitize(resolved?.launchCommand || app)} pid=${String(verified.pid || focused.pid || '-')}`
        };
    }
    if (safeType === 'script') {
        const body = String(action?.script || '');
        if (!body.trim()) return { ok: false, error: 'script action requires script body' };
        const executed = await runPowerShell({ script: body, timeoutMs: 40_000 });
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'script_failed') };
        return { ok: true, outcome: sanitize(executed.stdout || 'script_ok').slice(0, 240) };
    }
    if (safeType === 'keyboard_text' || safeType === 'key_press') {
        return executeKeyboardAction({ action, appContext });
    }
    if (safeType === 'mouse_move' || safeType === 'mouse_click' || safeType === 'mouse_scroll') {
        return executeMouseAction({ action, appContext });
    }
    return { ok: false, error: `unsupported action: ${safeType}` };
};

export const runComputerAutomationGoal = async ({
    goal,
    automationProfile = null,
    onProgress,
    confirmStep,
    computerMaxSteps = 12,
    extensionHandoffCliFlags = null
}) => {
    const safeGoal = sanitize(goal);
    const effectiveAutomationProfile = automationProfile || buildAutomationProfile({ goal: safeGoal, commandName: 'computer' });
    const openOnlyGoal = isOpenOnlyGoal(safeGoal);
    const runDir = path.join(config.workspaceDir, 'automation', timestampToken());
    const logPath = path.join(runDir, 'execution.log');
    const resultPath = path.join(runDir, 'result.json');
    await ensureDir(runDir);
    await fsPromises.writeFile(logPath, '', 'utf8');
    await fsPromises.writeFile(resultPath, '', 'utf8');
    const startedAt = Date.now();
    const perfMetrics = {
        aiPlannerCalls: 0,
        aiGoalCheckCalls: 0,
        memoryReplayHits: 0,
        deterministicHits: 0,
        hardLocalFallbackHits: 0,
        fallbackWaitActions: 0,
        totalStepsExecuted: 0,
        routeCounts: {}
    };
    const incRoute = (route) => {
        const key = sanitize(route || 'unknown_route') || 'unknown_route';
        perfMetrics.routeCounts[key] = Number(perfMetrics.routeCounts[key] || 0) + 1;
    };
    const buildPerfMetrics = () => ({
        ...perfMetrics,
        elapsedMs: Math.max(0, Date.now() - startedAt)
    });
    if (!safeGoal) {
        const result = { ok: false, provider: COMPUTER_PROVIDER, finalError: 'goal is required', perfMetrics: buildPerfMetrics() };
        await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
        return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps } };
    }
    onProgress?.({
        type: 'task_classification',
        message: `Applying computer workflow profile: ${sanitize(effectiveAutomationProfile?.workflow?.profileId || '') || 'computer_default'}.`,
        automationProfile: effectiveAutomationProfile
    });

    const model = await fetchComputerUseModel();
    if (!model) {
        const result = {
            ok: false,
            provider: COMPUTER_PROVIDER,
            finalError: 'No active image-category AI model is configured for computer command step planning.',
            perfMetrics: buildPerfMetrics()
        };
        await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
        return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps } };
    }

    const screenshotsDir = path.join(runDir, 'computer-screenshots');
    await ensureDir(screenshotsDir);
    const memoryTask = await buildMemoryAwareTaskText({
        goal: safeGoal,
        workspaceId: config.workspaceDir,
        automationProfile: effectiveAutomationProfile
    });
    onProgress?.({ type: 'phase', message: Number(memoryTask?.hintCount || 0) > 0 ? `Loaded ${Number(memoryTask.hintCount)} memory hint(s) for computer command.` : 'Computer command started.' });
    const history = [];
    const appCatalog = await loadInstalledApplicationsCatalog({ onProgress });

    // Step 0 workflow: resolve target application (memory-first, then AI fallback).
    const runtimeScope = sanitize(effectiveAutomationProfile?.workflow?.runtimeScope).toLowerCase();
    const deterministicBrowserCandidate = browserOperationHandler.inferDeterministicBrowserCandidate({ goal: safeGoal });
    let appCandidate = (
        runtimeScope === 'browser' && deterministicBrowserCandidate.ok
            ? deterministicBrowserCandidate
            : inferAppCandidateFromMemoryContext({
                goal: safeGoal,
                memoryTaskText: sanitize(memoryTask?.taskText || '')
            })
    );
    if (!appCandidate.ok) {
        appCandidate = inferAppCandidateFromMemoryContext({
            goal: safeGoal,
            memoryTaskText: sanitize(memoryTask?.taskText || '')
        });
    }
    if (!appCandidate.ok) {
        appCandidate = await requestApplicationCandidate({ userGoal: safeGoal, model });
    }
    onProgress?.({
        type: 'ai_interaction',
        stage: 'app_candidate_extract',
        status: appCandidate.ok ? 'ok' : 'error',
        route: appCandidate.route || 'runner.cli.unknownCommand.plan',
        provider: sanitize(model?.provider),
        model: sanitize(model?.modelName),
        clientPrompt: sanitize(appCandidate.promptText || '').slice(0, 5000),
        aiResponse: sanitize(appCandidate.aiResponseText || '').slice(0, 5000),
        message: appCandidate.ok
            ? `${appCandidate.route === 'deterministic.browser_bootstrap' ? 'Deterministic selected target browser' : (appCandidate.route === 'memory.local' ? 'Memory selected target app' : 'AI selected target app')}: ${appCandidate.appName}`
            : 'No valid app candidate was found from memory or AI.'
    });
    let bootstrapAppContext = null;
    if (appCandidate.ok) {
        const appSearch = await resolveApplicationTarget({
            appName: appCandidate.appName,
            possiblePaths: appCandidate.possiblePaths,
            keywords: appCandidate.keywords,
            catalog: appCatalog.apps
        });
        if (appSearch.ok) {
            const launched = await launchResolvedApplication(appSearch);
            if (!launched.ok) {
                onProgress?.({
                    type: 'warning',
                    message: `Application launch failed for "${appCandidate.appName}": ${sanitize(launched.error)}`
                });
            }
            const focus = await focusApplicationWindow({ expectedAppName: appCandidate.appName });
            const verify = await waitForWindow({ expectedAppName: appCandidate.appName, timeoutMs: 10_000 });
            bootstrapAppContext = {
                appName: sanitize(appCandidate.appName),
                launchMethod: sanitize(appSearch.launchType),
                launchTarget: sanitize(appSearch.launchCommand),
                label: sanitize(appSearch.resolvedName),
                focusedProcessName: sanitize(verify.processName || focus.processName),
                focusedWindowTitle: sanitize(verify.windowTitle || focus.windowTitle),
                focusedPid: Number(verify.pid || focus.pid || 0),
                catalog: Array.isArray(appCatalog.apps) ? appCatalog.apps : []
            };
            await appendLogLineSafe(
                logPath,
                `app-bootstrap app="${appCandidate.appName}" ok=true method=${sanitize(bootstrapAppContext.launchMethod)} target=${sanitize(bootstrapAppContext.launchTarget)} source=${sanitize(appSearch.source)} confidence=${String(appSearch.confidence || 0)} focus_pid=${String(bootstrapAppContext.focusedPid || '-')} focus_proc=${sanitize(bootstrapAppContext.focusedProcessName || '')} focus_title=${sanitize(bootstrapAppContext.focusedWindowTitle || '')} error=`
            );
            history.push({
                step: 0,
                actionType: 'open_app',
                ok: true,
                outcome: `bootstrap_open ${sanitize(appSearch.resolvedName || appCandidate.appName)} via ${sanitize(appSearch.launchType)} pid=${String(bootstrapAppContext.focusedPid || '-')}`,
                error: '',
                screenshotPath: ''
            });
            onProgress?.({
                type: 'phase',
                message: `Application opened: ${sanitize(appSearch.resolvedName || appCandidate.appName)} via ${sanitize(appSearch.launchType)} ${bootstrapAppContext.focusedWindowTitle ? `(window="${bootstrapAppContext.focusedWindowTitle}")` : ''}`
            });
            if (openOnlyGoal) {
                const result = {
                    ok: true,
                    provider: COMPUTER_PROVIDER,
                    finalResult: {
                        summary: `Opened application "${sanitize(appSearch.resolvedName || appCandidate.appName)}" successfully.`,
                        items: []
                    },
                    history,
                    perfMetrics: buildPerfMetrics()
                };
                await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
                onProgress?.({ type: 'finish', summary: result.finalResult.summary });
                return {
                    ok: true,
                    exit: { code: 0, signal: null, timeout: false, elapsedMs: Date.now() - startedAt },
                    goal: safeGoal,
                    provider: COMPUTER_PROVIDER,
                    runDir,
                    planPath: '',
                    scriptPath: '',
                    resultPath,
                    logPath,
                    result,
                    options: { computerMaxSteps: Math.max(1, Math.min(30, Number(computerMaxSteps) || 12)) }
                };
            }
        } else {
            let fallbackOpened = false;
            if (process.platform === 'darwin') {
                const launchedByName = await launchApplicationByName({ appName: appCandidate.appName });
                if (launchedByName.ok) {
                    fallbackOpened = true;
                    const focus = await focusApplicationWindow({ expectedAppName: appCandidate.appName });
                    const verify = await waitForWindow({ expectedAppName: appCandidate.appName, timeoutMs: 10_000 });
                    bootstrapAppContext = {
                        appName: sanitize(appCandidate.appName),
                        launchMethod: 'open_app_name',
                        launchTarget: sanitize(appCandidate.appName),
                        label: sanitize(appCandidate.appName),
                        focusedProcessName: sanitize(verify.processName || focus.processName),
                        focusedWindowTitle: sanitize(verify.windowTitle || focus.windowTitle),
                        focusedPid: Number(verify.pid || focus.pid || 0),
                        catalog: Array.isArray(appCatalog.apps) ? appCatalog.apps : []
                    };
                    history.push({
                        step: 0,
                        actionType: 'open_app',
                        ok: true,
                        outcome: `bootstrap_open ${sanitize(appCandidate.appName)} via open_app_name pid=${String(bootstrapAppContext.focusedPid || '-')}`,
                        error: '',
                        screenshotPath: ''
                    });
                    onProgress?.({
                        type: 'phase',
                        message: `Application opened: ${sanitize(appCandidate.appName)} via open_app_name`
                    });
                    if (openOnlyGoal) {
                        const result = {
                            ok: true,
                            provider: COMPUTER_PROVIDER,
                            finalResult: {
                                summary: `Opened application "${sanitize(appCandidate.appName)}" successfully.`,
                                items: []
                            },
                            history,
                            perfMetrics: buildPerfMetrics()
                        };
                        await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
                        onProgress?.({ type: 'finish', summary: result.finalResult.summary });
                        return {
                            ok: true,
                            exit: { code: 0, signal: null, timeout: false, elapsedMs: Date.now() - startedAt },
                            goal: safeGoal,
                            provider: COMPUTER_PROVIDER,
                            runDir,
                            planPath: '',
                            scriptPath: '',
                            resultPath,
                            logPath,
                            result,
                            options: { computerMaxSteps: Math.max(1, Math.min(30, Number(computerMaxSteps) || 12)) }
                        };
                    }
                }
            }
            if (!fallbackOpened) {
                await appendLogLineSafe(
                    logPath,
                    `app-bootstrap app="${appCandidate.appName}" ok=false method= target= source= confidence=0 focus_pid=- focus_proc= focus_title= error=${sanitize(appSearch.error)}`
                );
                onProgress?.({
                    type: 'warning',
                    message: `Application match failed for "${appCandidate.appName}": ${sanitize(appSearch.error)}`
                });
            }
        }
    }

    let snapshotMemoryPlan = { ok: false, reason: 'not_loaded' };
    let snapshotMemoryPlanAttempted = false;
    const replayTailState = { continuationAttempts: 0 };
    const browserShortcutState = browserOperationHandler.buildBrowserShortcutState({
        goal: safeGoal,
        appContext: bootstrapAppContext,
        automationProfile: effectiveAutomationProfile,
        onProgress
    });

    const verificationSpec = inferGoalVerificationSpec({ goal: safeGoal, appContext: bootstrapAppContext });
    const nonCriticalGoalCheckDefault = verificationSpec?.kind === 'calculator_result' || verificationSpec?.kind === 'notepad_text'
        ? goalCheckDefaults.goalCheckEverySteps
        : Math.max(goalCheckDefaults.goalCheckEverySteps, 3);
    const goalCheckFrequencySteps = Math.max(
        1,
        Math.min(
            8,
            Number(process.env.DSPHERE_GOAL_CHECK_EVERY_STEPS || nonCriticalGoalCheckDefault) || nonCriticalGoalCheckDefault
        )
    );
    const goalCheckConfidenceThreshold = Math.max(
        0.1,
        Math.min(
            1,
            Number(process.env.DSPHERE_GOAL_CHECK_MIN_CONFIDENCE || goalCheckDefaults.goalCheckMinConfidence) || goalCheckDefaults.goalCheckMinConfidence
        )
    );
    const goalCheckRunState = {
        lastScreenshotCheckStep: 0,
        lastScreenshotCheck: null
    };
    const maxSteps = Math.max(1, Math.min(30, Number(computerMaxSteps) || 12));
    const disableExtensionHandoffRaw = String(process.env.DSPHERE_COMPUTER_BROWSER_DISABLE_EXTENSION_HANDOFF || '').trim().toLowerCase();
    const disableExtensionHandoff = disableExtensionHandoffRaw === '1' || disableExtensionHandoffRaw === 'true';
    if (
        !disableExtensionHandoff
        && runtimeScope === 'browser'
        && bootstrapAppContext?.appName
        && !openOnlyGoal
    ) {
        onProgress?.({
            type: 'phase',
            message: 'Checking whether the DSphere browser extension can take over this task...'
        });
        const probeTimeoutMs = Math.max(
            5000,
            Math.min(60_000, Number(process.env.DSPHERE_EXTENSION_BRIDGE_PROBE_TIMEOUT_MS) || 18_000)
        );
        const probePollMs = Math.max(
            200,
            Math.min(2000, Number(process.env.DSPHERE_EXTENSION_BRIDGE_PROBE_POLL_MS) || 500)
        );
        const probe = await probeExtensionBridgeResponding({
            timeoutMs: probeTimeoutMs,
            pollMs: probePollMs
        });
        if (probe.ok) {
            const tabUrl = extractFirstUrlFromGoal(safeGoal);
            const handoffGoal = [
                'The browser was already launched via computer automation.',
                `Target browser context: "${sanitize(bootstrapAppContext.appName)}".`,
                'Use the active browser tab (or a tab that matches this task). Do not launch a new browser.',
                `Complete this task: ${safeGoal}`
            ].join(' ');
            await appendLogLineSafe(
                logPath,
                'extension-handoff probe ok; delegating to browser-extension CLI'
            );
            onProgress?.({
                type: 'phase',
                message: 'Browser extension responded; handing off remaining work to the extension bridge.'
            });
            const exitCode = await runBrowserExtensionHandoffCli({
                goal: handoffGoal,
                tabUrl: tabUrl || undefined,
                cliFlags: extensionHandoffCliFlags && typeof extensionHandoffCliFlags === 'object'
                    ? extensionHandoffCliFlags
                    : {}
            });
            history.push({
                step: history.length,
                actionType: 'handoff_browser_extension',
                ok: exitCode === 0,
                outcome: `browser-extension subprocess exit=${exitCode}`,
                error: exitCode === 0 ? '' : `exit ${exitCode}`,
                screenshotPath: ''
            });
            if (exitCode === 0) {
                const result = {
                    ok: true,
                    provider: 'browser-extension-bridge',
                    finalResult: {
                        summary: 'Browser automation was completed via the DSphere browser extension after computer launch.',
                        items: []
                    },
                    history,
                    perfMetrics: buildPerfMetrics()
                };
                await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
                onProgress?.({ type: 'finish', summary: result.finalResult.summary });
                return {
                    ok: true,
                    exit: { code: 0, signal: null, timeout: false, elapsedMs: Date.now() - startedAt },
                    goal: safeGoal,
                    provider: 'browser-extension-bridge',
                    runDir,
                    planPath: '',
                    scriptPath: '',
                    resultPath,
                    logPath,
                    result,
                    options: { computerMaxSteps: maxSteps, handoff: 'browser-extension' }
                };
            }
            await appendLogLineSafe(
                logPath,
                `extension-handoff subprocess failed exit=${exitCode}; falling back to computer-use`
            );
            onProgress?.({
                type: 'warning',
                message: `Browser extension handoff failed (exit ${exitCode}); continuing with computer-use steps.`
            });
        } else {
            const errTail = probe.error ? `: ${sanitize(probe.error)}` : '';
            await appendLogLineSafe(
                logPath,
                `extension-handoff probe not ok reason=${sanitize(probe.reason || '')} error=${sanitize(probe.error || '')}`
            );
            onProgress?.({
                type: 'phase',
                message: `Extension bridge probe did not succeed (${sanitize(probe.reason || 'unknown')}${errTail}). Continuing with computer-use.`
            });
        }
    }

    for (let step = 1; step <= maxSteps; step++) {
        const screenshotPath = path.join(screenshotsDir, `step-${String(step).padStart(2, '0')}.png`);
        let shot = bootstrapAppContext?.appName
            ? await captureComputerSnapshot({
                appName: bootstrapAppContext.appName,
                outputPath: screenshotPath,
                allowLaunchOnFocusMiss: false,
                catalogApps: Array.isArray(bootstrapAppContext?.catalog) ? bootstrapAppContext.catalog : null,
                focusHintTokens: [
                    sanitize(bootstrapAppContext?.appName),
                    sanitize(bootstrapAppContext?.label),
                    sanitize(bootstrapAppContext?.focusedProcessName)
                ].filter(Boolean)
            })
            : await captureActiveWindowScreenshot({ screenshotPath });
        if (!shot.ok && bootstrapAppContext?.appName) {
            await appendLogLineSafe(
                logPath,
                `step=${step} snapshot_targeted_failed app="${bootstrapAppContext.appName}" error=${sanitize(shot.error)} fallback=active_window`
            );
            shot = await captureActiveWindowScreenshot({ screenshotPath });
        }
        if (!shot.ok) {
            const result = { ok: false, provider: COMPUTER_PROVIDER, finalError: `Window screenshot failed at step ${step}: ${shot.error}`, history, perfMetrics: buildPerfMetrics() };
            await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
            return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
        }
        if (!snapshotMemoryPlanAttempted && bootstrapAppContext?.appName) {
            snapshotMemoryPlanAttempted = true;
            snapshotMemoryPlan = await computerSnapshotMemory.loadBestPlan({
                workspaceId: config.workspaceDir,
                appName: bootstrapAppContext.appName,
                goal: safeGoal,
                minSimilarity: 0.4,
                targetSnapshot: {
                    width: Number(shot?.width || 0),
                    height: Number(shot?.height || 0)
                }
            }).catch(() => ({ ok: false, reason: 'memory_profile_load_failed' }));
            if (snapshotMemoryPlan?.ok && Array.isArray(snapshotMemoryPlan.actions) && snapshotMemoryPlan.actions.length > 0) {
                onProgress?.({
                    type: 'phase',
                    message: `Loaded snapshot memory profile for "${snapshotMemoryPlan.appName}" (${snapshotMemoryPlan.actions.length} step template, similarity=${Number(snapshotMemoryPlan.similarity || 0).toFixed(2)}, age=${Number(snapshotMemoryPlan.ageHours || 0).toFixed(1)}h, sizeMatch=${Number(snapshotMemoryPlan.sizeSimilarity || 0).toFixed(2)}).`
                });
            }
        }
        if (verificationSpec && history.length > 0) {
            const dynamicGoalCheckFrequency = (perfMetrics.memoryReplayHits + perfMetrics.deterministicHits) >= 2
                ? Math.max(goalCheckFrequencySteps, 4)
                : goalCheckFrequencySteps;
            const completion = await evaluateGoalCompletionForStep({
                verificationSpec,
                screenshotPath: shot.path,
                model,
                step,
                history,
                onProgress,
                runState: goalCheckRunState,
                forceScreenshotCheck: false,
                minConfidence: goalCheckConfidenceThreshold,
                frequencySteps: dynamicGoalCheckFrequency,
                perfMetrics
            });
            if (completion?.screenshotChecked) {
                perfMetrics.aiGoalCheckCalls += 1;
            }
            if (completion.complete) {
                const result = {
                    ok: true,
                    provider: COMPUTER_PROVIDER,
                    finalResult: {
                        summary: sanitize(completion.summary || 'Goal completion verified.'),
                        items: []
                    },
                    history,
                    perfMetrics: buildPerfMetrics()
                };
                await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
                onProgress?.({
                    type: 'phase',
                    message: `Goal completion verified by ${completion.source === 'screenshot' ? 'screenshot check' : 'result signals'} (confidence=${String(Number(completion.confidence || 0).toFixed(2))}).`
                });
                return { ok: true, exit: { code: 0, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
            }
        }

        const replayAction = snapshotMemoryPlan?.ok
            ? normalizeAction(snapshotMemoryPlan.actions?.[step - 1] || {})
            : null;
        const browserShortcutDecision = browserOperationHandler.nextBrowserShortcutDecision({
            state: browserShortcutState,
            step,
            screenshotPath: shot.path,
            onProgress
        });
        const shortcutModeActive = Boolean(browserShortcutState?.enabled);
        const memoryReplayDecision = (!shortcutModeActive && !browserShortcutDecision && replayAction?.type)
            ? {
                ok: true,
                route: 'memory.snapshot_profile',
                decision: {
                    done: false,
                    summary: sanitize(
                        replayAction.summary
                        || replayAction.fieldHint
                        || `Replay ${replayAction.type} from snapshot memory profile.`
                    ),
                    nextGoal: sanitize(replayAction.fieldHint || replayAction.summary || ''),
                    action: replayAction
                },
                aiModel: {
                    provider: 'local',
                    modelName: 'snapshot-memory-profile'
                },
                promptText: '',
                aiResponseText: ''
            }
            : null;
        const replayProfileLength = Array.isArray(snapshotMemoryPlan?.actions) ? snapshotMemoryPlan.actions.length : 0;
        const replayExhausted = Boolean(snapshotMemoryPlan?.ok) && replayProfileLength > 0 && step > replayProfileLength;
        const enableReplayTail = String(process.env.DSPHERE_COMPUTER_ENABLE_PROFILE_TAIL_CONTINUATION || 'true').trim().toLowerCase() !== 'false';
        let memoryTailDecision = null;
        if (!shortcutModeActive && !memoryReplayDecision && enableReplayTail && replayExhausted) {
            if (!verificationSpec) {
                memoryTailDecision = {
                    ok: true,
                    route: 'memory.snapshot_profile_tail',
                    decision: {
                        done: true,
                        summary: 'Snapshot memory profile exhausted; finishing without extra planner round-trip.',
                        nextGoal: '',
                        action: normalizeAction({ type: 'finish', summary: 'Snapshot profile exhausted; finish.' })
                    },
                    aiModel: { provider: 'local', modelName: 'snapshot-memory-tail' },
                    promptText: '',
                    aiResponseText: ''
                };
            } else if (replayTailState.continuationAttempts < 2) {
                replayTailState.continuationAttempts += 1;
                memoryTailDecision = {
                    ok: true,
                    route: 'memory.snapshot_profile_tail',
                    decision: {
                        done: false,
                        summary: `Snapshot profile exhausted; local continuation wait (${replayTailState.continuationAttempts}/2).`,
                        nextGoal: '',
                        action: normalizeAction({
                            type: 'wait',
                            ms: 300,
                            summary: 'Snapshot profile local continuation wait.'
                        })
                    },
                    aiModel: { provider: 'local', modelName: 'snapshot-memory-tail' },
                    promptText: '',
                    aiResponseText: ''
                };
            }
        }
        if (memoryReplayDecision) {
            perfMetrics.memoryReplayHits += 1;
            incRoute('memory.snapshot_profile');
            onProgress?.({
                type: 'ai_interaction',
                stage: 'computer_step_plan_response',
                status: 'ok',
                route: 'memory.snapshot_profile',
                step,
                provider: 'local',
                model: 'snapshot-memory-profile',
                screenshotPath: shot.path,
                clientPrompt: '',
                aiResponse: '',
                message: sanitize(memoryReplayDecision.decision?.summary || 'Snapshot memory replay selected current step.')
            });
        }
        const deterministic = (memoryReplayDecision || memoryTailDecision || browserShortcutDecision) ? null : buildDeterministicProfileDecision({
            goal: safeGoal,
            appContext: bootstrapAppContext,
            history,
            automationProfile: effectiveAutomationProfile
        });
        if (deterministic) {
            perfMetrics.deterministicHits += 1;
            incRoute('deterministic.profile');
            onProgress?.({
                type: 'ai_interaction',
                stage: 'computer_step_plan_response',
                status: 'ok',
                route: 'deterministic.profile',
                step,
                provider: 'local',
                model: 'deterministic-profile',
                screenshotPath: shot.path,
                clientPrompt: '',
                aiResponse: '',
                message: sanitize(deterministic.decision?.summary || 'Deterministic step selected.')
            });
        }
        if (memoryTailDecision) {
            incRoute('memory.snapshot_profile_tail');
        }
        const requiresPlanner = !memoryReplayDecision && !memoryTailDecision && !browserShortcutDecision && !deterministic;
        if (requiresPlanner) {
            perfMetrics.aiPlannerCalls += 1;
        }
        const decided = memoryReplayDecision || memoryTailDecision || browserShortcutDecision || deterministic || await requestStepDecision({
            taskText: [
                sanitize(memoryTask?.taskText) || safeGoal,
                bootstrapAppContext
                    ? `\nBootstrapOpenedApp: ${bootstrapAppContext.appName} (${bootstrapAppContext.label || bootstrapAppContext.launchTarget})`
                    : ''
            ].join(''),
            screenshotPath: shot.path,
            model,
            history,
            onAiProgress: onProgress,
            step,
            perfMetrics,
            automationProfile: effectiveAutomationProfile
        });
        if (sanitize(decided?.route)) {
            incRoute(decided.route);
        }
        if (sanitize(decided?.route) === 'hard.local_fallback') {
            perfMetrics.hardLocalFallbackHits += 1;
        }
        if (!new Set(['deterministic.profile', 'memory.snapshot_profile', 'deterministic.browser_shortcut']).has(sanitize(decided?.route))) {
            onProgress?.({
                type: 'ai_interaction',
                stage: 'computer_step_plan_response',
                status: decided.ok ? 'ok' : 'error',
                route: decided.route || 'runner.cli.unknownCommand.plan',
                step,
                provider: sanitize(decided?.aiModel?.provider || model?.provider),
                model: sanitize(decided?.aiModel?.modelName || model?.modelName),
                screenshotPath: shot.path,
                clientPrompt: '',
                aiResponse: sanitize(decided?.aiResponseText || '').slice(0, 5000),
                message: decided.ok
                    ? `AI planned computer step ${step}.`
                    : `AI planning failed at step ${step}: ${sanitize(decided.error)}`
            });
        }
        if (!decided.ok) {
            const result = { ok: false, provider: COMPUTER_PROVIDER, finalError: `AI decision failed at step ${step}: ${decided.error}`, history, perfMetrics: buildPerfMetrics() };
            await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
            return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
        }

        let action = normalizeAction(decided.decision?.action || {});
        if (
            bootstrapAppContext
            && action.type === 'open_app'
            && normalizeAppToken(action.targetAppName || action.expectedForegroundApp || action.app) === normalizeAppToken(bootstrapAppContext.appName)
        ) {
            action = normalizeAction({
                type: 'wait',
                ms: 300,
                summary: `App "${bootstrapAppContext.appName}" already opened in bootstrap; continuing.`
            });
        }
        if (
            sanitize(action?.type).toLowerCase() === 'wait'
            && /fallback|non-json/i.test(sanitize(action?.summary))
        ) {
            perfMetrics.fallbackWaitActions += 1;
        }
        if (decided.decision?.done || action.type === 'finish') {
            if (verificationSpec) {
                const completion = await evaluateGoalCompletionForStep({
                    verificationSpec,
                    screenshotPath: shot.path,
                    model,
                    step,
                    history,
                    onProgress,
                    runState: goalCheckRunState,
                    forceScreenshotCheck: true,
                    minConfidence: goalCheckConfidenceThreshold,
                    frequencySteps: goalCheckFrequencySteps,
                    perfMetrics
                });
                if (completion?.screenshotChecked) {
                    perfMetrics.aiGoalCheckCalls += 1;
                }
                if (!completion.complete) {
                    onProgress?.({
                        type: 'warning',
                        message: 'Planner marked task done, but goal verification did not confirm completion. Continuing.'
                    });
                    continue;
                }
                const result = {
                    ok: true,
                    provider: COMPUTER_PROVIDER,
                    finalResult: {
                        summary: sanitize(completion.summary || decided.decision?.summary || 'Goal completion verified.'),
                        items: []
                    },
                    history,
                    perfMetrics: buildPerfMetrics()
                };
                await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
                onProgress?.({
                    type: 'phase',
                    message: `Goal completion verified by ${completion.source === 'screenshot' ? 'screenshot check' : 'result signals'} (confidence=${String(Number(completion.confidence || 0).toFixed(2))}).`
                });
                return { ok: true, exit: { code: 0, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
            }
            if (sanitize(decided?.route) === 'hard.local_fallback') {
                const fallbackReason = sanitize(decided.decision?.summary || 'Hard local fallback triggered without completion verification.');
                const result = {
                    ok: false,
                    provider: COMPUTER_PROVIDER,
                    finalError: fallbackReason,
                    history,
                    perfMetrics: buildPerfMetrics()
                };
                await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
                return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
            }
            const result = {
                ok: true,
                provider: COMPUTER_PROVIDER,
                finalResult: { summary: sanitize(decided.decision?.summary || 'computer command completed.'), items: [] },
                history,
                perfMetrics: buildPerfMetrics()
            };
            await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
            return { ok: true, exit: { code: 0, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
        }

        onProgress?.({ type: 'step_start', step, actionType: action.type, message: action.summary || `${action.type} requested by AI`, screenshotPath: shot.path, stepInstruction: sanitize(decided.decision?.nextGoal || decided.decision?.summary) });
        let confirmed = true;
        if (typeof confirmStep === 'function') {
            confirmed = await Promise.resolve(confirmStep({ step, action, screenshotPath: shot.path, summary: sanitize(decided.decision?.summary) })).catch(() => false);
        }
        if (!confirmed) {
            const result = { ok: false, provider: COMPUTER_PROVIDER, finalError: `User rejected step ${step} action.`, history, perfMetrics: buildPerfMetrics() };
            await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
            onProgress?.({ type: 'step_blocked', step, message: 'Step rejected by user confirmation.' });
            return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
        }

        const executed = await executeComputerAction({ action, appContext: bootstrapAppContext });
        perfMetrics.totalStepsExecuted += 1;
        await appendLogLineSafe(logPath, `step=${step} action=${action.type} ok=${executed.ok} outcome=${sanitize(executed.outcome || executed.error)}`);
        history.push({
            step,
            actionType: action.type,
            ok: Boolean(executed.ok),
            outcome: sanitize(executed.outcome),
            error: sanitize(executed.error),
            summary: sanitize(action?.summary),
            key: sanitize(action?.key),
            text: String(action?.text || ''),
            x: Number.isFinite(Number(action?.x)) ? Number(action.x) : null,
            y: Number.isFinite(Number(action?.y)) ? Number(action.y) : null,
            button: sanitize(action?.button),
            direction: sanitize(action?.direction),
            snapshotWidth: Math.max(0, Number(shot?.width || 0)),
            snapshotHeight: Math.max(0, Number(shot?.height || 0)),
            appName: sanitize(bootstrapAppContext?.appName || shot?.appName || ''),
            screenshotPath: shot.path
        });
        if (!executed.ok) {
            if (sanitize(decided?.route) === 'deterministic.browser_shortcut') {
                browserOperationHandler.markBrowserShortcutFailure(browserShortcutState);
                onProgress?.({
                    type: 'warning',
                    step,
                    message: `Browser shortcut failed (${sanitize(executed.error || 'unknown_error')}); falling back to AI planner.`
                });
                continue;
            }
            onProgress?.({ type: 'step_error', step, actionType: action.type, message: sanitize(executed.error || 'action failed') });
            const result = { ok: false, provider: COMPUTER_PROVIDER, finalError: `Step ${step} failed: ${sanitize(executed.error || 'action failed')}`, history, perfMetrics: buildPerfMetrics() };
            await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
            return { ok: false, exit: { code: 1, signal: null, timeout: false, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
        }
        const memoryWrite = await computerSnapshotMemory.recordStepSnapshot({
            workspaceId: config.workspaceDir,
            appName: sanitize(bootstrapAppContext?.appName || shot?.appName || ''),
            goal: safeGoal,
            step,
            action,
            screenshot: {
                width: Number(shot?.width || 0),
                height: Number(shot?.height || 0),
                path: shot.path
            },
            outcome: sanitize(executed.outcome || ''),
            stepInstruction: sanitize(decided?.decision?.nextGoal || decided?.decision?.summary || action?.summary || '')
        }).catch(() => ({ ok: false, reason: 'memory_write_failed' }));
        if (memoryWrite?.ok) {
            onProgress?.({
                type: 'memory_profile_update',
                step,
                appName: sanitize(memoryWrite?.appName),
                goal: safeGoal,
                imageSize: `${Math.max(0, Number(memoryWrite?.snapshot?.width || 0))}x${Math.max(0, Number(memoryWrite?.snapshot?.height || 0))}`,
                coordinates: {
                    x: Number.isFinite(Number(action?.x)) ? Number(action?.x) : null,
                    y: Number.isFinite(Number(action?.y)) ? Number(action?.y) : null
                },
                actionType: sanitize(action?.type),
                fieldHint: sanitize(decided?.decision?.nextGoal || decided?.decision?.summary || action?.summary || '')
            });
        }
        onProgress?.({ type: 'step_done', step, actionType: action.type, outcome: sanitize(executed.outcome || 'ok') });
    }

    const result = { ok: false, provider: COMPUTER_PROVIDER, finalError: `Reached max steps (${maxSteps}) before completion.`, history, perfMetrics: buildPerfMetrics() };
    await fsPromises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8');
    return { ok: false, exit: { code: 1, signal: null, timeout: true, elapsedMs: Date.now() - startedAt }, goal: safeGoal, provider: COMPUTER_PROVIDER, runDir, planPath: '', scriptPath: '', resultPath, logPath, result, options: { computerMaxSteps: maxSteps } };
};
