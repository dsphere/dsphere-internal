import fsPromises from 'fs/promises';
import path from 'path';
import { config } from '../../config.js';
import { createFilesystemSession } from './filesystemSession.js';
import { normalizeFilesystemPlanStep } from './toolSchema.js';
import { validateFilesystemPlanStep } from './permissionValidator.js';
import { executeFilesystemPlanStep } from './fileExecutor.js';
import { summarizeFilesystemExecutionResult } from './resultFormatter.js';
import { planNextFilesystemStep } from './filesystemPlanner.js';

const sanitize = (value) => String(value || '').trim();
const TRANSIENT_ERROR_PATTERNS = [/ebusy/i, /eperm/i, /enoent/i, /resource busy/i, /access is denied/i];

const ensureDir = async (targetPath) => {
    await fsPromises.mkdir(targetPath, { recursive: true });
};

const appendLogLineSafe = async (logPath, line) => {
    try {
        await fsPromises.appendFile(logPath, `${sanitize(line)}\n`, 'utf8');
    } catch {
        // ignore
    }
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

const buildSeedStep = ({ tool = '', pathText = '', content = '', query = '', workspaceDir }) => {
    const normalizedTool = sanitize(tool).toLowerCase();
    if (!normalizedTool) return null;
    return normalizeFilesystemPlanStep({
        done: false,
        reason: 'seed_filesystem_tool',
        tool: normalizedTool,
        path: sanitize(pathText) || '.',
        content: typeof content === 'string' ? content : '',
        query: sanitize(query),
        recursive: true,
        maxResults: 40
    }, { workspaceDir });
};

const buildPlannerHistory = (steps = []) => (
    (Array.isArray(steps) ? steps : []).slice(-8).map((item) => ({
        step: Number(item?.step || 0),
        tool: sanitize(item?.planned?.tool),
        path: sanitize(item?.planned?.path),
        query: sanitize(item?.planned?.query),
        ok: Boolean(item?.parsed?.success),
        summary: sanitize(item?.parsed?.summary)
    }))
);

const isDestructiveFileIntent = (goal = '', tool = '') => {
    const text = sanitize(goal).toLowerCase();
    const normalizedTool = sanitize(tool).toLowerCase();
    if (normalizedTool === 'delete_file' || normalizedTool === 'delete_files_by_extension') return true;
    return /\b(delete|remove|erase|unlink|purge|wipe|cleanup|clean up|del|rm)\b/.test(text);
};

const extractPathLikeToken = (text = '') => {
    const source = sanitize(text);
    const quoted = source.match(/"([^"]+)"/)?.[1] || source.match(/'([^']+)'/)?.[1] || '';
    if (sanitize(quoted)) return sanitize(quoted);
    const pathLike = source.match(/(?:^|\s)([a-z0-9._-]+(?:[\\/][a-z0-9._-]+)+|[a-z0-9._-]+\.[a-z0-9]{1,12})(?=\s|$)/i)?.[1] || '';
    return sanitize(pathLike);
};

const extractRequestedExtension = (text = '') => {
    const source = sanitize(text).toLowerCase();
    if (!source) return '';
    return source.match(/\.[a-z0-9]{1,10}\b/i)?.[0]
        || (source.match(/\b([a-z0-9]{1,10})\s+type\s+files?\b/i)?.[1]
            ? `.${source.match(/\b([a-z0-9]{1,10})\s+type\s+files?\b/i)?.[1]}`
            : '');
};

const isSingleIntentDeterministicGoalSatisfied = (goal = '', planned = {}) => {
    const text = sanitize(goal).toLowerCase();
    if (!text) return false;
    if (/\b(and|then|also|after)\b/.test(text)) return false;
    const stepTool = sanitize(planned?.tool).toLowerCase();
    const stepPath = sanitize(planned?.path).toLowerCase();
    const pathGuess = extractPathLikeToken(text).toLowerCase();

    const readSpecificFileGoal = (
        (/\b(read|open|show)\b.*\b(file|content)\b/.test(text) || /\bcat\b/.test(text))
        && Boolean(pathGuess)
    );
    if (readSpecificFileGoal && stepTool === 'read_file' && (!pathGuess || stepPath.includes(pathGuess))) {
        return true;
    }
    const mkdirGoal = /\b(mkdir|create)\b.*\b(directory|folder|dir)\b/.test(text);
    if (mkdirGoal && stepTool === 'create_directory') return true;
    const searchGoal = /\b(search|find|lookup)\b/.test(text);
    if (searchGoal && stepTool === 'search_files') return true;
    const appendChangelogGoal = /\bappend\b.*\bchangelog(?:\.md)?\b/.test(text);
    if (appendChangelogGoal && stepTool === 'append_file' && stepPath.includes('changelog')) return true;
    const requestedExtension = extractRequestedExtension(text);
    const deleteExtensionInDownloadsGoal = (
        /\b(delete|remove|erase|clean(?:\s*up)?)\b/.test(text)
        && Boolean(requestedExtension)
        && /\b(downloads?|download folder)\b/.test(text)
    );
    if (deleteExtensionInDownloadsGoal && stepTool === 'delete_files_by_extension') return true;
    return false;
};

const sleep = (ms = 0) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

const withRetryForTransientFilesystemErrors = async (run, { maxRetries = 2, onRetry } = {}) => {
    let attempts = 0;
    while (attempts <= maxRetries) {
        const result = await run();
        const errorText = sanitize(result?.error || '');
        const isTransient = !result?.ok && TRANSIENT_ERROR_PATTERNS.some((pattern) => pattern.test(errorText));
        if (!isTransient || attempts >= maxRetries) return { result, retriesUsed: attempts };
        attempts += 1;
        onRetry?.({ attempt: attempts, error: errorText });
        await sleep(120 * attempts);
    }
    return { result: null, retriesUsed: attempts };
};

export const runFilesystemTask = async ({
    goal = '',
    tool = '',
    pathText = '',
    content = '',
    query = '',
    maxSteps = 6,
    dryRun = false,
    maxDeleteCount = 200,
    onProgress
} = {}) => {
    const sessionWorkspaceDir = process.cwd() || config.workspaceDir;
    const runDir = path.join(config.workspaceDir, 'automation', `filesystem_${timestampToken()}`);
    const logPath = path.join(runDir, 'execution.log');
    await ensureDir(runDir);
    await fsPromises.writeFile(logPath, '', 'utf8');
    const safeGoal = sanitize(goal) || `${sanitize(tool)} ${sanitize(pathText)} ${sanitize(query)}`.trim();
    const destructiveIntent = isDestructiveFileIntent(safeGoal, tool);
    const session = createFilesystemSession({ workspaceDir: sessionWorkspaceDir });
    const steps = [];
    const maxLoop = Math.max(1, Math.min(20, Number(maxSteps) || 6));
    let seeded = buildSeedStep({ tool, pathText, content, query, workspaceDir: sessionWorkspaceDir });
    const directSingleStepMode = !sanitize(goal) && Boolean(sanitize(tool));
    let ok = true;
    let finalSummary = '';
    let noProgressCount = 0;
    const noProgressLimit = 2;
    let lastProgressSignature = '';
    let blockedCount = 0;
    let retriesUsed = 0;
    let plannerCalls = 0;
    let deterministicHits = 0;
    const startedAt = Date.now();

    for (let step = 1; step <= maxLoop; step++) {
        plannerCalls += 1;
        const planned = seeded || await planNextFilesystemStep({
            goal: safeGoal,
            history: buildPlannerHistory(steps),
            workspaceDir: session.getCwd(),
            onProgress
        });
        seeded = null;
        if (planned.done) {
            finalSummary = sanitize(planned.reason || 'filesystem planner completed.');
            break;
        }
        if (String(planned?.reason || '').toLowerCase().startsWith('deterministic_')) {
            deterministicHits += 1;
        }
        const normalized = normalizeFilesystemPlanStep(planned, { workspaceDir: session.getCwd() });
        let validated;
        try {
            validated = validateFilesystemPlanStep({
                ...normalized,
                dryRun: Boolean(dryRun || normalized?.dryRun),
                maxDeleteCount: Number(maxDeleteCount || normalized?.maxDeleteCount || 200)
            }, { workspaceDir: session.getCwd() });
        } catch (validationError) {
            ok = false;
            blockedCount += 1;
            finalSummary = `file_blocked_scope: ${sanitize(validationError?.message || validationError)}`;
            break;
        }
        onProgress?.({
            type: 'filesystem_step_start',
            step,
            tool: validated.tool,
            path: validated.path,
            query: validated.query,
            reason: validated.reason
        });
        await appendLogLineSafe(
            logPath,
            `step=${step} start tool="${sanitize(validated.tool)}" path="${sanitize(validated.path)}" query="${sanitize(validated.query)}"`
        );
        const { result: executed, retriesUsed: stepRetries } = await withRetryForTransientFilesystemErrors(
            () => executeFilesystemPlanStep(validated, { workspaceDir: session.getCwd() }),
            {
                maxRetries: 2,
                onRetry: ({ attempt, error }) => {
                    onProgress?.({
                        type: 'filesystem_step_retry',
                        step,
                        attempt,
                        tool: validated.tool,
                        path: validated.path,
                        error
                    });
                    appendLogLineSafe(
                        logPath,
                        `step=${step} retry=${attempt} tool="${sanitize(validated.tool)}" error="${sanitize(error)}"`
                    );
                }
            }
        );
        retriesUsed += stepRetries;
        const parsed = summarizeFilesystemExecutionResult(executed);
        const progressSignature = [
            sanitize(validated.tool),
            sanitize(validated.path),
            sanitize(validated.query),
            sanitize(validated.extension),
            sanitize(parsed.summary)
        ].join('|').toLowerCase();
        if (progressSignature === lastProgressSignature) noProgressCount += 1;
        else noProgressCount = 0;
        lastProgressSignature = progressSignature;
        session.record({
            step,
            tool: validated.tool,
            path: validated.path,
            ok: parsed.success
        });
        steps.push({
            step,
            planned: validated,
            result: executed,
            parsed
        });
        onProgress?.({
            type: 'filesystem_step_done',
            step,
            ok: parsed.success,
            summary: parsed.summary,
            details: parsed.details,
            tool: validated.tool,
            path: validated.path,
            query: validated.query,
            result: executed?.result || null,
            error: executed?.error || ''
        });
        await appendLogLineSafe(
            logPath,
            `step=${step} done ok=${String(Boolean(parsed.success))} tool="${sanitize(validated.tool)}" summary="${sanitize(parsed.summary)}"`
        );
        finalSummary = parsed.summary;
        if (!parsed.success) {
            if (/file_blocked_scope:/i.test(parsed.summary)) blockedCount += 1;
            ok = false;
            break;
        }
        if (noProgressCount >= noProgressLimit) {
            ok = false;
            blockedCount += 1;
            finalSummary = `filesystem_no_progress_stop: no forward progress after ${noProgressCount + 1} repeated steps.`;
            break;
        }
        if (isSingleIntentDeterministicGoalSatisfied(safeGoal, validated)) break;
        if (directSingleStepMode) break;
    }

    if (steps.length >= maxLoop && !finalSummary) {
        ok = false;
        finalSummary = `filesystem planner reached max steps (${maxLoop}).`;
    }
    if (steps.length === 0 && destructiveIntent) {
        ok = false;
        finalSummary = 'filesystem_destructive_intent_blocked_noop: no safe executable step produced.';
        blockedCount += 1;
    }
    if (!ok && !finalSummary) finalSummary = 'filesystem_failed_unknown_reason';

    const outcome = blockedCount > 0
        ? 'blocked'
        : (ok ? 'succeeded' : 'failed');
    const result = {
        ok,
        outcome,
        goal: safeGoal,
        runDir,
        logPath,
        summary: finalSummary || 'filesystem task finished.',
        steps,
        metrics: {
            plannerCalls,
            deterministicHits,
            stepCount: steps.length,
            retriesUsed,
            blockedCount,
            elapsedMs: Math.max(0, Date.now() - startedAt)
        }
    };
    await fsPromises.writeFile(path.join(runDir, 'result.json'), JSON.stringify(result, null, 2), 'utf8');
    return result;
};
