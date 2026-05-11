/**
 * Persist `JobExecutor.executeCommandChain` progress under automation/<taskId>/chain-checkpoint.json
 * for resume after runner/daemon restart (Web CLI relay jobs use stable relay-<jobId> task ids).
 */

import fs from 'node:fs';
import path from 'node:path';
import { resolveAutomationTaskDir } from '../taskWorkspacePaths.js';

export const CHAIN_CHECKPOINT_FILE = 'chain-checkpoint.json';
export const CHECKPOINT_VERSION = 1;

const snapshotCommand = (item) => ({
    commandName: String(item?.commandName || ''),
    args: Array.isArray(item?.args) ? item.args.map((a) => String(a)) : [],
    source: String(item?.source || '')
});

/** @param {object[]} commands */
export const serializeCommandsSnapshot = (commands) => JSON.stringify(
    (Array.isArray(commands) ? commands : []).map(snapshotCommand)
);

/** @param {object[]} commands */
export const commandsMatchCheckpoint = (commands, checkpoint) => {
    if (!checkpoint || !Array.isArray(checkpoint.commands)) return false;
    return serializeCommandsSnapshot(commands) === serializeCommandsSnapshot(checkpoint.commands);
};

const jsonSafeFlags = (flags) => {
    try {
        return JSON.parse(JSON.stringify(flags && typeof flags === 'object' ? flags : {}));
    } catch {
        return {};
    }
};

/**
 * @param {{
 *   workspaceDir: string,
 *   taskId: string,
 *   automationSessionId?: string,
 *   stepIndex: number,
 *   executions: object[],
 *   commands: object[],
 *   flags?: object
 * }} opts
 */
export const writeCommandChainCheckpoint = ({
    workspaceDir,
    taskId,
    automationSessionId = '',
    stepIndex,
    executions = [],
    commands = [],
    flags = {}
}) => {
    const wd = String(workspaceDir || '').trim();
    const tid = String(taskId || '').trim();
    if (!wd || !tid) return;
    const { absPath } = resolveAutomationTaskDir({ workspaceDir: wd, taskSessionId: tid });
    fs.mkdirSync(absPath, { recursive: true });
    const finalPath = path.join(absPath, CHAIN_CHECKPOINT_FILE);
    const tmpPath = path.join(absPath, `.tmp-chain-checkpoint-${Date.now()}-${Math.random().toString(36).slice(2, 9)}.json`);
    const payload = {
        version: CHECKPOINT_VERSION,
        taskId: tid,
        automationSessionId: String(automationSessionId || ''),
        stepIndex,
        totalSteps: Array.isArray(commands) ? commands.length : 0,
        commands: (Array.isArray(commands) ? commands : []).map(snapshotFullCommand),
        executions,
        flags: jsonSafeFlags(flags),
        checkpointedAt: new Date().toISOString()
    };
    fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, finalPath);
};

const snapshotFullCommand = (item) => ({
    commandName: item?.commandName,
    args: Array.isArray(item?.args) ? item.args : [],
    source: item?.source
});

/**
 * @param {{ workspaceDir: string, taskId: string }} opts
 * @returns {object|null}
 */
export const readCommandChainCheckpoint = ({ workspaceDir, taskId } = {}) => {
    const wd = String(workspaceDir || '').trim();
    const tid = String(taskId || '').trim();
    if (!wd || !tid) return null;
    try {
        const { absPath } = resolveAutomationTaskDir({ workspaceDir: wd, taskSessionId: tid });
        const finalPath = path.join(absPath, CHAIN_CHECKPOINT_FILE);
        if (!fs.existsSync(finalPath)) return null;
        const raw = fs.readFileSync(finalPath, 'utf8');
        const data = JSON.parse(raw);
        if (data?.version !== CHECKPOINT_VERSION) return null;
        return data;
    } catch {
        return null;
    }
};

/**
 * @param {{ workspaceDir: string, taskId: string }} opts
 */
export const clearCommandChainCheckpoint = ({ workspaceDir, taskId } = {}) => {
    const wd = String(workspaceDir || '').trim();
    const tid = String(taskId || '').trim();
    if (!wd || !tid) return;
    try {
        const { absPath } = resolveAutomationTaskDir({ workspaceDir: wd, taskSessionId: tid });
        const finalPath = path.join(absPath, CHAIN_CHECKPOINT_FILE);
        if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
    } catch {
        /* ignore */
    }
};

/**
 * List pending checkpoint files (for runner startup diagnostics).
 * @param {string} workspaceDir
 * @returns {{ taskSegment: string, path: string, checkpoint: object }[]}
 */
export const scanPendingCommandChainCheckpoints = (workspaceDir) => {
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
        const p = path.join(root, ent.name, CHAIN_CHECKPOINT_FILE);
        if (!fs.existsSync(p)) continue;
        try {
            const checkpoint = JSON.parse(fs.readFileSync(p, 'utf8'));
            if (checkpoint?.version === CHECKPOINT_VERSION) {
                out.push({ taskSegment: ent.name, path: p, checkpoint });
            }
        } catch {
            /* skip */
        }
    }
    return out;
};
