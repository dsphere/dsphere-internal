/**
 * requireTenantFeature(featureKey) — middleware factory
 *
 * Returns a middleware that checks whether the resolved tenant's subscription plan
 * includes the requested feature (or has a per-tenant override).
 *
 * Resolution order:
 *   1. tenant_feature_overrides (highest priority — per-tenant)
 *   2. tenant_plan_features via tenants.plan_id (plan default)
 *   3. Deny (false / missing entry = feature not available)
 *
 * Responds with 403 when the feature is not available.
 * When no tenant is resolved (pre-migration / platform admin routes) the check passes.
 *
 * Usage:
 *   router.use('/api/qa', requireAuthenticatedActor, requireTenantFeature('qa_module'), qaRoutes);
 */

import pool from '../db.js';

/** @type {Map<string, { value: unknown, expiresAt: number }>} */
const featureCache = new Map();
const FEATURE_CACHE_TTL_MS = 60_000; // 1 minute

const resolveFeatureValue = async (tenantId, featureKey) => {
    const cacheKey = `${tenantId}:${featureKey}`;
    const hit = featureCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.value;

    // 1. Per-tenant override
    const [overrideRows] = await pool.execute(
        'SELECT `value` FROM `tenant_feature_overrides` WHERE `tenant_id` = ? AND `feature_key` = ? LIMIT 1',
        [tenantId, featureKey]
    );
    if (overrideRows.length) {
        const value = overrideRows[0].value;
        featureCache.set(cacheKey, { value, expiresAt: Date.now() + FEATURE_CACHE_TTL_MS });
        return value;
    }

    // 2. Plan feature default
    const [planRows] = await pool.execute(
        `SELECT tpf.value
         FROM tenant_plan_features tpf
         JOIN tenants t ON t.plan_id = tpf.plan_id
         WHERE t.id = ? AND tpf.feature_key = ?
         LIMIT 1`,
        [tenantId, featureKey]
    );
    const value = planRows.length ? planRows[0].value : false;
    featureCache.set(cacheKey, { value, expiresAt: Date.now() + FEATURE_CACHE_TTL_MS });
    return value;
};

/**
 * @param {string} featureKey
 * @returns {import('express').RequestHandler}
 */
export const requireTenantFeature = (featureKey) => async (req, res, next) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) {
        // No tenant context (dev / platform admin) — allow
        return next();
    }

    try {
        const value = await resolveFeatureValue(tenantId, featureKey);
        // A JSON `false`, `0`, `null`, or missing entry means the feature is not available
        const enabled = value === true || value === 1 || (typeof value === 'object' && value !== null && value !== false);
        if (!enabled) {
            return res.status(403).json({
                error: 'feature_not_available',
                featureKey,
                message: `Your subscription plan does not include access to: ${featureKey}`
            });
        }
        return next();
    } catch (err) {
        console.error('[requireTenantFeature] Error resolving feature:', err?.message || err);
        return next(); // fail-open to avoid blocking legitimate requests on cache errors
    }
};

export const clearFeatureCache = () => featureCache.clear();
