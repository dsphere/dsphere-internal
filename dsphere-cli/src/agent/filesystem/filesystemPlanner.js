import { WsClient } from '../../wsClient.js';
import { config } from '../../config.js';
import os from 'os';
import path from 'path';
import { FILESYSTEM_ALLOWED_TOOLS, normalizeFilesystemPlanStep } from './toolSchema.js';
import { buildFilesystemPlannerPromptText } from '../../automation/prompt/filesystemPlannerPrompt.js';

const sanitize = (value) => String(value || '').trim();
const FILESYSTEM_PLAN_ROUTE = 'runner.cli.filesystem.plan';
const DEFAULT_TIMEOUT_MS = Math.max(config.requestTimeoutMs, 120_000);
const DETERMINISTIC_CONFIDENCE_THRESHOLD = 0.68;
const SAFE_BULK_EXTENSIONS = new Set(['.exe', '.zip', '.log', '.tmp', '.bak', '.rar', '.7z', '.msi']);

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

const extractPathLikeToken = (text = '') => {
    const quoted = text.match(/"([^"]+)"/)?.[1] || text.match(/'([^']+)'/)?.[1] || '';
    if (sanitize(quoted)) return sanitize(quoted);
    const pathLike = text.match(/(?:^|\s)([a-z0-9._-]+(?:[\\/][a-z0-9._-]+)+|[a-z0-9._-]+\.[a-z0-9]{1,12})(?=\s|$)/i)?.[1] || '';
    return sanitize(pathLike);
};

const extractRequestedExtension = (text = '') => {
    const source = sanitize(text).toLowerCase();
    if (!source) return '';
    const explicit = source.match(/\.[a-z0-9]{1,10}\b/i)?.[0] || '';
    if (explicit) return explicit;
    const typeForm = source.match(/\b([a-z0-9]{1,10})\s+type\s+files?\b/i)?.[1] || '';
    if (typeForm) return `.${typeForm.toLowerCase()}`;
    return '';
};

const isSafeBulkExtension = (value = '') => SAFE_BULK_EXTENSIONS.has(String(value || '').toLowerCase());

const detectScopePath = (text = '') => {
    const source = sanitize(text).toLowerCase();
    if (/\b(downloads?|download folder)\b/.test(source)) return path.join(os.homedir(), 'Downloads');
    if (/\b(desktop)\b/.test(source)) return path.join(os.homedir(), 'Desktop');
    if (/\b(documents?)\b/.test(source)) return path.join(os.homedir(), 'Documents');
    if (/\b(home folder|home directory|my folder|my files?)\b/.test(source)) return os.homedir();
    if (/\btrash|bin\b/.test(source)) {
        if (process.platform === 'darwin') return path.join(os.homedir(), '.Trash');
    }
    return '.';
};

const normalizePlannerResult = (parsed = {}, workspaceDir = process.cwd()) => {
    const normalized = normalizeFilesystemPlanStep(parsed, { workspaceDir });
    const stripped = { ...normalized };
    delete stripped.confidence;
    return stripped;
};

const deterministicCandidate = ({ goal, workspaceDir, history }) => {
    const text = sanitize(goal).toLowerCase();
    if (!text) return null;
    const safeHistory = Array.isArray(history) ? history : [];
    const lastHistory = safeHistory.length > 0 ? safeHistory[safeHistory.length - 1] : null;
    const candidates = [];
    const pathGuess = extractPathLikeToken(text);
    const requestedExtension = extractRequestedExtension(text);
    const scopePath = detectScopePath(text);
    const includesDeleteIntent = /\b(delete|remove|erase|clean(?:\s*up)?)\b/.test(text);
    const includesSearchIntent = /\b(search|find|lookup|list|show)\b/.test(text);
    const includesFilesIntent = /\b(files?|items?)\b/.test(text);
    const includesAndDeleteChain = includesDeleteIntent && /\b(find|search|list|show)\b/.test(text);

    if (
        lastHistory
        && String(lastHistory.tool || '').toLowerCase() === 'search_files'
        && lastHistory.ok === true
        && includesDeleteIntent
        && isSafeBulkExtension(requestedExtension)
    ) {
        return normalizeFilesystemPlanStep({
            done: false,
            reason: 'deterministic_followup_delete_by_extension',
            confidence: 0.95,
            tool: 'delete_files_by_extension',
            path: scopePath,
            extension: requestedExtension
        }, { workspaceDir });
    }

    if (safeHistory.length > 0) return null;

    if (/\b(list|show)\b.*\b(files|directory|folder|tree)\b/.test(text) || /\bls\b/.test(text)) {
        candidates.push(normalizeFilesystemPlanStep({
            done: false,
            reason: 'deterministic_list_directory',
            confidence: 0.74,
            tool: 'list_directory',
            path: pathGuess || scopePath,
            recursive: false,
            maxResults: 80
        }, { workspaceDir }));
    }
    if ((/\b(read|open|show)\b.*\b(file|content)\b/.test(text) || /\bcat\b/.test(text)) && pathGuess) {
        candidates.push(normalizeFilesystemPlanStep({
            done: false,
            reason: 'deterministic_read_file',
            confidence: 0.86,
            tool: 'read_file',
            path: pathGuess
        }, { workspaceDir }));
    }
    if (/\b(mkdir|create)\b.*\b(directory|folder|dir)\b/.test(text)) {
        const dirGuess = sanitize(
            text.match(/\b(?:mkdir|create(?:\s+new)?\s+(?:directory|folder|dir))(?:\s+named)?\s+([a-z0-9._/-]+)/i)?.[1]
            || pathGuess
        );
        if (dirGuess) {
            candidates.push(normalizeFilesystemPlanStep({
                done: false,
                reason: 'deterministic_create_directory',
                confidence: 0.82,
                tool: 'create_directory',
                path: dirGuess
            }, { workspaceDir }));
        }
    }
    if (/\bappend\b.*\bchangelog(?:\.md)?\b/.test(text)) {
        const explicitContent = sanitize(
            text.match(/\bappend\b.*\bchangelog(?:\.md)?\b(?:\s+with|:)?\s+(.+)$/i)?.[1]
            || text.match(/\bappend\b\s+(.+?)\s+\bto\b\s+\bchangelog(?:\.md)?\b/i)?.[1]
        );
        const line = explicitContent
            ? (explicitContent.startsWith('-') ? explicitContent : `- ${explicitContent}`)
            : '- Update changelog entry';
        candidates.push(normalizeFilesystemPlanStep({
            done: false,
            reason: 'deterministic_append_changelog',
            confidence: 0.9,
            tool: 'append_file',
            path: 'CHANGELOG.md',
            content: `${line}\n`
        }, { workspaceDir }));
    }
    if (/\b(search|find|lookup)\b/.test(text)) {
        const quotedQuery = sanitize(text.match(/"([^"]+)"/)?.[1] || text.match(/'([^']+)'/)?.[1] || '');
        const query = (quotedQuery || text
            .replace(/\b(search|find|lookup|for|files?)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim())
            .replace(/\b(in|on|under|inside|within)\s*$/i, '')
            .trim();
        if (query) {
            candidates.push(normalizeFilesystemPlanStep({
                done: false,
                reason: 'deterministic_search_files',
                confidence: 0.76,
                tool: 'search_files',
                path: scopePath,
                query,
                recursive: true,
                maxResults: 40
            }, { workspaceDir }));
        }
    }
    if (
        includesDeleteIntent
        && includesFilesIntent
        && isSafeBulkExtension(requestedExtension)
    ) {
        if (includesAndDeleteChain) {
            candidates.push(normalizeFilesystemPlanStep({
                done: false,
                reason: 'deterministic_search_before_extension_delete',
                confidence: 0.88,
                tool: 'search_files',
                path: scopePath,
                query: `*${requestedExtension}`,
                recursive: false,
                maxResults: 120
            }, { workspaceDir }));
        } else {
            candidates.push(normalizeFilesystemPlanStep({
                done: false,
                reason: 'deterministic_delete_extension',
                confidence: 0.92,
                tool: 'delete_files_by_extension',
                path: scopePath,
                extension: requestedExtension
            }, { workspaceDir }));
        }
    }
    if (includesSearchIntent && includesFilesIntent && isSafeBulkExtension(requestedExtension)) {
        candidates.push(normalizeFilesystemPlanStep({
            done: false,
            reason: 'deterministic_search_extension_files',
            confidence: 0.8,
            tool: 'search_files',
            path: scopePath,
            query: `*${requestedExtension}`,
            recursive: false,
            maxResults: 120
        }, { workspaceDir }));
    }
    if (candidates.length <= 0) return null;
    const top = candidates
        .map((item) => ({ item, confidence: Number(item?.confidence || 0) }))
        .sort((a, b) => b.confidence - a.confidence)[0];
    if (!top || top.confidence < DETERMINISTIC_CONFIDENCE_THRESHOLD) return null;
    return top.item;
};

export const hasDeterministicFilesystemCandidate = ({ goal = '', workspaceDir = process.cwd(), history = [] } = {}) => {
    return Boolean(deterministicCandidate({ goal, workspaceDir, history }));
};

export const getDeterministicFilesystemCandidate = ({ goal = '', workspaceDir = process.cwd(), history = [] } = {}) => {
    const candidate = deterministicCandidate({ goal, workspaceDir, history });
    if (!candidate) return null;
    return normalizePlannerResult(candidate, workspaceDir);
};

export const planNextFilesystemStep = async ({
    goal,
    history = [],
    workspaceDir = process.cwd(),
    onProgress
} = {}) => {
    const localCandidate = deterministicCandidate({ goal, workspaceDir, history });
    if (localCandidate) {
        onProgress?.({
            type: 'filesystem_ai_interaction',
            stage: 'planner_deterministic_candidate',
            status: 'ok',
            route: 'filesystem.local.deterministic_candidate',
            provider: 'local',
            model: 'deterministic-candidate',
            responseText: JSON.stringify(normalizePlannerResult(localCandidate, workspaceDir)),
            confidence: Number(localCandidate?.confidence || 0)
        });
        return normalizePlannerResult(localCandidate, workspaceDir);
    }
    const ws = new WsClient();
    try {
        const promptText = buildFilesystemPlannerPromptText({
            workspaceDir,
            goal,
            history,
            allowedTools: FILESYSTEM_ALLOWED_TOOLS
        });
        onProgress?.({
            type: 'filesystem_ai_interaction',
            stage: 'planner_request',
            status: 'running',
            route: FILESYSTEM_PLAN_ROUTE,
            promptText
        });
        const startedAt = Date.now();
        const response = await ws.request(FILESYSTEM_PLAN_ROUTE, {
            commandText: promptText,
            preferredCategory: 'plan',
            goal: sanitize(goal),
            history: Array.isArray(history) ? history.slice(-8) : []
        }, DEFAULT_TIMEOUT_MS);
        const elapsedMs = Math.max(0, Date.now() - startedAt);
        onProgress?.({
            type: 'filesystem_ai_interaction',
            stage: 'planner_response',
            status: 'ok',
            route: FILESYSTEM_PLAN_ROUTE,
            elapsedMs,
            provider: sanitize(response?.aiWorker?.provider || response?.provider),
            model: sanitize(response?.aiWorker?.modelName || response?.modelName),
            responseText: extractAiResponseText(response),
            suggestedCommands: Array.isArray(response?.suggestedCommands) ? response.suggestedCommands.slice(0, 3) : []
        });
        const parsed = parseJsonObjectFromText(extractAiResponseText(response)) || {};
        const normalized = normalizePlannerResult(parsed, workspaceDir);
        if (normalized.done || normalized.tool) return normalized;
        return normalizePlannerResult({ done: true, reason: 'filesystem_planner_no_step' }, workspaceDir);
    } catch (error) {
        onProgress?.({
            type: 'filesystem_ai_interaction',
            stage: 'planner_response',
            status: 'error',
            route: FILESYSTEM_PLAN_ROUTE,
            error: sanitize(error?.message || error)
        });
        throw error;
    } finally {
        try { ws.socket?.close(1000, 'filesystem-plan-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
