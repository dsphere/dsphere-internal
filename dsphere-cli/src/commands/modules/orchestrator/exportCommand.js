/**
 * dsphere export <task-id> --to lark [--space-id <id>] [--folder <name>]
 *
 * Exports a finished task artifact to Feishu/Lark wiki via
 * `POST /api/dsphere/orchestrator/tasks/:taskId/export`.
 * Plan: docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md
 * Task 8 Step 4.
 *
 * SP1 rework M1 contract: when `lark-cli` is not installed (or the
 *   export otherwise fails in a recoverable way), the server returns a
 *   placeholder response `{ ok: true, placeholder: true, url, docToken, error }`.
 *   The CLI surfaces this as a `WARN:` line so callers do not mistake it
 *   for a real Feishu doc URL.
 *
 * SP1 rework M2 contract: when `space_id` is missing on the request, the
 *   server returns 400 `space_id_required`. The CLI resolves space_id
 *   from `--space-id` → `DSPHERE_LARK_SPACE_ID` (config.larkSpaceId) and
 *   prints a hint when neither is set.
 */

import { config } from '../../../config.js';
import { ApiClient } from '../../../apiClient.js';
import { formatHttpError } from './httpErrors.js';

export async function cmdExport({ flags = {}, positional = [] } = {}) {
    const taskId = String(positional[0] || flags['task-id'] || flags.taskId || '').trim();
    if (!taskId) {
        console.error('Usage: dsphere export <task-id> --to lark [--space-id <id>] [--folder <name>]');
        process.exitCode = 1;
        return;
    }

    const target = String(flags.to || flags.target || 'lark').toLowerCase();
    if (target !== 'lark') {
        console.error('Only --to lark is supported in V1');
        process.exitCode = 1;
        return;
    }

    const spaceId = String(flags['space-id'] || flags.spaceId || config.larkSpaceId || '').trim();
    const folder = String(flags.folder || config.larkDefaultFolder || '').trim();

    if (!spaceId) {
        console.error('Missing --space-id. Set DSPHERE_LARK_SPACE_ID env or pass --space-id <id>.');
        process.exitCode = 1;
        return;
    }

    const api = new ApiClient();
    try {
        const r = await api.exportOrchestratorTask(taskId, { target, spaceId, folder });
        if (r?.placeholder) {
            const reason = r?.error ? String(r.error).slice(0, 200) : 'unknown';
            console.warn('WARN: Export returned a placeholder URL.');
            console.warn(`  Reason: ${reason}`);
            console.warn(`  Placeholder: ${r?.url || ''}`);
            console.warn('  To enable real export, install lark-cli and set DSPHERE_LARK_SPACE_ID.');
        } else {
            const docRef = r?.url || r?.docToken || '';
            if (!docRef) {
                if (r?.raw) {
                    console.log(`Exported to Feishu (non-JSON response). Raw: ${String(r.raw).slice(0, 500)}`);
                } else {
                    console.warn('Export succeeded but returned no URL or docToken. Raw response:', r);
                }
            } else {
                console.log(`Exported to Feishu: ${docRef}`);
            }
        }
    } catch (err) {
        console.error(formatHttpError(err, { resource: 'task', resourceId: taskId }));
        process.exitCode = 1;
    } finally {
        try { api.close?.(); } catch { /* ignore */ }
    }
}

export const exportCommandDescriptor = {
    name: 'export',
    aliases: [],
    group: 'Orchestrator',
    summary: 'Export a finished task artifact to Feishu/Lark wiki.',
    description: 'Export a finished task artifact to Feishu wiki',
    handler: (ctx) => cmdExport(ctx)
};
