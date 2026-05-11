/**
 * Generalized in-flight task persistence — extends the command-chain checkpoint
 * concept to cover all executor stages (bridge_wait, deferred_extractor, hot_replay).
 *
 * File location: automation/<taskId>/task-progress.json
 * Atomic write: tmp file + rename (same pattern as commandChainCheckpoint).
 * Feature-flagged: DSPHERE_TASK_PROGRESS_PERSIST_ENABLED (default OFF).
 */

import fs from 'node:fs';
import path from 'node:path';
import { resolveAutomationTaskDir } from '../taskWorkspacePaths.js';

export const TASK_PROGRESS_FILE = 'task-progress.json';
export const PROGRESS_VERSION = 1;

/**
 * @typedef {'command_chain'|'bridge_wait'|'deferred_extractor'|'hot_replay'} TaskStage
 */

/**
 * @typedef {object} TaskProgress
 * @property {number}     version
 * @property {string}     taskId
 * @property {string}     kind
 * @property {TaskStage}  stage
 * @property {number}     stepIndex          - current step within stage
 * @property {number}     totalSteps         - total steps known for stage
 * @property {number}     retryCount         - retries consumed in current step
 * @property {object}     resumeContext       - stage-specific data needed for resume
 * @property {object|null} failureSnapshot   - last failure info (class, stderr)
 * @property {string}     updatedAt
 */

const isEnabled = () =>
    String(process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED || '').trim().toLowerCase() === '1'
    || String(process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED || '').trim().toLowerCase() === 'true';

const resolveProgressPath = (workspaceDir, taskId) => {
    const wd = String(workspaceDir || '').trim();
    const tid = String(taskId || '').trim();
    if (!wd || !tid) return null;
    const { absPath } = resolveAutomationTaskDir({ workspaceDir: wd, taskSessionId: tid });
    return { dir: absPath, filePath: path.join(absPath, TASK_PROGRESS_FILE) };
};

/**
 * Write (or update) task progress atomically.
 * @param {{
 *   workspaceDir: string,
 *   taskId: string,
 *   kind?: string,
 *   stage: TaskStage,
 *   stepIndex?: number,
 *   totalSteps?: number,
 *   retryCount?: number,
 *   resumeContext?: object,
 *   failureSnapshot?: object|null
 * }} opts
 * @returns {boolean} whether the write succeeded
 */
export const writeTaskProgress = ({
    workspaceDir,
    taskId,
    kind = '',
    stage,
    stepIndex = 0,
    totalSteps = 0,
    retryCount = 0,
    resumeContext = {},
    failureSnapshot = null
}) => {
    if (!isEnabled()) return false;
    const resolved = resolveProgressPath(workspaceDir, taskId);
    if (!resolved) return false;
    const { dir, filePath } = resolved;
    try {
        fs.mkdirSync(dir, { recursive: true });
        const tmpPath = path.join(dir, `.tmp-task-progress-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
        const payload = {
            version: PROGRESS_VERSION,
            taskId: String(taskId || ''),
            kind: String(kind || ''),
            stage: String(stage || 'command_chain'),
            stepIndex: Number(stepIndex) || 0,
            totalSteps: Number(totalSteps) || 0,
            retryCount: Number(retryCount) || 0,
            resumeContext: resumeContext && typeof resumeContext === 'object' ? resumeContext : {},
            failureSnapshot: failureSnapshot || null,
            updatedAt: new Date().toISOString()
        };
        fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
        fs.renameSync(tmpPath, filePath);
        return true;
    } catch {
        return false;
    }
};

/**
 * Read task progress for a given task.
 * @param {{ workspaceDir: string, taskId: string }} opts
 * @returns {TaskProgress|null}
 */
export const readTaskProgress = ({ workspaceDir, taskId } = {}) => {
    const resolved = resolveProgressPath(workspaceDir, taskId);
    if (!resolved) return null;
    try {
        const raw = fs.readFileSync(resolved.filePath, 'utf8');
        const data = JSON.parse(raw);
        if (data?.version !== PROGRESS_VERSION) return null;
        return data;
    } catch {
        return null;
    }
};

/**
 * Remove task progress file after successful completion.
 * @param {{ workspaceDir: string, taskId: string }} opts
 */
export const clearTaskProgress = ({ workspaceDir, taskId } = {}) => {
    const resolved = resolveProgressPath(workspaceDir, taskId);
    if (!resolved) return;
    try {
        if (fs.existsSync(resolved.filePath)) fs.unlinkSync(resolved.filePath);
    } catch {
        /* ignore */
    }
};

/**
 * Scan all pending task-progress files under the automation directory.
 * Used at runner startup for diagnostics and potential auto-resume.
 * @param {string} workspaceDir
 * @returns {{ taskSegment: string, path: string, progress: TaskProgress }[]}
 */
export const scanPendingTaskProgress = (workspaceDir) => {
    const root = path.join(String(workspaceDir || '').trim(), 'automation');
    if (!root || !fs.existsSync(root)) return [];
    const out = [];
    let entries = [];
    try {
        entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
        return [];
    }
    for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const p = path.join(root, ent.name, TASK_PROGRESS_FILE);
        if (!fs.existsSync(p)) continue;
        try {
            const progress = JSON.parse(fs.readFileSync(p, 'utf8'));
            if (progress?.version === PROGRESS_VERSION) {
                out.push({ taskSegment: ent.name, path: p, progress });
            }
        } catch {
            /* skip */
        }
    }
    return out;
};
