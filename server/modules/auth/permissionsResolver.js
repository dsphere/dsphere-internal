import pool from '../../db.js';
import {
  resolveRolesForUser,
  splitPermissionsByPrefix,
  normalizePermissionKey,
} from '../../config/permissions.js';

/**
 * In-memory permission resolution cache (see document-prd/modules/access-control/architecture.md §3).
 * Cache key: `${tenantId}:${userId}` when tenant-aware, or plain userId for legacy single-tenant mode.
 * Entries auto-expire to tolerate one-off DB repair scripts that bypass app-level invalidation.
 */
/** @type {Map<string, { v: object, ts: number }>} */
const cache = new Map();
const PERMISSIONS_CACHE_TTL_MS = Math.max(
  5_000,
  Number.parseInt(String(process.env.PERMISSIONS_CACHE_TTL_MS || '60000'), 10) || 60000
);
let usersRoleIdColumnAvailability = null;
let usersRoleIdsColumnAvailability = null;
let usersRoleColumnAvailability = null;

const usersTableHasColumn = async (columnName) => {
  const [rows] = await pool.query(
    `SELECT 1
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = ?
      LIMIT 1`,
    [String(columnName || '').trim()]
  );
  return rows.length > 0;
};

const usersTableHasRoleIdColumn = async () => {
  if (typeof usersRoleIdColumnAvailability === 'boolean') return usersRoleIdColumnAvailability;
  try {
    usersRoleIdColumnAvailability = await usersTableHasColumn('role_id');
  } catch {
    usersRoleIdColumnAvailability = false;
  }
  return usersRoleIdColumnAvailability;
};

const usersTableHasRoleIdsColumn = async () => {
  if (typeof usersRoleIdsColumnAvailability === 'boolean') return usersRoleIdsColumnAvailability;
  try {
    usersRoleIdsColumnAvailability = await usersTableHasColumn('role_ids');
  } catch {
    usersRoleIdsColumnAvailability = false;
  }
  return usersRoleIdsColumnAvailability;
};

const usersTableHasRoleColumn = async () => {
  if (typeof usersRoleColumnAvailability === 'boolean') return usersRoleColumnAvailability;
  try {
    usersRoleColumnAvailability = await usersTableHasColumn('role');
  } catch {
    usersRoleColumnAvailability = false;
  }
  return usersRoleColumnAvailability;
};

/**
 * DB-resolved permission sets for the global API gate.
 * @param {string|number} cacheKey - `${tenantId}:${userId}` or just userId for legacy
 * @param {number|string} [rawUserId] - the actual numeric user id when cacheKey is composite
 */
export async function resolvePermissionsForUserCached(cacheKey, rawUserId) {
  // Support both single-arg legacy calls and new two-arg tenant-scoped calls
  const effectiveUserId = rawUserId !== undefined ? rawUserId : cacheKey;
  const id = Number(effectiveUserId);
  if (!Number.isFinite(id) || id <= 0) return null;

  const key = String(cacheKey);
  const hit = cache.get(key);
  if (hit) {
    if ((Date.now() - Number(hit.ts || 0)) <= PERMISSIONS_CACHE_TTL_MS) {
      return hit.v;
    }
    cache.delete(key);
  }

  // Extract tenantId from composite cacheKey (format: "tenantId:userId")
  // Fail-closed: tenantId is mandatory for permission resolution.
  // Supports both numeric tenant IDs and UUID/string tenant IDs.
  let tenantId = null;
  if (rawUserId !== undefined && typeof cacheKey === 'string' && cacheKey.includes(':')) {
    const lastColon = cacheKey.lastIndexOf(':');
    if (lastColon > 0) {
      const tidRaw = cacheKey.slice(0, lastColon).trim();
      if (tidRaw) {
        const tidNum = Number(tidRaw);
        tenantId = (Number.isFinite(tidNum) && tidNum > 0) ? tidNum : tidRaw;
      }
    }
  }
  if (tenantId == null) {
    console.warn('[permissionsResolver] tenantId is required but not provided in cacheKey:', cacheKey);
    return null;
  }

  const hasRoleIdColumn = await usersTableHasRoleIdColumn();
  const hasRoleIdsColumn = await usersTableHasRoleIdsColumn();
  const hasRoleColumn = await usersTableHasRoleColumn();
  const userSelectCols = ['id'];
  if (hasRoleIdsColumn) userSelectCols.push('role_ids');
  if (hasRoleIdColumn) userSelectCols.push('role_id');
  if (hasRoleColumn) userSelectCols.push('role');
  const [rows] = await pool.query(
    `SELECT ${userSelectCols.join(', ')} FROM users WHERE id = ? LIMIT 1`,
    [id]
  );
  if (!rows.length) return null;

  const { pageAccess, permissions } = await resolveRolesForUser(pool, rows[0], tenantId);
  const permsNorm = (Array.isArray(permissions) ? permissions : [])
    .map(normalizePermissionKey)
    .filter(Boolean);
  const { uiPermissions, apiPermissions } = splitPermissionsByPrefix(permsNorm);
  const v = {
    pageAccess: (Array.isArray(pageAccess) ? pageAccess : [])
      .map(normalizePermissionKey)
      .filter(Boolean),
    permissions: permsNorm,
    uiPermissions: uiPermissions.map(normalizePermissionKey).filter(Boolean),
    apiPermissions: apiPermissions.map(normalizePermissionKey).filter(Boolean),
  };

  cache.set(key, { v, ts: Date.now() });
  return v;
}

export function invalidatePermissionsCacheForUser(userId, tenantId = null) {
  const id = Number(userId);
  if (!Number.isFinite(id) || id <= 0) return;
  // Evict both legacy key (plain id) and tenant-scoped key
  cache.delete(id);
  cache.delete(String(id));
  if (tenantId) cache.delete(`${tenantId}:${id}`);
  // Also evict any key that ends with :id (catches all tenants for this user)
  const suffix = `:${id}`;
  for (const k of cache.keys()) {
    if (k.endsWith(suffix)) cache.delete(k);
  }
}

/** Call when any role row changes (permissions affect many users). */
export function clearPermissionsCache() {
  cache.clear();
}
