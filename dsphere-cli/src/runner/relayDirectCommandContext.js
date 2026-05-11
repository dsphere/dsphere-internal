let activeRelayContext = null;

/**
 * Set the active relay execution context.
 * Should be called before executing a relay command and cleared after.
 */
export const setActiveRelayContext = (context) => {
    activeRelayContext = context || null;
};

/**
 * Get the current relay context (for use by command handlers).
 */
export const getActiveRelayContext = () => activeRelayContext;

/**
 * Check if currently executing in a web CLI relay context.
 */
export const isInRelayContext = () => Boolean(activeRelayContext?.relayJobId);

export const applyRelayTaskContextToDirectCommand = ({ direct, relayJobId } = {}) => {
    if (!direct || typeof direct !== 'object') return direct;
    const normalizedRelayJobId = String(relayJobId || '').trim();
    if (!normalizedRelayJobId) return direct;

    const relayTaskSessionId = `relay-${normalizedRelayJobId}`;
    const directFlags = direct.flags && typeof direct.flags === 'object'
        ? { ...direct.flags }
        : {};

    if (!String(directFlags['task-session-id'] || '').trim()) {
        directFlags['task-session-id'] = relayTaskSessionId;
    }
    if (!String(directFlags['relay-job-id'] || directFlags.relayJobId || '').trim()) {
        directFlags['relay-job-id'] = normalizedRelayJobId;
    }

    return {
        ...direct,
        flags: directFlags
    };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Request user confirmation via web UI for a relay job.
 * Sends confirmation request to server and polls until response is received.
 * @param {{ api: object, relayJobId: string, userId: string|number, prompt: string, context?: object, timeoutMs?: number, pollIntervalMs?: number }} options
 * @returns {Promise<{ approved: boolean, response?: string }>}
 */
export const requestRelayConfirmationAndWait = async ({
    api,
    relayJobId,
    userId,
    prompt,
    context,
    timeoutMs = 5 * 60 * 1000,
    pollIntervalMs = 1500
}) => {
    const jobId = String(relayJobId || '').trim();
    if (!jobId) throw new Error('relayJobId is required for confirmation');
    if (!api) throw new Error('api client is required for confirmation');

    await api.requestRelayConfirmation({
        userId,
        jobId,
        prompt: String(prompt || '').trim() || 'Please confirm to continue',
        context
    });

    console.log(`[Relay] Waiting for user confirmation (jobId=${jobId})...`);

    const startTime = Date.now();
    while (true) {
        if (Date.now() - startTime > timeoutMs) {
            throw new Error('Confirmation timeout - user did not respond in time');
        }

        await sleep(pollIntervalMs);

        const status = await api.getRelayConfirmationStatus({ userId, jobId });
        if (!status.confirmationStatus || status.confirmationStatus === 'pending') {
            continue;
        }

        const approved = status.confirmationStatus === 'approved';
        console.log(`[Relay] Confirmation received: ${approved ? 'APPROVED' : 'REJECTED'}`);
        return {
            approved,
            response: status.confirmationResponse || undefined
        };
    }
};

/**
 * Creates a confirmStep callback for use in command handlers.
 * Returns a function that requests confirmation via web UI when in relay context,
 * or falls back to local console prompt otherwise.
 * @param {{ api?: object, relayJobId?: string, userId?: string|number }} context - Optional, uses active context if not provided
 * @returns {(prompt: string, context?: object) => Promise<boolean>}
 */
export const createRelayConfirmStep = (context = {}) => {
    const ctx = {
        api: context.api || activeRelayContext?.api,
        relayJobId: context.relayJobId || activeRelayContext?.relayJobId,
        userId: context.userId || activeRelayContext?.userId,
    };
    const jobId = String(ctx.relayJobId || '').trim();
    if (!jobId || !ctx.api) {
        return null;
    }

    return async (prompt, confirmContext) => {
        try {
            const result = await requestRelayConfirmationAndWait({
                api: ctx.api,
                relayJobId: jobId,
                userId: ctx.userId,
                prompt,
                context: confirmContext,
            });
            return result.approved;
        } catch (err) {
            console.error(`[Relay] Confirmation failed: ${err?.message || err}`);
            return false;
        }
    };
};

/**
 * Request confirmation from the user via web UI.
 * Uses the active relay context if available.
 * Returns true if approved, false if rejected or not in relay context.
 * @param {string} prompt - The confirmation message to show the user
 * @param {object} [context] - Optional context data
 * @returns {Promise<boolean>}
 */
export const requestUserConfirmation = async (prompt, context) => {
    const confirmStep = createRelayConfirmStep();
    if (!confirmStep) {
        console.log(`[Confirm] Not in relay context, auto-approving: ${prompt}`);
        return true;
    }
    return confirmStep(prompt, context);
};

