/**
 * resolveTenantFromHost middleware
 *
 * Extracts tenant identity from:
 *   1. Subdomain of req.hostname  (acme.dsphere.com → slug="acme")
 *   2. X-Tenant-Slug request header (CLI / API clients that cannot use subdomains)
 *   3. Session cookie tenantId    (already-logged-in browser sessions)
 *
 * Sets req.resolvedTenant = { id, slug, name, status } when found.
 * If the tenant is suspended, returns 403.
 * If no tenant signal is present (e.g. localhost dev, platform admin) continues without a resolved tenant.
 */

import pool from '../db.js';

/**
 * Extract a slug from a subdomain.
 * Expects format: slug.dsphere.com  (exactly one level before the primary domain).
 * Returns null if the hostname has ≤1 segments or looks like localhost.
 */
const extractSlugFromHostname = (hostname) => {
    const host = String(hostname || '').split(':')[0].toLowerCase().trim();
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
    const parts = host.split('.');
    if (parts.length < 2) return null;
    // The subdomain is the first segment; ignore www as it is not a tenant slug
    const sub = parts[0];
    if (!sub || sub === 'www' || sub === 'api') return null;
    return sub;
};

/** @type {Map<string, { tenant: object|null, expiresAt: number }>} */
const slugCache = new Map();
const SLUG_CACHE_TTL_MS = 60_000; // 1 minute

const resolveTenantBySlug = async (slug) => {
    const normalizedSlug = String(slug || '').toLowerCase().trim();
    if (!normalizedSlug) return null;

    const hit = slugCache.get(normalizedSlug);
    if (hit && hit.expiresAt > Date.now()) return hit.tenant;

    const [rows] = await pool.execute(
        'SELECT `id`, `slug`, `name`, `status` FROM `tenants` WHERE `slug` = ? LIMIT 1',
        [normalizedSlug]
    );
    const tenant = rows.length ? rows[0] : null;
    slugCache.set(normalizedSlug, { tenant, expiresAt: Date.now() + SLUG_CACHE_TTL_MS });
    return tenant;
};

const resolveTenantById = async (tenantId) => {
    if (!tenantId) return null;
    const [rows] = await pool.execute(
        'SELECT `id`, `slug`, `name`, `status` FROM `tenants` WHERE `id` = ? LIMIT 1',
        [tenantId]
    );
    return rows.length ? rows[0] : null;
};

const resolveTenantByIdentityHeaders = async (req) => {
    const tenantIdHeader = String(req.headers['x-tenant-id'] || '').trim();
    if (!tenantIdHeader) return null;

    const actorUserId = req.auth?.userId != null
        ? String(req.auth.userId).trim()
        : String(req.headers['x-user-id'] || '').trim();
    if (!actorUserId) return null;

    const [rows] = await pool.execute(
        'SELECT `tenant_id` FROM `users` WHERE `id` = ? LIMIT 1',
        [actorUserId]
    );
    const userTenantId = rows.length ? String(rows[0]?.tenant_id || '').trim() : '';
    if (!userTenantId || userTenantId !== tenantIdHeader) return null;

    return resolveTenantById(tenantIdHeader);
};

export const resolveTenantFromHost = async (req, res, next) => {
    try {
        let tenant = null;

        // 1. Subdomain
        const slugFromHost = extractSlugFromHostname(req.hostname);
        if (slugFromHost) {
            tenant = await resolveTenantBySlug(slugFromHost);
        }

        // 2. X-Tenant-Slug header (CLI / API — overrides subdomain if both present)
        const headerSlug = String(req.headers['x-tenant-slug'] || '').trim();
        if (!tenant && headerSlug) {
            tenant = await resolveTenantBySlug(headerSlug);
        }

        // 3. Session cookie tenantId (set by attachAuthHeadersFromSessionCookie before this middleware)
        if (!tenant && req.auth?.tenantId) {
            tenant = await resolveTenantById(req.auth.tenantId);
        }

        // 4. Explicit tenant header from trusted clients (e.g. browser extension),
        // guarded by userId -> users.tenant_id match to prevent spoofing.
        if (!tenant) {
            tenant = await resolveTenantByIdentityHeaders(req);
        }

        if (tenant) {
            if (tenant.status === 'suspended') {
                return res.status(403).json({
                    error: 'tenant_suspended',
                    message: 'This tenant account has been suspended'
                });
            }
            req.resolvedTenant = tenant;
        }

        return next();
    } catch (err) {
        console.error('[resolveTenantFromHost] Error:', err?.message || err);
        return next(); // fail-open: don't break requests if tenant lookup fails
    }
};

export const clearTenantSlugCache = () => slugCache.clear();
