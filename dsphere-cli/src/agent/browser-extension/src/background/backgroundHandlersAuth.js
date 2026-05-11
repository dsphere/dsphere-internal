export const createAuthMessageHandlers = ({
    getConfig,
    getSession,
    saveSession,
    clearSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    ensureWorkerRegistration,
    enableBridgePolling,
    disableBridgePolling,
    clearPendingOauthExchange,
    signInWithOauth,
    refreshProfile,
    workflowRecorder,
    crawlHtmlSession,
    closeWsState,
    disableIncrementalCapturePolling,
    setRunningTaskState
} = {}) => ({
    'auth.getSession': async () => getSession(),
    'auth.signin': async ({ message }) => signInWithOauth(message?.payload || {}),
    'auth.sendCode': async ({ message }) => {
        const { serverUrl } = await getConfig();
        const email = String(message?.payload?.email || '').trim();
        if (!email) throw new Error('Email is required');
        await requestJson({
            url: buildApiUrl(serverUrl, '/api/auth/send-code'),
            method: 'POST',
            body: { email }
        });
        return { sent: true };
    },
    'auth.verifyCode': async ({ message }) => {
        const { serverUrl } = await getConfig();
        const vcEmail = String(message?.payload?.email || '').trim();
        const vcCode = String(message?.payload?.code || '').trim();
        if (!vcEmail || !vcCode) throw new Error('Email and code are required');
        const user = await requestJson({
            url: buildApiUrl(serverUrl, '/api/auth/verify-code'),
            method: 'POST',
            body: { email: vcEmail, code: vcCode }
        });
        const session = await saveSession({ user, serverUrl });
        await ensureWorkerRegistration(session);
        await enableBridgePolling();
        return session;
    },
    'auth.loginPassword': async ({ message }) => {
        const { serverUrl } = await getConfig();
        const lpEmail = String(message?.payload?.email || '').trim();
        const lpPassword = String(message?.payload?.password || '').trim();
        if (!lpEmail || !lpPassword) throw new Error('Email and password are required');
        const user = await requestJson({
            url: buildApiUrl(serverUrl, '/api/auth/login'),
            method: 'POST',
            body: { email: lpEmail, password: lpPassword }
        });
        const session = await saveSession({ user, serverUrl });
        await ensureWorkerRegistration(session);
        await enableBridgePolling();
        return session;
    },
    'auth.signout': async () => {
        clearPendingOauthExchange();
        try {
            await workflowRecorder.stopRecording();
        } catch {
            /* ignore */
        }
        try {
            await crawlHtmlSession.stopSession();
        } catch {
            /* ignore */
        }
        await clearSession();
        closeWsState();
        await disableBridgePolling();
        await disableIncrementalCapturePolling();
        await setRunningTaskState({ active: false });
        return { ok: true };
    },
    'auth.refreshProfile': async () => refreshProfile(),
    'auth.getHeaders': async () => {
        const session = await getSession();
        return buildProfileHeaders(session?.user || null);
    }
});
