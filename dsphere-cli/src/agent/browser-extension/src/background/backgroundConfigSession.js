export const DEFAULT_SERVER_URL = 'http://localhost:8443';
export const CONFIG_KEY = 'dsphere.extension.config';
export const SESSION_KEY = 'dsphere.extension.session';
export const WORKER_KEY = 'dsphere.extension.bridge.worker';
export const WEB_CLI_RELAY_ACTIVE_REQUEST_KEY = 'dsphere.extension.webCliRelay.activeClientRequestId';

export const normalizeServerUrl = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return DEFAULT_SERVER_URL;
    return raw.replace(/\/+$/, '');
};

export const buildApiUrl = (serverUrl, endpointPath) => `${normalizeServerUrl(serverUrl)}${endpointPath}`;

export const getStored = async (key, fallback = null) => {
    const data = await chrome.storage.local.get([key]);
    return data[key] ?? fallback;
};

export const setStored = async (key, value) => {
    await chrome.storage.local.set({ [key]: value });
    return value;
};

export const removeStored = async (key) => {
    await chrome.storage.local.remove([key]);
};

export const getConfig = async () => {
    const config = await getStored(CONFIG_KEY, {});
    return {
        serverUrl: normalizeServerUrl(config?.serverUrl || DEFAULT_SERVER_URL),
        workspaceId: String(config?.workspaceId || '').trim()
    };
};

export const setConfig = async (patch = {}) => {
    const current = await getConfig();
    const next = {
        ...current,
        ...patch,
        serverUrl: normalizeServerUrl(patch?.serverUrl || current.serverUrl)
    };
    await setStored(CONFIG_KEY, next);
    return next;
};

export const getSession = async () => {
    const session = await getStored(SESSION_KEY, null);
    if (!session || typeof session !== 'object') return null;
    if (!session?.user?.id) return null;
    return session;
};

export const saveSession = async ({ user, serverUrl }) => {
    const payload = {
        user,
        serverUrl: normalizeServerUrl(serverUrl),
        authType: 'oauth',
        signedInAt: new Date().toISOString()
    };
    await setStored(SESSION_KEY, payload);
    return payload;
};

export const clearSession = async () => {
    await removeStored(SESSION_KEY);
    await removeStored(WORKER_KEY);
    await removeStored(WEB_CLI_RELAY_ACTIVE_REQUEST_KEY);
};

export const getActiveWebCliRelayClientRequestId = async () => {
    const raw = await getStored(WEB_CLI_RELAY_ACTIVE_REQUEST_KEY, '');
    return String(raw || '').trim();
};

export const setActiveWebCliRelayClientRequestId = async (clientRequestId) => {
    const value = String(clientRequestId || '').trim();
    if (!value) {
        await removeStored(WEB_CLI_RELAY_ACTIVE_REQUEST_KEY);
        return '';
    }
    await setStored(WEB_CLI_RELAY_ACTIVE_REQUEST_KEY, value);
    return value;
};
