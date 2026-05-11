import { esc } from '../../core/helpers.js';

export const buildRecordingStopStatusHtml = (summaryRaw) => {
    const summary = summaryRaw && typeof summaryRaw === 'object' ? summaryRaw : {};
    const status = String(summary.status || '').trim() || 'failed';
    const statusLabel = status === 'succeeded'
        ? 'Succeeded'
        : status === 'partial'
            ? 'Partial'
            : 'Failed';
    const stepCount = Number.isFinite(Number(summary.stepCount)) ? Number(summary.stepCount) : 0;
    const cachedActionCount = Number.isFinite(Number(summary.cachedActionCount)) ? Number(summary.cachedActionCount) : 0;
    const cachedInLocalMemory = Boolean(summary.cachedInLocalMemory);
    const workflowSaved = Boolean(summary.workflowSaved);
    const memorySyncSucceeded = Boolean(summary.memorySyncSucceeded);
    const recordingId = String(summary.browserWorkflowRecordingId || '').trim();
    const pendingQueueCount = Number.isFinite(Number(summary.pendingQueueCount)) ? Number(summary.pendingQueueCount) : 0;
    const failureReason = String(summary.failureReason || '').trim();
    const lines = [
        `<span class="step-label">Record</span><span class="step-text">Recording stopped. Status: ${esc(statusLabel)}.</span>`,
        `<span class="step-text">Captured steps: ${esc(String(stepCount))}.</span>`,
        `<span class="step-text">Local memory cache: ${cachedInLocalMemory ? `cached (${esc(String(cachedActionCount))} actions)` : 'not cached'}.</span>`,
        `<span class="step-text">Workflow save: ${workflowSaved ? `succeeded${recordingId ? ` (id: ${esc(recordingId)})` : ''}` : 'failed'}.</span>`,
        `<span class="step-text">Memory sync: ${memorySyncSucceeded ? 'succeeded' : `failed${pendingQueueCount > 0 ? ` (${esc(String(pendingQueueCount))} items pending)` : ''}` }.</span>`
    ];
    if (failureReason) {
        lines.push(`<span class="step-text">Failure reason: ${esc(failureReason)}</span>`);
    }
    return lines.join('');
};

