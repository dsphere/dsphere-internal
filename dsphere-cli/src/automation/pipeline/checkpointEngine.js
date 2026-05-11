/**
 * Reusable multi-step checkpoint engine for command chains.
 *
 * Extracted from naturalLanguageCommand.js runMultiAgentWithCheckpoint.
 * Provides file-backed checkpointing so multi-step workflows can resume
 * after partial failures.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../../config.js';
import { runDsphereCommand } from './subprocessRunner.js';

const getCheckpointStorePath = () =>
    path.join(config.workspaceDir, 'message-multi-agent-checkpoints.json');

const ensureStoreDir = () => {
    try {
        fs.mkdirSync(path.dirname(getCheckpointStorePath()), { recursive: true });
    } catch { /* ignore */ }
};

const loadStore = () => {
    ensureStoreDir();
    try {
        const storePath = getCheckpointStorePath();
        if (!fs.existsSync(storePath)) return { version: 1, tasks: {} };
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        return {
            version: Number(parsed?.version || 1),
            tasks: parsed?.tasks && typeof parsed.tasks === 'object' ? parsed.tasks : {}
        };
    } catch {
        return { version: 1, tasks: {} };
    }
};

const saveStore = (store = {}) => {
    ensureStoreDir();
    const safeStore = {
        version: 1,
        tasks: store?.tasks && typeof store.tasks === 'object' ? store.tasks : {}
    };
    fs.writeFileSync(getCheckpointStorePath(), JSON.stringify(safeStore, null, 2), 'utf8');
};

const checkpointKey = (messageText = '') => crypto
    .createHash('sha1')
    .update(String(messageText || '').trim().toLowerCase())
    .digest('hex');

const runnableSignature = (item = {}) => (
    `${String(item?.commandName || '').toLowerCase()}::${JSON.stringify(Array.isArray(item?.args) ? item.args : [])}`
);

const parseCsvPathFromExecution = (execution = {}) => {
    const raw = `${String(execution?.stdout || '')}\n${String(execution?.stderr || '')}`;
    const matches = raw.match(/([a-zA-Z]:\\[^"\r\n]*?\.csv|\/[^"\r\n]*?\.csv)/g) || [];
    if (matches.length <= 0) return '';
    return String(matches[matches.length - 1] || '').trim();
};

const buildProgressPayload = (state = {}) => {
    const stageDone = Array.isArray(state?.stageDone) ? state.stageDone : [];
    const payload = { csv_path: String(state?.csvPath || '').trim() };
    stageDone.forEach((done, idx) => {
        payload[`stage${idx + 1}_done`] = Boolean(done);
    });
    return payload;
};

/**
 * Initialize or resume a task checkpoint.
 */
const initOrReuseCheckpoint = ({ messageText, commands = [], reset = false }) => {
    const store = loadStore();
    const key = checkpointKey(messageText);
    const signatures = commands.map(runnableSignature);
    const now = new Date().toISOString();

    if (reset) {
        delete store.tasks[key];
        saveStore(store);
    }

    const existing = reset ? null : store.tasks[key];
    const reusable = existing
        && Array.isArray(existing.signatures)
        && JSON.stringify(existing.signatures) === JSON.stringify(signatures);

    const checkpoint = reusable
        ? {
            ...existing,
            stageDone: Array.isArray(existing.stageDone) ? existing.stageDone : signatures.map(() => false),
            csvPath: String(existing.csvPath || '').trim()
        }
        : {
            message: String(messageText || '').trim(),
            createdAt: now,
            updatedAt: now,
            signatures,
            stageDone: signatures.map(() => false),
            csvPath: ''
        };

    checkpoint.updatedAt = now;
    store.tasks[key] = checkpoint;
    saveStore(store);

    const persist = (nextCheckpoint, { clear = false } = {}) => {
        const latest = loadStore();
        if (clear) {
            delete latest.tasks[key];
            saveStore(latest);
            return;
        }
        latest.tasks[key] = { ...nextCheckpoint, updatedAt: new Date().toISOString() };
        saveStore(latest);
    };

    return { key, checkpoint, persist };
};

/**
 * Execute a multi-step command chain with file-backed checkpointing.
 *
 * @param {Object} opts
 * @param {string} opts.messageText
 * @param {import('./planSchema.js').RunnableCommand[]} opts.commands
 * @param {Object} [opts.flags]
 * @param {boolean} [opts.resetCheckpoint]
 * @param {Function} [opts.onLog] - called with (line) for progress logging
 * @returns {Promise<{ ok: boolean, executions: Object[], checkpoint: Object }>}
 */
export const runMultiStepWithCheckpoint = async ({
    messageText,
    commands = [],
    flags,
    resetCheckpoint = false,
    onLog
}) => {
    const safeCommands = Array.isArray(commands) ? commands : [];
    const executions = [];
    const log = typeof onLog === 'function' ? onLog : () => {};

    if (safeCommands.length <= 0) {
        return { ok: false, executions, checkpoint: { csv_path: '' } };
    }

    const { key, checkpoint, persist } = initOrReuseCheckpoint({
        messageText,
        commands: safeCommands,
        reset: resetCheckpoint
    });

    const stageDone = Array.isArray(checkpoint.stageDone) ? checkpoint.stageDone.slice() : safeCommands.map(() => false);
    let csvPath = String(checkpoint.csvPath || '').trim();
    const sharedAutomationSessionId = crypto.randomUUID();

    log(`task_start kind=message taskId=${key} steps=${safeCommands.length}`);

    for (let index = 0; index < safeCommands.length; index++) {
        const item = safeCommands[index];
        const stageNumber = index + 1;

        if (stageDone[index]) {
            executions.push({
                source: `checkpoint stage${stageNumber} skipped`,
                commandName: item.commandName,
                args: item.args,
                code: 0, signal: null, elapsedMs: 0,
                stdout: '', stderr: '', skipped: true
            });
            continue;
        }

        log(`step_start stage=${stageNumber} command=${item?.commandName || ''}`);

        const execution = await runDsphereCommand({
            commandName: item.commandName,
            args: item.args,
            source: item.source,
            flags,
            automationSessionId: sharedAutomationSessionId
        });
        executions.push(execution);

        log(`step_end stage=${stageNumber} code=${execution?.code ?? 1} elapsedMs=${execution?.elapsedMs || 0}`);

        if (execution.code === 0) {
            stageDone[index] = true;
            const hit = parseCsvPathFromExecution(execution);
            if (hit) csvPath = hit;
            persist({ ...checkpoint, stageDone, csvPath });
            continue;
        }

        persist({ ...checkpoint, stageDone, csvPath });
        log(`task_end kind=message taskId=${key} ok=false executed=${executions.length}`);
        return {
            ok: false,
            executions,
            checkpoint: buildProgressPayload({ stageDone, csvPath })
        };
    }

    persist({ ...checkpoint, stageDone, csvPath }, { clear: true });
    log(`task_end kind=message taskId=${key} ok=true executed=${executions.length}`);
    return {
        ok: true,
        executions,
        checkpoint: buildProgressPayload({ stageDone, csvPath })
    };
};
