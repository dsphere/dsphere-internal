import { WsClient } from '../../wsClient.js';
import { requestThroughDoorkeeperIfEnabled } from '../../agentDoorkeeper/wsInvoke.js';
import fs from 'fs/promises';
import path from 'path';
import {
    buildBrowserPlannerJsonConversionPromptText,
    buildBrowserPlannerPrefixPromptText,
    buildBrowserTargetResolverPromptText
} from '../../automation/prompt/agenticBrowserPlannerPrompt.js';

export const createPlannerTools = ({
    ACTION_CONTRACT,
    DEFAULT_START_URL,
    assertNavigationAllowed,
    clampInt,
    inferSearchQueryFromGoal,
    inferStartUrl,
    inferStartUrlFromPlanSeed,
    normalizeString,
    safeJsonParse,
    sanitizeUrlCandidate,
    wrapUntrustedContent,
    emitAiInteraction = () => {}
}) => {
    const emitAi = (payload = {}) => {
        try { emitAiInteraction(payload); } catch { /* ignore */ }
    };
    const synthesizeDecisionFromText = ({ text, goal, provider }) => {
        const raw = normalizeString(text);
        if (!raw) return null;
        const lower = raw.toLowerCase();
        const actions = [];
        const url = inferStartUrlFromPlanSeed(raw);
        if (url) actions.push({ actionType: 'navigate', url });
        const query = inferSearchQueryFromGoal(goal);
        const wantsSearch = /search|搜索|query|查找|检索/.test(lower);
        const wantsExtract = /extract|抓取|提取|结果|rows|列表/.test(lower);
        if (query && wantsSearch) actions.push({ actionType: 'search', query, provider: provider || 'google' });
        if (wantsExtract) actions.push({ actionType: 'extract', kind: 'searchResults', limit: 10, query });
        if (actions.length <= 0) return null;
        return { done: false, summary: 'synthesized from plan text', actions: actions.slice(0, 3) };
    };

    const buildFallbackDecision = ({ goal, iteration, planSeed, searchProvider }) => {
        const seedUrl = inferStartUrlFromPlanSeed(planSeed);
        const startUrl = seedUrl || inferStartUrl({ goal });
        const query = inferSearchQueryFromGoal(goal);
        if (iteration === 0 && startUrl !== DEFAULT_START_URL) {
            return { done: false, summary: 'fallback navigate', actions: [{ actionType: 'navigate', url: startUrl }] };
        }
        if (query && iteration <= 1) {
            return { done: false, summary: 'fallback search', actions: [{ actionType: 'search', query, provider: searchProvider }] };
        }
        return { done: iteration >= 5, summary: 'fallback wait', actions: [{ actionType: 'wait', ms: 700 }] };
    };

    const extractDecisionJson = (value) => {
        const text = normalizeString(value);
        if (!text) return null;
        const direct = safeJsonParse(text, null);
        if (direct && typeof direct === 'object') return direct;
        const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (fenced?.[1]) {
            const parsed = safeJsonParse(fenced[1], null);
            if (parsed && typeof parsed === 'object') return parsed;
        }
        const firstObj = text.match(/\{[\s\S]*\}/);
        if (firstObj?.[0]) {
            const parsed = safeJsonParse(firstObj[0], null);
            if (parsed && typeof parsed === 'object') return parsed;
        }
        return null;
    };

    const extractFirstHttpUrl = (value) => {
        const text = normalizeString(value);
        if (!text) return '';
        const hit = text.match(/https?:\/\/[^\s，。,"')\]]+/i);
        return sanitizeUrlCandidate(hit?.[0] || '');
    };

    const resolveTargetUrlFromResponse = (response) => {
        const direct = extractDecisionJson(
            response?.decision
            || response?.answer
            || response?.aiAnswer
            || response?.aiPlan
            || response?.planningConversation
        );
        const candidates = [
            sanitizeUrlCandidate(direct?.url || direct?.targetUrl || direct?.website || direct?.site),
            extractFirstHttpUrl(response?.answer),
            extractFirstHttpUrl(response?.aiAnswer),
            extractFirstHttpUrl(response?.aiPlan),
            extractFirstHttpUrl(response?.planningConversation)
        ].filter(Boolean);
        for (const candidate of candidates) {
            try {
                assertNavigationAllowed(candidate);
                return candidate;
            } catch {
                // try next candidate
            }
        }
        return '';
    };

    const requestTargetAddressDecision = async ({ goal, planSeed, timeoutMs }) => {
        const ws = new WsClient();
        const prompt = buildBrowserTargetResolverPromptText({ goal, planSeed });
        try {
            let response = null;
            try {
                const startedAt = Date.now();
                response = await requestThroughDoorkeeperIfEnabled(
                    ws,
                    'runner.cli.browser.plan',
                    { goal, commandText: prompt },
                    timeoutMs
                );
                emitAi({
                    stage: 'target_url_resolver',
                    route: 'runner.cli.browser.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt
                });
            } catch {
                const startedAt = Date.now();
                response = await requestThroughDoorkeeperIfEnabled(
                    ws,
                    'runner.cli.unknownCommand.plan',
                    { commandText: prompt, preferredCategory: 'plan' },
                    timeoutMs
                );
                emitAi({
                    stage: 'target_url_resolver',
                    route: 'runner.cli.unknownCommand.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt
                });
            }
            const resolved = resolveTargetUrlFromResponse(response);
            if (resolved) return { url: resolved, response };
            return { url: DEFAULT_START_URL, response };
        } finally {
            try { ws.socket?.close(1000, 'target-url-resolver-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    };

    const normalizeAction = (action) => {
        if (!action || typeof action !== 'object') return null;
        const actionType = normalizeString(action.actionType || action.type || action.kind).toLowerCase();
        if (!actionType) return null;
        if (!ACTION_CONTRACT.map((item) => item.toLowerCase()).includes(actionType)) return null;
        return {
            actionType,
            selector: normalizeString(action.selector),
            ref: normalizeString(action.ref),
            intent: normalizeString(action.intent),
            evidence: normalizeString(action.evidence),
            expected: normalizeString(action.expected),
            confidence: Math.max(0, Math.min(1, Number(action.confidence) || 0)),
            kind: normalizeString(action.kind),
            provider: normalizeString(action.provider),
            limit: clampInt(action.limit, 10, 1, 30),
            text: String(action.text ?? ''),
            key: normalizeString(action.key),
            url: normalizeString(action.url),
            query: normalizeString(action.query),
            ms: clampInt(action.ms, 800, 50, 30000),
            clearFirst: Boolean(action.clearFirst),
            submit: Boolean(action.submit)
        };
    };

    const buildPlannerPrompt = ({ goal, iteration, observation, history, context, planSeed, planStepInstruction = '', memoryHints = null }) => {
        const compactHistory = history.slice(-8).map((item) => ({
            step: item.step,
            actionType: item.actionType,
            ok: item.ok,
            outcome: item.outcome,
            error: item.error
        }));
        const payload = {
            role: 'agentic-browser-planner',
            goal,
            iteration,
            constraints: {
                maxActionsPerStep: 3,
                allowedActions: ACTION_CONTRACT,
                failFast: Boolean(context.failFast)
            },
            observation: {
                url: observation.url,
                title: observation.title,
                textSnippet: wrapUntrustedContent(normalizeString(observation.textSnippet).slice(0, 1200)),
                refs: Array.isArray(observation.refs) ? observation.refs.slice(0, 40) : []
            },
            history: compactHistory,
            seedPlan: normalizeString(planSeed).slice(0, 2400),
            currentPlanStepInstruction: normalizeString(planStepInstruction).slice(0, 1000),
            memoryHints: memoryHints || undefined,
            outputSpec: {
                done: 'boolean',
                needObservation: 'boolean',
                summary: 'string',
                planSteps: [{
                    stepNumber: 'number',
                    stepInstruction: 'string'
                }],
                actions: [{
                    actionType: ACTION_CONTRACT.join('|'),
                    intent: 'search_input|search_submit|modal_close|result_item|none',
                    selector: 'string?',
                    ref: 'string?',
                    text: 'string?',
                    key: 'string?',
                    url: 'string?',
                    query: 'string?',
                    ms: 'number?',
                    kind: 'string?',
                    limit: 'number?',
                    evidence: 'string?',
                    expected: 'string?',
                    confidence: 'number?'
                }]
            }
        };
        return buildBrowserPlannerPrefixPromptText({ payload });
    };

    const requestPlanDecision = async ({ goal, prompt, timeoutMs, screenshotPath = '', multimodalModel = null }) => {
        const ws = new WsClient();
        const buildImageInput = async () => {
            const shotPath = normalizeString(screenshotPath);
            if (!shotPath) return null;
            try {
                const dataBase64 = (await fs.readFile(shotPath)).toString('base64');
                if (!dataBase64) return null;
                const ext = path.extname(shotPath).toLowerCase();
                const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
                return { mimeType, dataBase64 };
            } catch {
                return null;
            }
        };
        const requestWithFallback = async () => {
            const imageInput = await buildImageInput();
            const basePayload = {
                goal,
                commandText: prompt,
                preferredCategory: imageInput ? 'image' : 'plan',
                preferredProvider: normalizeString(multimodalModel?.provider),
                preferredModelName: normalizeString(multimodalModel?.modelName),
                imageInput: imageInput || undefined
            };
            try {
                const startedAt = Date.now();
                const response = await requestThroughDoorkeeperIfEnabled(
                    ws,
                    'runner.cli.browser.plan',
                    basePayload,
                    timeoutMs
                );
                emitAi({
                    stage: 'planner_decision',
                    route: 'runner.cli.browser.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt,
                    multimodal: Boolean(imageInput),
                    model: normalizeString(multimodalModel?.modelName),
                    provider: normalizeString(multimodalModel?.provider)
                });
                return response;
            } catch {
                const startedAt = Date.now();
                const response = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                    commandText: prompt,
                    preferredCategory: imageInput ? 'image' : 'plan',
                    preferredProvider: normalizeString(multimodalModel?.provider),
                    preferredModelName: normalizeString(multimodalModel?.modelName),
                    imageInput: imageInput || undefined
                }, timeoutMs);
                emitAi({
                    stage: 'planner_decision',
                    route: 'runner.cli.unknownCommand.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt,
                    multimodal: Boolean(imageInput),
                    model: normalizeString(multimodalModel?.modelName),
                    provider: normalizeString(multimodalModel?.provider)
                });
                return response;
            }
        };
        try {
            const response = await requestWithFallback();
            let decision = extractDecisionJson(
                response?.decision
                || response?.aiPlan
                || response?.planningConversation
                || response?.answer
                || response?.aiAnswer
            );
            if (!decision) {
                const planText = normalizeString(
                    response?.aiPlan
                    || response?.planningConversation
                    || response?.answer
                    || response?.aiAnswer
                );
                if (planText) {
                    try {
                        const normalizePrompt = buildBrowserPlannerJsonConversionPromptText({
                            goal,
                            planText
                        });
                        const converted = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                            commandText: normalizePrompt,
                            preferredCategory: 'coding'
                        }, timeoutMs);
                        emitAi({
                            stage: 'planner_json_conversion',
                            route: 'runner.cli.unknownCommand.plan',
                            status: 'ok'
                        });
                        decision = extractDecisionJson(
                            converted?.decision
                            || converted?.answer
                            || converted?.planningConversation
                            || converted?.aiPlan
                            || converted?.aiAnswer
                        );
                    } catch {
                        // ignore conversion failure
                    }
                }
            }
            return { response, decision, plannerUnavailable: false };
        } catch (error) {
            emitAi({
                stage: 'planner_decision',
                route: 'runner.cli.browser.plan',
                status: 'error',
                error: normalizeString(error?.message || error)
            });
            return {
                response: null,
                decision: null,
                plannerUnavailable: true,
                plannerError: normalizeString(error?.message || error)
            };
        } finally {
            try { ws.socket?.close(1000, 'agentic-planning-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    };

    return {
        buildFallbackDecision,
        buildPlannerPrompt,
        extractDecisionJson,
        normalizeAction,
        requestPlanDecision,
        requestTargetAddressDecision,
        synthesizeDecisionFromText
    };
};
