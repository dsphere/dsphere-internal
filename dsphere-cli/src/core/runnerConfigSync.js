import { applyRemoteRunnerSettings, config, setRunnerJobFolderPath } from '../config.js';
import { isCacheFresh, readCachedConfig, writeCachedConfig } from './configCache.js';
import { getSessionUserId } from '../sessionStore.js';
import { WsClient } from '../wsClient.js';

let configSynced = false;

/**
 * Apply a remote config payload to the runtime config object.
 * Shared between live sync and cache replay.
 */
const applyRemotePayload = (remoteConfig) => {
    if (!remoteConfig || typeof remoteConfig !== 'object') return;
    const remoteJobFolderPath = String(remoteConfig.jobFolderPath || '').trim();
    const remoteUserRole = String(remoteConfig.userRole || '').trim().toLowerCase();
    if (remoteJobFolderPath) setRunnerJobFolderPath(remoteJobFolderPath);
    if (remoteUserRole) config.userRole = remoteUserRole;
    applyRemoteRunnerSettings(remoteConfig.settings || {});
};

/**
 * Apply cached config without any network calls.
 * Returns true if a fresh cache was found and applied.
 */
export const applyCachedConfig = () => {
    if (!isCacheFresh()) return false;
    const cached = readCachedConfig();
    if (!cached?.config) return false;
    applyRemotePayload(cached.config);
    return true;
};

/**
 * Pull runner job folder path and settings from the server (Technical Center) once per process.
 * Updates config.jobFolderPath, config.workspaceDir (…/jobFolder/.runner-workspace), and role/settings.
 * On success, writes to the persisted config cache so future CLI invocations can use local state.
 */
export const syncConfigFromServer = async () => {
    if (configSynced) return;
    configSynced = true;
    if (!getSessionUserId()) return;
    const ws = new WsClient();
    try {
        const { resolveRunnerHostOs } = await import('./resolveRunnerHostOs.js');
        const remoteConfig = await ws.request('runner.config.get', {
            userId: String(getSessionUserId()),
            hostOs: resolveRunnerHostOs()
        });
        applyRemotePayload(remoteConfig);
        writeCachedConfig({ remoteConfig, userId: getSessionUserId() });
    } catch {
        // server unreachable — try to fall back to cached config
        applyCachedConfig();
    } finally {
        try { ws.socket?.close(1000, 'sync-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
