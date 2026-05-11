/**
 * dsphere new prd|arch <title> [--terminal] [--from <task-id>] [--prompt <text>]
 *
 * Creates a new orchestrator task via `POST /api/dsphere/orchestrator/tasks`.
 * Plan: docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md
 * Task 8 Step 2.
 */

import { config } from '../../../config.js';
import { ApiClient } from '../../../apiClient.js';
import { getSessionUserId } from '../../../sessionStore.js';
import { formatHttpError } from './httpErrors.js';

const SUB_TYPE_MAP = { prd: 'prd.refine', arch: 'arch.design' };

const resolveUserId = (flags = {}) => {
    const fromFlag = String(flags['user-id'] ?? flags.userId ?? '').trim();
    if (fromFlag) return fromFlag;
    return getSessionUserId();
};

export async function cmdNew({ flags = {}, positional = [] } = {}) {
    const subType = String(positional[0] || '').toLowerCase();
    const titleFromPositional = positional.slice(1).join(' ').trim();
    const title = titleFromPositional || String(flags.title || '').trim();

    if (!SUB_TYPE_MAP[subType]) {
        console.error('Usage: dsphere new prd|arch <title> [--terminal] [--from <task-id>] [--prompt <text>]');
        process.exitCode = 1;
        return;
    }
    if (!title) {
        console.error('Title is required. Usage: dsphere new prd|arch <title>');
        process.exitCode = 1;
        return;
    }

    const userId = resolveUserId(flags);
    if (!userId) {
        console.error("Not logged in. Run 'dsphere signin' first.");
        process.exitCode = 1;
        return;
    }

    const taskType = SUB_TYPE_MAP[subType];
    const interactionMode = flags.terminal ? 'terminal' : 'web';
    const parentTaskId = String(flags.from || '').trim() || null;
    const specJson = {
        initial_prompt: String(flags.prompt || title)
    };
    if (parentTaskId) specJson.parent_task_id = parentTaskId;

    const cliRuntimeId = String(flags['cli-runtime-id'] ?? flags.cliRuntimeId ?? '').trim();
    const vibeCodeAgentId = String(flags['vibe-code-agent-id'] ?? flags.vibeCodeAgentId ?? '').trim();
    if (!cliRuntimeId || !vibeCodeAgentId) {
        console.error("Required: --cli-runtime-id <dsphere_cli_runtime id> and --vibe-code-agent-id <vibe_code_agents id> (from the web app or your team's docs).");
        process.exitCode = 1;
        return;
    }

    const api = new ApiClient();
    try {
        const task = await api.createOrchestratorTask({
            userId,
            taskType,
            title,
            specJson,
            interactionMode,
            parentTaskId,
            cliRuntimeId,
            vibeCodeAgentId,
        });
        const taskId = task?.id || task?.task_id || '';
        console.log(`Task created: ${taskId} (${taskType}, ${interactionMode} mode)`);
        const base = String(config.serverUrl || '').replace(/\/+$/, '');
        console.log(`Open ${base}/dsphere/${taskId} to follow progress.`);
    } catch (err) {
        console.error(formatHttpError(err, { resource: 'task' }));
        process.exitCode = 1;
    } finally {
        try { api.close?.(); } catch { /* ignore */ }
    }
}

export const newCommandDescriptor = {
    name: 'new',
    aliases: [],
    group: 'Orchestrator',
    summary: 'Create a new dsphere orchestrator task (PRD or architecture).',
    description: 'Create a new dsphere orchestrator task (PRD or architecture)',
    handler: (ctx) => cmdNew(ctx)
};
