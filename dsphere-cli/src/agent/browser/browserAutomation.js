import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import { config } from '../../config.js';
import { WsClient } from '../../wsClient.js';
import { buildAutomationProfile } from '../../automation/taskClassifier.js';

const sanitizeGoal = (value) => String(value || '').trim();
const safeJsonParse = (value, fallback = null) => {
    try { return JSON.parse(String(value || '')); } catch { return fallback; }
};
const shouldExportCsvFromGoal = (goal) => /csv|表格|导出|export/i.test(String(goal || ''));
const parseMaxRowsFromGoal = (goal, fallback = 10) => {
    const text = String(goal || '');
    const cn = text.match(/最大(?:数据)?行数(?:为|:)?\s*(\d{1,3})\s*行?/i);
    if (cn?.[1]) return Math.max(1, Math.min(500, Number(cn[1]) || fallback));
    const en = text.match(/max(?:imum)?\s*(?:rows?|items?)\s*(?:=|:)?\s*(\d{1,3})/i);
    if (en?.[1]) return Math.max(1, Math.min(500, Number(en[1]) || fallback));
    return fallback;
};

const countMatches = (text, regex) => {
    const matches = String(text || '').match(regex);
    return matches ? matches.length : 0;
};

const repairPotentialMojibake = (input) => {
    const raw = String(input || '');
    if (!raw) return raw;
    const rawCjk = countMatches(raw, /[\u3400-\u9FFF]/g);
    const rawMojibakeHints = countMatches(raw, /[ÃÂâæð]/g);
    if (rawCjk > 0 && rawMojibakeHints <= 0) return raw;

    const repaired = Buffer.from(raw, 'latin1').toString('utf8');
    const repairedCjk = countMatches(repaired, /[\u3400-\u9FFF]/g);
    const repairedMojibakeHints = countMatches(repaired, /[ÃÂâæð]/g);

    if (repairedCjk > rawCjk || (repairedMojibakeHints < rawMojibakeHints && repaired.trim())) {
        return repaired;
    }
    return raw;
};

const decodeGoalBase64 = (value) => {
    const raw = sanitizeGoal(value);
    if (!raw) return '';
    try {
        return sanitizeGoal(Buffer.from(raw, 'base64').toString('utf8'));
    } catch {
        return '';
    }
};

const decodeGoalUtf8 = (value) => {
    const raw = sanitizeGoal(value);
    if (!raw) return '';
    const repaired = sanitizeGoal(repairPotentialMojibake(raw));
    if (/%[0-9A-Fa-f]{2}/.test(repaired)) {
        try {
            return sanitizeGoal(decodeURIComponent(repaired));
        } catch {
            // ignore malformed URI and keep repaired text
        }
    }
    return repaired;
};

const readGoalFromFilePath = (value) => {
    const rawPath = sanitizeGoal(value);
    if (!rawPath) return '';
    const candidatePaths = [
        rawPath,
        path.resolve(process.cwd(), rawPath)
    ];
    for (const candidatePath of candidatePaths) {
        try {
            if (!fs.existsSync(candidatePath)) continue;
            const fileText = fs.readFileSync(candidatePath, 'utf8');
            const normalized = sanitizeGoal(repairPotentialMojibake(fileText));
            if (normalized) return normalized;
        } catch {
            // try next candidate path
        }
    }
    return '';
};

const isLikelyUnreadableGoal = (value) => {
    const text = sanitizeGoal(value);
    if (!text) return true;
    if (text.includes('\uFFFD')) return true;
    const hasCjk = /[\u3400-\u9FFF]/.test(text);
    const hasAsciiWord = /[A-Za-z0-9]{2,}/.test(text);
    if (!hasCjk && !hasAsciiWord && text.length <= 2) return true;
    return false;
};

const extractGoalFromArgv = (argv) => {
    if (!Array.isArray(argv) || argv.length === 0) return '';
    const candidates = new Set(['--goal', '--task', '--prompt']);
    for (let i = 0; i < argv.length; i++) {
        const token = String(argv[i] || '');
        for (const key of candidates) {
            if (token === key) {
                const segments = [];
                for (let j = i + 1; j < argv.length; j++) {
                    const part = String(argv[j] || '');
                    if (part.startsWith('--')) break;
                    segments.push(part);
                }
                return sanitizeGoal(segments.join(' '));
            }
            const eqPrefix = `${key}=`;
            if (token.startsWith(eqPrefix)) {
                return sanitizeGoal(token.slice(eqPrefix.length));
            }
        }
    }
    return '';
};

const extractGoalUtf8FromArgv = (argv) => {
    if (!Array.isArray(argv) || argv.length === 0) return '';
    const candidates = new Set(['--goal-utf8', '--goalUtf8']);
    for (let i = 0; i < argv.length; i++) {
        const token = String(argv[i] || '');
        for (const key of candidates) {
            if (token === key) {
                const segments = [];
                for (let j = i + 1; j < argv.length; j++) {
                    const part = String(argv[j] || '');
                    if (part.startsWith('--')) break;
                    segments.push(part);
                }
                return decodeGoalUtf8(segments.join(' '));
            }
            const eqPrefix = `${key}=`;
            if (token.startsWith(eqPrefix)) {
                return decodeGoalUtf8(token.slice(eqPrefix.length));
            }
        }
    }
    return '';
};

const extractGoalFilePathFromArgv = (argv) => {
    if (!Array.isArray(argv) || argv.length === 0) return '';
    const candidates = new Set(['--goal-file', '--goalFile']);
    for (let i = 0; i < argv.length; i++) {
        const token = String(argv[i] || '');
        for (const key of candidates) {
            if (token === key) {
                const next = String(argv[i + 1] || '');
                return sanitizeGoal(next);
            }
            const eqPrefix = `${key}=`;
            if (token.startsWith(eqPrefix)) {
                return sanitizeGoal(token.slice(eqPrefix.length));
            }
        }
    }
    return '';
};

const pickBestGoal = (candidates) => {
    const normalized = (Array.isArray(candidates) ? candidates : [])
        .map((item) => sanitizeGoal(repairPotentialMojibake(item)))
        .filter(Boolean);
    if (normalized.length <= 0) return '';
    const scored = normalized.map((text) => {
        const unreadable = isLikelyUnreadableGoal(text);
        const cjkCount = countMatches(text, /[\u3400-\u9FFF]/g);
        const replacementPenalty = text.includes('\uFFFD') ? 60 : 0;
        const mojibakePenalty = countMatches(text, /[ÃÂâæð]/g) * 10;
        const lengthScore = Math.min(text.length, 80);
        const cjkScore = cjkCount * 4;
        const readabilityScore = unreadable ? -100 : 40;
        const score = readabilityScore + lengthScore + cjkScore - replacementPenalty - mojibakePenalty;
        return { text, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.text || normalized[0] || '';
};

const parseNumberedPlanSteps = (rawText = '') => {
    const text = sanitizeGoal(rawText).replace(/\r/g, '\n');
    if (!text) return [];
    const matches = [...text.matchAll(/(?:^|[,\n])\s*(\d{1,2})\.\s+/g)];
    if (matches.length <= 0) return [];
    const out = [];
    for (let i = 0; i < matches.length; i++) {
        const start = (matches[i].index || 0) + matches[i][0].length;
        const end = i + 1 < matches.length ? (matches[i + 1].index || text.length) : text.length;
        const segment = sanitizeGoal(text.slice(start, end)).replace(/^[,;，。]+|[,;，。]+$/g, '');
        if (!segment) continue;
        out.push({
            stepNumber: out.length + 1,
            stepInstruction: segment
        });
    }
    return out.slice(0, 30);
};

const normalizePlanSteps = (candidate, fallbackPlanText = '') => {
    const fromText = (text) => parseNumberedPlanSteps(text);
    let value = candidate;
    if (typeof value === 'string') {
        const parsed = safeJsonParse(value, null);
        if (Array.isArray(parsed)) value = parsed;
    }
    if (!Array.isArray(value)) return fromText(fallbackPlanText);
    const normalized = [];
    for (const row of value) {
        if (!row || typeof row !== 'object') continue;
        const stepInstruction = sanitizeGoal(
            row.stepInstruction
            || row.instruction
            || row.text
            || row.step
        );
        if (!stepInstruction) continue;
        const stepNumberRaw = Number(row.stepNumber ?? row.number ?? row.index);
        const stepNumber = Number.isFinite(stepNumberRaw) && stepNumberRaw > 0
            ? Math.floor(stepNumberRaw)
            : (normalized.length + 1);
        normalized.push({ stepNumber, stepInstruction });
        if (normalized.length >= 30) break;
    }
    if (normalized.length <= 0) return fromText(fallbackPlanText);
    return normalized;
};

const emitAiInteraction = (onProgress, payload = {}) => {
    if (typeof onProgress !== 'function') return;
    try {
        onProgress({
            type: 'ai_interaction',
            at: new Date().toISOString(),
            ...payload
        });
    } catch {
        // ignore progress callback failures
    }
};

export const resolveAutomationGoal = ({ flags, positional, argv }) => {
    const fromGoalFileFlag = readGoalFromFilePath(flags?.['goal-file'] || flags?.goalFile);
    const fromGoalFileArgv = readGoalFromFilePath(extractGoalFilePathFromArgv(argv));
    const fromB64 = decodeGoalBase64(
        flags?.['goal-b64']
        || flags?.goalB64
        || flags?.['goal-base64']
        || flags?.goalBase64
    );
    const fromUtf8Flag = decodeGoalUtf8(flags?.['goal-utf8'] || flags?.goalUtf8);
    const fromUtf8Argv = extractGoalUtf8FromArgv(argv);
    const fromFlag = sanitizeGoal(flags?.goal || flags?.task || flags?.prompt);
    const fromArgv = extractGoalFromArgv(argv);
    const fromPositional = Array.isArray(positional) ? positional.join(' ') : '';
    return pickBestGoal([fromGoalFileFlag, fromGoalFileArgv, fromUtf8Flag, fromUtf8Argv, fromB64, fromFlag, fromArgv, fromPositional]);
};

export const requestAiPlan = async (goal, { onProgress, automationProfile = null } = {}) => {
    const ws = new WsClient();
    const planningTimeoutMs = Math.max(config.requestTimeoutMs, 120_000);
    const planningPrompt = {
        commandText: [
            'Build browser automation plan for this user goal.',
            'Return strict JSON with keys: answer, reasoning, planningConversation, planSteps, suggestedCommands.',
            'planSteps MUST be an array of objects: [{"stepNumber":number,"stepInstruction":string}].',
            automationProfile ? `Automation profile: ${JSON.stringify(automationProfile)}` : '',
            `Goal: ${goal}`
        ].filter(Boolean).join('\n'),
        automationProfile: automationProfile || undefined
    };
    const requestWithRetry = async (action, payload) => {
        let lastError = null;
        for (let i = 0; i < 2; i++) {
            try {
                const startedAt = Date.now();
                const response = await ws.request(action, payload, planningTimeoutMs);
                const aiWorker = response?.aiWorker && typeof response.aiWorker === 'object' ? response.aiWorker : {};
                emitAiInteraction(onProgress, {
                    stage: 'initial_plan',
                    route: action,
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt,
                    provider: String(aiWorker.provider || '').trim(),
                    model: String(aiWorker.modelName || aiWorker.model || '').trim()
                });
                return response;
            } catch (error) {
                lastError = error;
                emitAiInteraction(onProgress, {
                    stage: 'initial_plan',
                    route: action,
                    status: 'error',
                    error: String(error?.message || error)
                });
            }
        }
        throw lastError || new Error(`Request failed for action: ${action}`);
    };
    try {
        let result = null;
        let usedFallback = false;
        let firstError = null;
        try {
            result = await requestWithRetry('runner.cli.browser.plan', { goal });
            const hasPrimaryPlan = String(result?.aiPlan || result?.aiAnswer || '').trim();
            if (!hasPrimaryPlan) {
                usedFallback = true;
                result = await requestWithRetry('runner.cli.unknownCommand.plan', {
                    ...planningPrompt,
                    preferredCategory: 'plan'
                });
            }
        } catch (error) {
            firstError = error;
            usedFallback = true;
            result = await requestWithRetry('runner.cli.unknownCommand.plan', {
                ...planningPrompt,
                preferredCategory: 'plan'
            });
        }
        const parsed = usedFallback
            ? {
                aiAnswer: String(result?.answer || '').trim(),
                aiReasoning: String(result?.reasoning || '').trim(),
                aiPlan: String(result?.planningConversation || '').trim(),
                aiPlanSteps: normalizePlanSteps(result?.planSteps, String(result?.planningConversation || '')),
                suggestedCommands: Array.isArray(result?.suggestedCommands) ? result.suggestedCommands : []
            }
            : {
                aiAnswer: String(result?.aiAnswer || '').trim(),
                aiReasoning: String(result?.aiReasoning || '').trim(),
                aiPlan: String(result?.aiPlan || '').trim(),
                aiPlanSteps: normalizePlanSteps(result?.aiPlanSteps || result?.planSteps, String(result?.aiPlan || '')),
                suggestedCommands: Array.isArray(result?.suggestedCommands) ? result.suggestedCommands : []
            };
        if (!parsed.aiPlan && parsed.aiPlanSteps.length > 0) {
            parsed.aiPlan = parsed.aiPlanSteps
                .map((item) => `${item.stepNumber}. ${item.stepInstruction}`)
                .join('\n');
        }
        if (!parsed.aiAnswer && !parsed.aiPlan) {
            throw new Error('Active AI model returned an empty planning response.');
        }
        if (usedFallback) {
            parsed.aiReasoning = [
                String(parsed.aiReasoning || '').trim(),
                firstError ? `(Fallback used because browser plan endpoint failed: ${String(firstError?.message || firstError)})` : ''
            ].filter(Boolean).join(' ');
        }
        return parsed;
    } catch (error) {
        return {
            aiAnswer: '',
            aiReasoning: `Planner unavailable; using local fallback mode. (${String(error?.message || error)})`,
            aiPlan: [
                'LOCAL_NO_PLANNER_FALLBACK',
                '1) Navigate to inferred target website if available.',
                '2) Try in-site search from goal query.',
                '3) Extract top results from current page.'
            ].join('\n'),
            aiPlanSteps: [
                { stepNumber: 1, stepInstruction: 'Navigate to inferred target website if available.' },
                { stepNumber: 2, stepInstruction: 'Try in-site search from goal query.' },
                { stepNumber: 3, stepInstruction: 'Extract top results from current page.' }
            ],
            suggestedCommands: []
        };
    } finally {
        try { ws.socket?.close(1000, 'automation-plan-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};

export const buildPlanPayload = ({ goal, aiPlanData }) => {
    return {
        formatVersion: 1,
        goal: String(goal || '').trim(),
        generatedAt: new Date().toISOString(),
        answer: String(aiPlanData?.aiAnswer || '').trim(),
        reasoning: String(aiPlanData?.aiReasoning || '').trim(),
        planningConversation: String(aiPlanData?.aiPlan || '').trim(),
        planSteps: normalizePlanSteps(aiPlanData?.aiPlanSteps, String(aiPlanData?.aiPlan || '')),
        suggestedCommands: Array.isArray(aiPlanData?.suggestedCommands) ? aiPlanData.suggestedCommands : []
    };
};

export { shouldExportCsvFromGoal, parseMaxRowsFromGoal, normalizePlanSteps };
