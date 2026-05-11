/**
 * Route Prefetcher — background validation of cached navigation routes.
 *
 * During runner idle ticks, validates cached routes by navigating to the
 * start URL and checking the first structural step(s). Stale routes are evicted.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../config.js';
import { resolveNavigationRouteCacheDir, classifyStepCategory } from './navigationRouteCache.js';

const PREFETCH_INTERVAL_MS = 30 * 60 * 1000;
const MAX_ROUTES_PER_RUN = 3;

let lastPrefetchAt = 0;

/**
 * Check if enough time has passed to run a prefetch cycle.
 */
export const shouldRunPrefetch = () => {
    if (!config.navigatorRoutePrefetchEnabled) return false;
    return (Date.now() - lastPrefetchAt) >= PREFETCH_INTERVAL_MS;
};

const recencyTimestamp = (entry) => {
    const fromJson = Date.parse(String(entry.data?.updatedAt || ''));
    if (Number.isFinite(fromJson)) return fromJson;
    return Number(entry.mtime) || 0;
};

/**
 * List all cached routes sorted by last-used recency.
 * @returns {Array<{ file: string, cacheKey: string, data: object, mtime: number }>}
 */
const listCachedRoutes = (workspaceDir) => {
    const cacheDir = resolveNavigationRouteCacheDir(workspaceDir);
    if (!fs.existsSync(cacheDir)) return [];

    const entries = [];
    try {
        for (const file of fs.readdirSync(cacheDir)) {
            if (!file.endsWith('.json')) continue;
            const filePath = path.join(cacheDir, file);
            try {
                const stat = fs.statSync(filePath);
                const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                entries.push({
                    file: filePath,
                    cacheKey: file.replace('.json', ''),
                    data,
                    mtime: stat.mtimeMs
                });
            } catch { /* skip corrupted entries */ }
        }
    } catch { /* cache dir unreadable */ }

    return entries.sort((a, b) => recencyTimestamp(b) - recencyTimestamp(a));
};

/**
 * Run first replayable (non-filter) step among the first two steps, if any.
 */
const executeFirstStructuralStep = async (route, bridgeClient) => {
    const steps = Array.isArray(route.route) ? route.route.slice(0, 2) : [];
    for (const step of steps) {
        if (!step?.action) continue;
        if (classifyStepCategory(step) === 'filter') continue;
        await bridgeClient.executeAction(step.action, { tabUrl: null, timeoutMs: 15_000 });
        return;
    }
};

/**
 * Validate a single cached route by navigating to its start URL and
 * checking the first structural step is still reachable when present.
 *
 * @param {object} route - Cached route data
 * @param {{ bridgeClient: object }} deps - Bridge client for navigation
 * @returns {Promise<boolean>} true if route is still valid
 */
const validateRoute = async (route, { bridgeClient }) => {
    if (!route?.route?.length || !route.startUrl) return false;

    try {
        await bridgeClient.executeAction(
            { type: 'goto', url: route.startUrl },
            { tabUrl: route.startUrl, timeoutMs: 30_000 }
        );

        await executeFirstStructuralStep(route, bridgeClient);
        return true;
    } catch {
        return false;
    }
};

/**
 * Run a prefetch cycle: validate top-N most recently used cached routes.
 * Evicts stale routes. Non-blocking — errors are caught and logged.
 *
 * @param {{ bridgeClient: object, workspaceDir: string, maxRoutes?: number, onLog?: function }} opts
 */
export const prefetchAndValidateRoutes = async ({
    bridgeClient,
    workspaceDir,
    maxRoutes = MAX_ROUTES_PER_RUN,
    onLog = () => {}
}) => {
    if (!config.navigatorRoutePrefetchEnabled) return;
    if (!workspaceDir || !bridgeClient) return;

    lastPrefetchAt = Date.now();
    const routes = listCachedRoutes(workspaceDir);
    const toValidate = routes.slice(0, maxRoutes);

    onLog(`route prefetch: validating ${toValidate.length} of ${routes.length} cached routes`);

    for (const entry of toValidate) {
        try {
            const valid = await validateRoute(entry.data, { bridgeClient });
            if (valid) {
                entry.data.lastValidatedAt = new Date().toISOString();
                fs.writeFileSync(entry.file, `${JSON.stringify(entry.data, null, 2)}\n`, 'utf8');
                onLog(`route ${entry.cacheKey}: valid`);
            } else {
                try { fs.unlinkSync(entry.file); } catch { /* best-effort */ }
                onLog(`route ${entry.cacheKey}: stale — evicted`);
            }
        } catch (err) {
            onLog(`route ${entry.cacheKey}: validation error (${err.message})`);
        }
    }
};
