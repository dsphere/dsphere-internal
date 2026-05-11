export const createChatMessageHandlers = ({
    getSession,
    getConfig,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    getActiveWebCliRelayClientRequestId,
    setActiveWebCliRelayClientRequestId
} = {}) => ({
    'chat.assistant': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const assistantMsg = String(message?.payload?.message || '').trim();
        if (!assistantMsg) throw new Error('Message is required');
        const assistantHistory = Array.isArray(message?.payload?.history) ? message.payload.history : [];
        const config = await getConfig();
        const result = await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/dspherecli/web-cli-assistant/chat'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { message: assistantMsg, history: assistantHistory }
        });
        return result || {};
    },
    'chat.internal': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const internalMessages = message?.payload?.messages;
        if (!Array.isArray(internalMessages) || !internalMessages.length) throw new Error('Messages array is required');
        const config = await getConfig();
        const result = await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai/chat'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { messages: internalMessages }
        });
        return result || {};
    },
    'chat.submit': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const chatMessage = String(message?.payload?.message || '').trim();
        if (!chatMessage) throw new Error('Message is required');
        const clientRequestId = String(message?.payload?.clientRequestId || crypto.randomUUID()).trim();
        const config = await getConfig();
        const result = await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/dspherecli/web-cli-relay/enqueue'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { message: chatMessage, clientRequestId }
        });
        const acceptedClientRequestId = String(result?.job?.clientRequestId || clientRequestId).trim();
        if (acceptedClientRequestId) {
            await setActiveWebCliRelayClientRequestId(acceptedClientRequestId);
        }
        return { jobId: result?.job?.id, clientRequestId: acceptedClientRequestId, status: result?.job?.status };
    },
    'chat.poll': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const pollClientRequestId = String(message?.payload?.clientRequestId || '').trim();
        if (!pollClientRequestId) throw new Error('clientRequestId is required');
        const config = await getConfig();
        const statusUrl = buildApiUrl(
            config.serverUrl,
            `/api/dspherecli/web-cli-relay/status?clientRequestId=${encodeURIComponent(pollClientRequestId)}&ts=${Date.now()}`
        );
        const result = await requestJson({
            url: statusUrl,
            method: 'GET',
            headers: buildProfileHeaders(session.user),
            cache: 'no-store'
        });
        const job = result?.job || null;
        const status = String(job?.status || '').trim().toLowerCase();
        if (['completed', 'failed', 'cancelled'].includes(status)) {
            const activeRelayClientRequestId = await getActiveWebCliRelayClientRequestId();
            if (!activeRelayClientRequestId || activeRelayClientRequestId === pollClientRequestId) {
                await setActiveWebCliRelayClientRequestId('');
            }
        }
        return job;
    },
    'chat.cancel': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const cancelClientRequestId = String(message?.payload?.clientRequestId || '').trim();
        if (!cancelClientRequestId) throw new Error('clientRequestId is required');
        const config = await getConfig();
        const result = await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/dspherecli/web-cli-relay/cancel'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: {
                clientRequestId: cancelClientRequestId,
                reason: String(message?.payload?.reason || 'User requested stop from extension side panel.')
            }
        });
        const job = result?.job || null;
        const status = String(job?.status || '').trim().toLowerCase();
        if (['completed', 'failed', 'cancelled'].includes(status)) {
            const activeRelayClientRequestId = await getActiveWebCliRelayClientRequestId();
            if (!activeRelayClientRequestId || activeRelayClientRequestId === cancelClientRequestId) {
                await setActiveWebCliRelayClientRequestId('');
            }
        }
        return job;
    }
});
