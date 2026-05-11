/**
 * dsphere finish <task-id>
 *
 * Archives an `agent_exited` task and harvests workspace artifacts via
 * `POST /api/dsphere/orchestrator/tasks/:taskId/finish`.
 * Plan: docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md
 * Task 8 Step 3.
 */

import { ApiClient } from '../../../apiClient.js';
import { formatHttpError } from './httpErrors.js';

export async function cmdFinish({ flags = {}, positional = [] } = {}) {
    const taskId = String(positional[0] || flags['task-id'] || flags.taskId || '').trim();
    if (!taskId) {
        console.error('Usage: dsphere finish <task-id>');
        process.exitCode = 1;
        return;
    }

    const api = new ApiClient();
    try {
        const r = await api.finishOrchestratorTask(taskId);
        const count = Number(r?.artifactCount ?? r?.artifacts?.length ?? 0);
        if (r?.alreadyArchived) {
            console.log(`Task ${taskId} was already archived. ${count} existing artifact(s) retained.`);
        } else {
            console.log(`Task ${taskId} archived. ${count} artifact(s) recorded.`);
        }
    } catch (err) {
        console.error(formatHttpError(err, { resource: 'task', resourceId: taskId }));
        process.exitCode = 1;
    } finally {
        try { api.close?.(); } catch { /* ignore */ }
    }
}

export const finishCommandDescriptor = {
    name: 'finish',
    aliases: [],
    group: 'Orchestrator',
    summary: 'Archive an agent_exited task and harvest workspace artifacts.',
    description: 'Archive an agent_exited task and harvest workspace artifacts',
    handler: (ctx) => cmdFinish(ctx)
};
