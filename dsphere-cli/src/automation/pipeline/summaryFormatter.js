/**
 * Structured execution summary formatter.
 *
 * Produces both human-readable and JSON-ready summaries for pipeline results.
 * Used by direct CLI execution and web relay alike.
 */

import { createPipelineResult } from './planSchema.js';

/**
 * Build a structured result envelope from execution data.
 *
 * @param {Object} opts
 * @param {boolean} opts.ok
 * @param {string} opts.messageText
 * @param {string} opts.routedBy
 * @param {string|null} [opts.fallbackReason]
 * @param {Object|null} [opts.automationProfile]
 * @param {Object[]} [opts.executions]
 * @param {Object} [opts.checkpoint]
 * @returns {import('./planSchema.js').PipelineResult}
 */
export const buildResultEnvelope = ({
    ok,
    messageText,
    routedBy,
    fallbackReason = null,
    automationProfile = null,
    executions = [],
    checkpoint = null
}) => createPipelineResult({
    ok: Boolean(ok),
    message: String(messageText || '').trim(),
    routedBy: String(routedBy || 'unknown'),
    fallbackReason,
    automationProfile,
    executedCount: executions.length,
    executions: executions.map((e) => ({
        source: e.source,
        commandName: e.commandName,
        code: e.code,
        elapsedMs: e.elapsedMs,
        skipped: Boolean(e.skipped),
        taskSessionId: e.taskSessionId || null
    })),
    ...(checkpoint ? { checkpoint } : {})
});

/**
 * Format a human-readable one-line summary of a pipeline result.
 */
export const formatOneLinerSummary = (result) => {
    const status = result.ok ? 'SUCCESS' : 'FAILURE';
    const steps = result.executedCount || 0;
    const route = result.routedBy || 'unknown';
    const elapsed = (result.executions || []).reduce((sum, e) => sum + (e.elapsedMs || 0), 0);
    return `[${status}] ${steps} step(s) via ${route} in ${elapsed}ms`;
};

/**
 * Format a detailed multi-line summary for terminal display.
 */
export const formatDetailedSummary = (result) => {
    const lines = [];
    lines.push(`Pipeline Result: ${result.ok ? 'Success' : 'Failure'}`);
    lines.push(`Route: ${result.routedBy || 'unknown'}`);
    if (result.fallbackReason) lines.push(`Fallback Reason: ${result.fallbackReason}`);
    lines.push(`Steps Executed: ${result.executedCount}`);
    const executions = result.executions || [];
    for (let i = 0; i < executions.length; i++) {
        const e = executions[i];
        const skip = e.skipped ? ' (skipped/checkpoint)' : '';
        lines.push(`  Step ${i + 1}: ${e.commandName || 'unknown'} → code=${e.code} ${e.elapsedMs}ms${skip}`);
    }
    return lines.join('\n');
};
