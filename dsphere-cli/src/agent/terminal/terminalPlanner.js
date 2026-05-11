import { WsClient } from '../../wsClient.js';
import { config } from '../../config.js';
import { normalizeTerminalPlanStep, parseCommandText } from './commandSchema.js';
import {
    buildTerminalPlannerPromptText,
    buildTerminalAnalysisGatePromptText
} from '../../automation/prompt/terminalPlannerPrompt.js';

const sanitize = (value) => String(value || '').trim();
const normalizeCategory = (value) => sanitize(value).toLowerCase();
const selectPreferredPlanModel = (models = []) => {
    const rows = Array.isArray(models) ? models : [];
    if (rows.length <= 0) return null;
    const hasPlanCategory = (row) => {
        const categories = Array.isArray(row?.categories)
            ? row.categories.map((item) => normalizeCategory(item)).filter(Boolean)
            : [];
        return categories.includes('plan');
    };
    return rows.find(hasPlanCategory) || rows[0];
};

const parseJsonObjectFromText = (value) => {
    const text = sanitize(value);
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch {
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start < 0 || end <= start) return null;
        try {
            return JSON.parse(text.slice(start, end + 1));
        } catch {
            return null;
        }
    }
};

const extractAiResponseText = (response = {}) => sanitize(
    response?.answer
    || response?.planningConversation
    || response?.aiAnswer
    || response?.aiPlan
);
const TERMINAL_PLAN_ROUTE = 'runner.cli.terminal.plan';
const DEFAULT_TIMEOUT_MS = Math.max(config.requestTimeoutMs, 120_000);

const normalizePlanDecision = (value, { workspaceDir = process.cwd() } = {}) => {
    const parsed = value && typeof value === 'object' ? value : {};
    const normalized = normalizeTerminalPlanStep(parsed, { workspaceDir });
    if (!normalized.done && !sanitize(normalized.command)) return null;
    return normalized;
};

const fingerprintFor = (command = '', args = []) => (
    [sanitize(command).toLowerCase(), ...(Array.isArray(args) ? args.map((item) => sanitize(item).toLowerCase()) : [])]
        .filter(Boolean)
        .join(' ')
);

const deterministicCandidatesForCoverage = (coverageRemaining = []) => {
    const rows = [];
    for (const item of Array.isArray(coverageRemaining) ? coverageRemaining : []) {
        if (item === 'git_status') {
            rows.push({
                coverage: item,
                command: 'git',
                args: ['status'],
                expectedResult: 'Git status output showing working tree state',
                baseScore: 1.0
            });
        }
        if (item === 'current_branch') {
            rows.push({
                coverage: item,
                command: 'git',
                args: ['branch', '--show-current'],
                expectedResult: 'Current branch name output',
                baseScore: 1.0
            });
        }
        if (item === 'print_working_directory') {
            rows.push({
                coverage: item,
                command: 'pwd',
                args: [],
                expectedResult: 'Current working directory path',
                baseScore: 1.0
            });
        }
        if (item === 'list_directory') {
            rows.push({
                coverage: item,
                command: 'ls',
                args: [],
                expectedResult: 'Directory listing output',
                baseScore: 1.0
            });
        }
        if (item === 'current_user') {
            rows.push({
                coverage: item,
                command: 'whoami',
                args: [],
                expectedResult: 'Current user name',
                baseScore: 1.0
            });
        }
        if (item === 'node_version') {
            rows.push({
                coverage: item,
                command: 'node',
                args: ['--version'],
                expectedResult: 'Node.js version output',
                baseScore: 1.0
            });
        }
        if (item === 'python_version') {
            rows.push({
                coverage: item,
                command: 'python',
                args: ['--version'],
                expectedResult: 'Python version output',
                baseScore: 1.0
            });
        }
    }
    return rows;
};

const rankDeterministicCandidates = ({
    candidates = [],
    history = [],
    lastCommandFingerprint = ''
} = {}) => {
    const rows = Array.isArray(candidates) ? candidates : [];
    const historyRows = Array.isArray(history) ? history : [];
    const lastFingerprint = sanitize(lastCommandFingerprint).toLowerCase();
    const scored = rows.map((candidate) => {
        const fingerprint = fingerprintFor(candidate.command, candidate.args);
        const previous = historyRows.filter((item) => fingerprintFor(item?.command, item?.args) === fingerprint);
        const successCount = previous.filter((item) => Boolean(item?.ok)).length;
        const failureCount = previous.filter((item) => item?.ok === false).length;
        const repeatedPenalty = fingerprint && fingerprint === lastFingerprint ? 0.25 : 0;
        const successPenalty = successCount > 0 ? 0.2 : 0;
        const failurePenalty = failureCount > 0 ? Math.min(0.4, failureCount * 0.15) : 0;
        const score = Number((candidate.baseScore - repeatedPenalty - successPenalty - failurePenalty).toFixed(3));
        return {
            ...candidate,
            score
        };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored;
};

export const planNextTerminalStep = async ({
    goal,
    history = [],
    workspaceDir = process.cwd(),
    onProgress,
    planningContext = {}
} = {}) => {
    const ws = new WsClient();
    try {
        let requestModelProvider = '';
        let requestModelName = '';
        try {
            const activeModelPayload = await ws.request('runner.aiModels.active.withSecrets', {}, Math.max(config.requestTimeoutMs, 45_000));
            const selected = selectPreferredPlanModel(Array.isArray(activeModelPayload?.models) ? activeModelPayload.models : []);
            requestModelProvider = sanitize(selected?.provider);
            requestModelName = sanitize(selected?.modelName);
        } catch {
            // ignore model discovery failures
        }
        const coverageRequired = Array.isArray(planningContext?.coverageRequired) ? planningContext.coverageRequired : [];
        const coverageRemaining = Array.isArray(planningContext?.coverageRemaining) ? planningContext.coverageRemaining : [];
        if (coverageRequired.length > 0 && coverageRemaining.length <= 0) {
            onProgress?.({
                type: 'terminal_ai_interaction',
                stage: 'planner_local_complete',
                status: 'ok',
                route: 'terminal.local.coverage',
                provider: 'local',
                model: 'coverage-check',
                responseText: 'All required goal outputs already satisfied from prior terminal steps.'
            });
            return normalizeTerminalPlanStep({ done: true, reason: 'coverage_complete' }, { workspaceDir });
        }
        const deterministicRanked = rankDeterministicCandidates({
            candidates: deterministicCandidatesForCoverage(coverageRemaining),
            history: Array.isArray(history) ? history.slice(-8) : [],
            lastCommandFingerprint: sanitize(planningContext?.lastCommandFingerprint || '')
        });
        const topDeterministic = deterministicRanked[0] || null;
        if (topDeterministic && Number(topDeterministic.score) >= 0.65) {
            onProgress?.({
                type: 'terminal_ai_interaction',
                stage: 'planner_deterministic_candidate',
                status: 'ok',
                route: 'terminal.local.deterministic_candidate',
                provider: 'local',
                model: 'deterministic-candidate-ranker',
                responseText: `Selected deterministic candidate: ${topDeterministic.command} ${topDeterministic.args.join(' ')} (score=${topDeterministic.score})`
            });
            return normalizeTerminalPlanStep({
                done: false,
                reason: `deterministic_candidate_${sanitize(topDeterministic.coverage)}`,
                command: topDeterministic.command,
                args: topDeterministic.args,
                cwd: workspaceDir,
                timeoutMs: 90_000,
                expectedResult: topDeterministic.expectedResult
            }, { workspaceDir });
        }
        const pickModel = (response = {}) => ({
            provider: sanitize(response?.aiWorker?.provider || response?.provider || requestModelProvider),
            model: sanitize(response?.aiWorker?.modelName || response?.modelName || requestModelName)
        });
        const promptText = buildTerminalPlannerPromptText({
            workspaceDir,
            goal,
            coverageRequired,
            coverageRemaining,
            planningContext,
            history
        });
        onProgress?.({
            type: 'terminal_ai_interaction',
            stage: 'planner_request',
            status: 'running',
            route: TERMINAL_PLAN_ROUTE,
            promptText,
            provider: requestModelProvider,
            model: requestModelName
        });
        const startedAt = Date.now();
        const response = await ws.request(TERMINAL_PLAN_ROUTE, {
            commandText: promptText,
            preferredCategory: 'plan',
            goal: sanitize(goal),
            history: Array.isArray(history) ? history.slice(-6) : [],
            coverageRemaining
        }, DEFAULT_TIMEOUT_MS);
        const elapsedMs = Math.max(0, Date.now() - startedAt);
        const plannerModel = pickModel(response);
        onProgress?.({
            type: 'terminal_ai_interaction',
            stage: 'planner_response',
            status: 'ok',
            route: TERMINAL_PLAN_ROUTE,
            elapsedMs,
            provider: plannerModel.provider,
            model: plannerModel.model,
            aiWorker: response?.aiWorker || null,
            providerName: plannerModel.provider,
            modelName: plannerModel.model,
            responseText: extractAiResponseText(response),
            suggestedCommands: Array.isArray(response?.suggestedCommands) ? response.suggestedCommands.slice(0, 3) : []
        });
        const parsed = parseJsonObjectFromText(extractAiResponseText(response));
        const normalizedDecision = normalizePlanDecision(parsed, { workspaceDir });
        if (normalizedDecision) {
            return normalizedDecision;
        }
        const suggested = Array.isArray(response?.suggestedCommands) ? response.suggestedCommands : [];
        const first = sanitize(suggested[0] || '');
        if (first && !Boolean(planningContext?.requireAnalysisGate)) {
            const fromText = parseCommandText(first);
            return normalizeTerminalPlanStep({
                done: false,
                reason: 'fallback_from_suggested_command',
                command: fromText.command,
                args: fromText.args,
                cwd: workspaceDir,
                timeoutMs: 90_000
            }, { workspaceDir });
        }
        if (Boolean(planningContext?.requireAnalysisGate) || !normalizedDecision) {
            const gatePrompt = buildTerminalAnalysisGatePromptText({
                workspaceDir,
                goal,
                coverageRemaining,
                history
            });
            onProgress?.({
                type: 'terminal_ai_interaction',
                stage: 'analysis_gate_request',
                status: 'running',
                route: TERMINAL_PLAN_ROUTE,
                promptText: gatePrompt,
                provider: requestModelProvider,
                model: requestModelName
            });
            const gateStartedAt = Date.now();
            const gateResponse = await ws.request(TERMINAL_PLAN_ROUTE, {
                commandText: gatePrompt,
                preferredCategory: 'plan',
                goal: sanitize(goal),
                history: Array.isArray(history) ? history.slice(-8) : [],
                coverageRemaining
            }, DEFAULT_TIMEOUT_MS);
            const gateElapsedMs = Math.max(0, Date.now() - gateStartedAt);
            const gateModel = pickModel(gateResponse);
            onProgress?.({
                type: 'terminal_ai_interaction',
                stage: 'analysis_gate_response',
                status: 'ok',
                route: TERMINAL_PLAN_ROUTE,
                elapsedMs: gateElapsedMs,
                provider: gateModel.provider,
                model: gateModel.model,
                aiWorker: gateResponse?.aiWorker || null,
                providerName: gateModel.provider,
                modelName: gateModel.model,
                responseText: extractAiResponseText(gateResponse),
                suggestedCommands: Array.isArray(gateResponse?.suggestedCommands) ? gateResponse.suggestedCommands.slice(0, 3) : []
            });
            const gateDecision = parseJsonObjectFromText(extractAiResponseText(gateResponse)) || {};
            if (Boolean(gateDecision?.done)) {
                return normalizeTerminalPlanStep({
                    done: true,
                    reason: sanitize(gateDecision?.reason || 'analysis_gate_done')
                }, { workspaceDir });
            }
            if (!Boolean(gateDecision?.needsFurtherAnalysis)) {
                const direct = normalizeTerminalPlanStep({
                    done: false,
                    reason: sanitize(gateDecision?.reason || 'analysis_gate_direct_command'),
                    command: sanitize(gateDecision?.command),
                    args: Array.isArray(gateDecision?.args) ? gateDecision.args : [],
                    cwd: sanitize(gateDecision?.cwd || workspaceDir),
                    timeoutMs: Number(gateDecision?.timeoutMs || 90_000),
                    expectedResult: sanitize(gateDecision?.expectedResult || '')
                }, { workspaceDir });
                if (sanitize(direct.command)) return direct;
            }
            const gateSuggested = Array.isArray(gateResponse?.suggestedCommands) ? gateResponse.suggestedCommands : [];
            const gateFirst = sanitize(gateSuggested[0] || '');
            if (gateFirst) {
                const fromText = parseCommandText(gateFirst);
                return normalizeTerminalPlanStep({
                    done: false,
                    reason: 'analysis_gate_fallback_from_suggested_command',
                    command: fromText.command,
                    args: fromText.args,
                    cwd: workspaceDir,
                    timeoutMs: 90_000
                }, { workspaceDir });
            }
        }
        if (first) {
            const fromText = parseCommandText(first);
            return normalizeTerminalPlanStep({
                done: false,
                reason: 'fallback_from_suggested_command',
                command: fromText.command,
                args: fromText.args,
                cwd: workspaceDir,
                timeoutMs: 90_000
            }, { workspaceDir });
        }
        return normalizeTerminalPlanStep({ done: true, reason: 'planner_no_command' }, { workspaceDir });
    } catch (error) {
        onProgress?.({
            type: 'terminal_ai_interaction',
            stage: 'planner_response',
            status: 'error',
            route: TERMINAL_PLAN_ROUTE,
            error: sanitize(error?.message || error)
        });
        throw error;
    } finally {
        try { ws.socket?.close(1000, 'terminal-plan-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
