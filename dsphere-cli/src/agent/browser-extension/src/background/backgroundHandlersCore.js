export const createCoreMessageHandlers = ({
    getConfig,
    setConfig,
    getSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    normalizeServerUrl,
    getPermissionStatus,
    ensureRequiredPermissions
} = {}) => ({
    'config.get': async () => getConfig(),
    'config.set': async ({ message }) => setConfig(message?.payload || {}),
    'runnerConfig.get': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        const hostOs = message?.payload?.hostOs || null;
        const qs = hostOs ? `?hostOs=${encodeURIComponent(hostOs)}` : '';
        return await requestJson({
            url: buildApiUrl(config.serverUrl, `/api/dspherecli/config${qs}`),
            method: 'GET',
            headers: buildProfileHeaders(session.user)
        });
    },
    'avatar.resolve': async ({ message }) => {
        const session = await getSession();
        if (!session?.user) return { dataUrl: '' };
        const raw = String(message?.payload?.url || '').trim();
        if (!raw) return { dataUrl: '' };

        const config = await getConfig();
        const base = normalizeServerUrl(config.serverUrl);
        let proxyUrl;
        if (raw.startsWith('/api/oss/proxy?key=')) {
            proxyUrl = `${base}${raw}`;
        } else if (!raw.startsWith('http://') && !raw.startsWith('https://')) {
            if (!raw.includes('/') && !/\.[^/.]+$/.test(raw)) return { dataUrl: '' };
            proxyUrl = `${base}/api/oss/proxy?key=${encodeURIComponent(raw)}`;
        } else {
            try {
                const parsed = new URL(raw);
                if (parsed.hostname.includes('aliyuncs.com')) {
                    const key = parsed.pathname.replace(/^\/+/, '');
                    proxyUrl = key ? `${base}/api/oss/proxy?key=${encodeURIComponent(key)}` : '';
                }
            } catch {
                /* ignore */
            }
            if (!proxyUrl) proxyUrl = raw;
        }
        if (!proxyUrl) return { dataUrl: '' };

        try {
            const headers = buildProfileHeaders(session.user);
            delete headers['Content-Type'];
            const resp = await fetch(proxyUrl, { headers });
            if (!resp.ok) return { dataUrl: '' };
            const blob = await resp.blob();
            const buf = await blob.arrayBuffer();
            const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
            return { dataUrl: `data:${blob.type || 'image/png'};base64,${b64}` };
        } catch (e) {
            console.warn('[DSphere] avatar.resolve fetch failed:', e);
            return { dataUrl: '' };
        }
    },
    'permissions.status': async () => getPermissionStatus(),
    'permissions.ensure': async () => ensureRequiredPermissions({ interactive: true }),
    'cli.runnerStatus': async () => {
        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');
        const config = await getConfig();
        const result = await requestJson({
            url: buildApiUrl(config.serverUrl, '/api/dspherecli/runner-status'),
            method: 'GET',
            headers: buildProfileHeaders(session.user)
        });
        return result || { online: false, runner: null };
    }
});
