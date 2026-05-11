export const createAiConfigMessageHandlers = ({
    getSession,
    getConfig,
    requestJson,
    buildApiUrl,
    buildProfileHeaders
} = {}) => ({
    'aiConfig.modelDirectory': async () => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        return await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai/model-directory'),
            method: 'GET',
            headers: buildProfileHeaders(session.user)
        });
    },
    'aiConfig.moduleAssignments': async () => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        return await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai-config/module-assignments'),
            method: 'GET',
            headers: buildProfileHeaders(session.user)
        });
    },
    'aiConfig.saveModuleAssignments': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        return await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai-config/module-assignments'),
            method: 'PUT',
            headers: buildProfileHeaders(session.user),
            body: message?.payload || {}
        });
    },
    'aiConfig.save': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        return await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai-config'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: message?.payload || {}
        });
    },
    'aiConfig.delete': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        const p = String(message?.payload?.provider || '').trim();
        const mn = String(message?.payload?.modelName || '').trim();
        if (!p || !mn) throw new Error('Provider and model name are required');
        return await requestJson({
            url: buildApiUrl(config.serverUrl, `/api/ai-config/${encodeURIComponent(p)}?modelName=${encodeURIComponent(mn)}`),
            method: 'DELETE',
            headers: buildProfileHeaders(session.user)
        });
    },
    'aiConfig.toggleActive': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        return await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai-config/active'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: message?.payload || {}
        });
    },
    'aiConfig.testConnectivity': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        return await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/ai-config/test-connectivity'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: message?.payload || {}
        });
    }
});
