import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { getSessionUserId } from '../sessionStore.js';

const CACHE_FILE_NAME = '.runner-config-cache.json';
const DEFAULT_TTL_MS = 5 * 60 * 1000;

const resolveCachePath = () => path.join(config.workspaceDir, CACHE_FILE_NAME);

const ttlMs = () => {
    const envVal = Number(process.env.DSPHERE_CONFIG_CACHE_TTL_MS);
    return Number.isFinite(envVal) && envVal > 0 ? envVal : DEFAULT_TTL_MS;
};

/**
 * Read the persisted config cache. Returns null if the file is missing or unparseable.
 */
export const readCachedConfig = () => {
    try {
        const raw = fs.readFileSync(resolveCachePath(), 'utf8');
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return null;
        return data;
    } catch {
        return null;
    }
};

/**
 * Write the config cache to disk. Scrubs settings.claudeApiKey before
 * persisting so the plaintext runner credential never reaches disk
 * (the runner re-fetches it from the server every config poll).
 *
 * @param {{ remoteConfig: object, userId?: string, workspaceId?: string }} payload
 */
export const writeCachedConfig = ({ remoteConfig, userId, workspaceId }) => {
    try {
        const dir = path.dirname(resolveCachePath());
        fs.mkdirSync(dir, { recursive: true });
        const sanitized = remoteConfig && typeof remoteConfig === 'object'
            ? {
                ...remoteConfig,
                // Only clone+scrub when settings is an object. Primitive or
                // missing settings carries no claudeApiKey to scrub, so pass
                // through verbatim.
                settings: remoteConfig.settings && typeof remoteConfig.settings === 'object'
                    ? { ...remoteConfig.settings }
                    : remoteConfig.settings
            }
            : remoteConfig;
        if (sanitized?.settings && typeof sanitized.settings === 'object') {
            delete sanitized.settings.claudeApiKey;
        }
        const data = {
            config: sanitized,
            lastSync: new Date().toISOString(),
            userId: userId || getSessionUserId() || '',
            workspaceId: workspaceId || config.workspaceDir || ''
        };
        fs.writeFileSync(resolveCachePath(), JSON.stringify(data, null, 2), 'utf8');
    } catch {
        // best-effort — do not block CLI on cache write failure
    }
};

/**
 * Returns true when the cache exists and is within TTL for the current user/workspace.
 */
export const isCacheFresh = () => {
    const cached = readCachedConfig();
    if (!cached?.lastSync) return false;
    const age = Date.now() - new Date(cached.lastSync).getTime();
    if (age > ttlMs()) return false;
    if (cached.userId && getSessionUserId() && String(cached.userId) !== String(getSessionUserId())) return false;
    return true;
};

/**
 * Return the ISO timestamp of the last successful sync, or null.
 */
export const lastSyncTimestamp = () => {
    const cached = readCachedConfig();
    return cached?.lastSync || null;
};
