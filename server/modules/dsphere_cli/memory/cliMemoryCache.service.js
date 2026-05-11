import pool from '../../../db.js';

const normalizeString = (value) => String(value || '').trim();
const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Upsert a batch of cache entries. Uses INSERT ... ON DUPLICATE KEY UPDATE
 * with last-write-wins semantics on the unique (workspace_id, cache_type, cache_key).
 */
export const syncCacheEntries = async ({ entries, userId, workspaceId }) => {
    const wsId = normalizeString(workspaceId);
    const uid = toNullableInt(userId);
    if (!wsId) throw Object.assign(new Error('workspaceId is required'), { code: 'bad_request' });
    if (!Array.isArray(entries) || entries.length === 0) return { upserted: 0 };

    const conn = await pool.getConnection();
    let upserted = 0;
    try {
        for (const entry of entries) {
            const cacheType = normalizeString(entry.cache_type || entry.cacheType);
            const cacheKey = normalizeString(entry.cache_key || entry.cacheKey);
            if (!cacheType || !cacheKey) continue;

            const payloadJson = typeof entry.payload_json === 'string'
                ? entry.payload_json
                : JSON.stringify(entry.payload_json ?? entry.payloadJson ?? {});
            const successCount = Math.max(0, Number.parseInt(String(entry.success_count ?? entry.successCount ?? 0), 10) || 0);
            const failCount = Math.max(0, Number.parseInt(String(entry.fail_count ?? entry.failCount ?? 0), 10) || 0);
            const sourceUrl = normalizeString(entry.source_url || entry.sourceUrl) || null;
            const targetLabel = normalizeString(entry.target_label || entry.targetLabel) || null;

            const [result] = await conn.execute(
                `INSERT INTO \`cli_memory_cache\`
                    (\`user_id\`, \`workspace_id\`, \`cache_type\`, \`cache_key\`,
                     \`payload_json\`, \`success_count\`, \`fail_count\`,
                     \`source_url\`, \`target_label\`, \`version\`, \`created_at\`, \`updated_at\`)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
                 ON DUPLICATE KEY UPDATE
                    \`payload_json\` = VALUES(\`payload_json\`),
                    \`success_count\` = VALUES(\`success_count\`),
                    \`fail_count\` = VALUES(\`fail_count\`),
                    \`source_url\` = VALUES(\`source_url\`),
                    \`target_label\` = VALUES(\`target_label\`),
                    \`version\` = \`version\` + 1,
                    \`updated_at\` = NOW()`,
                [uid, wsId, cacheType, cacheKey, payloadJson, successCount, failCount, sourceUrl, targetLabel]
            );
            if (result?.affectedRows > 0) upserted++;
        }
    } finally {
        conn.release();
    }
    return { upserted };
};

/**
 * List cache entries for a user (paginated). Used by the frontend Memory tab.
 */
export const listCacheEntries = async ({ userId, cacheType, limit = 100, offset = 0 }) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw Object.assign(new Error('userId is required'), { code: 'bad_request' });

    const lim = Math.min(500, Math.max(1, Number.parseInt(String(limit), 10) || 100));
    const off = Math.max(0, Number.parseInt(String(offset), 10) || 0);

    let sql = `SELECT c.*, u.name AS user_name FROM \`cli_memory_cache\` c LEFT JOIN \`users\` u ON u.id = c.user_id WHERE c.\`user_id\` = ?`;
    const params = [uid];
    if (cacheType) {
        sql += ` AND c.\`cache_type\` = ?`;
        params.push(normalizeString(cacheType));
    }
    sql += ` ORDER BY c.\`updated_at\` DESC LIMIT ? OFFSET ?`;
    params.push(lim, off);

    const [rows] = await pool.query(sql, params);
    return (rows || []).map(formatCacheRow);
};

export const listCacheEntriesPaged = async ({ userId, cacheType, page = 1, pageSize = 20 }) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw Object.assign(new Error('userId is required'), { code: 'bad_request' });
    const safePageSize = Math.min(500, Math.max(1, Number.parseInt(String(pageSize), 10) || 20));
    const safePage = Math.max(1, Number.parseInt(String(page), 10) || 1);
    const safeOffset = (safePage - 1) * safePageSize;

    let countSql = 'SELECT COUNT(*) AS total FROM `cli_memory_cache` c WHERE c.`user_id` = ?';
    const countParams = [uid];
    if (cacheType) {
        countSql += ' AND c.`cache_type` = ?';
        countParams.push(normalizeString(cacheType));
    }
    const [countRows] = await pool.query(countSql, countParams);
    const total = Number(countRows?.[0]?.total || 0);
    const data = await listCacheEntries({
        userId: uid,
        cacheType,
        limit: safePageSize,
        offset: safeOffset
    });
    return {
        data,
        pagination: {
            page: safePage,
            pageSize: safePageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / safePageSize))
        }
    };
};

/**
 * Pull cache entries newer than a given version (for CLI pull sync).
 */
export const pullCacheEntries = async ({ userId, workspaceId, sinceVersion = 0, limit = 500 }) => {
    const uid = toNullableInt(userId);
    const wsId = normalizeString(workspaceId);
    if (!wsId) throw Object.assign(new Error('workspaceId is required'), { code: 'bad_request' });

    const lim = Math.min(1000, Math.max(1, Number.parseInt(String(limit), 10) || 500));
    const since = Math.max(0, Number.parseInt(String(sinceVersion), 10) || 0);

    const [rows] = await pool.query(
        `SELECT * FROM \`cli_memory_cache\`
         WHERE \`workspace_id\` = ? AND (\`user_id\` = ? OR \`user_id\` IS NULL) AND \`version\` > ?
         ORDER BY \`version\` ASC LIMIT ?`,
        [wsId, uid, since, lim]
    );
    return (rows || []).map(formatCacheRow);
};

/**
 * Delete a single cache entry by ID (owner check).
 */
export const deleteCacheEntry = async ({ id, userId }) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw Object.assign(new Error('userId is required'), { code: 'bad_request' });
    const entryId = Number.parseInt(String(id), 10);
    if (!Number.isFinite(entryId)) throw Object.assign(new Error('Invalid id'), { code: 'bad_request' });

    const [result] = await pool.execute(
        `DELETE FROM \`cli_memory_cache\` WHERE \`id\` = ? AND \`user_id\` = ?`,
        [entryId, uid]
    );
    return { deleted: (result?.affectedRows || 0) > 0 };
};

/**
 * Share a success memory cache entry to other members by duplicating it with their user_id.
 * On conflict (same workspace_id + cache_type + cache_key), merges counts.
 */
export const shareCacheEntry = async ({ id, sourceUserId, targetUserIds }) => {
    const srcUid = toNullableInt(sourceUserId);
    if (srcUid == null) throw Object.assign(new Error('sourceUserId is required'), { code: 'bad_request' });
    if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) {
        throw Object.assign(new Error('targetUserIds is required'), { code: 'bad_request' });
    }
    const entryId = Number.parseInt(String(id), 10);
    if (!Number.isFinite(entryId)) throw Object.assign(new Error('Invalid id'), { code: 'bad_request' });

    const [sourceRows] = await pool.execute(
        `SELECT * FROM \`cli_memory_cache\` WHERE \`id\` = ? AND \`user_id\` = ?`,
        [entryId, srcUid]
    );
    const source = Array.isArray(sourceRows) ? sourceRows[0] : null;
    if (!source) throw Object.assign(new Error('Source entry not found'), { code: 'not_found' });
    if ((source.success_count || 0) <= 0) {
        throw Object.assign(new Error('Only entries with success count > 0 can be shared'), { code: 'bad_request' });
    }

    const conn = await pool.getConnection();
    let shared = 0;
    try {
        for (const tid of targetUserIds) {
            const targetUid = toNullableInt(tid);
            if (targetUid == null || targetUid === srcUid) continue;

            const payloadJson = typeof source.payload_json === 'string'
                ? source.payload_json
                : JSON.stringify(source.payload_json ?? {});

            const [result] = await conn.execute(
                `INSERT INTO \`cli_memory_cache\`
                    (\`user_id\`, \`workspace_id\`, \`cache_type\`, \`cache_key\`,
                     \`payload_json\`, \`success_count\`, \`fail_count\`,
                     \`source_url\`, \`target_label\`, \`version\`, \`created_at\`, \`updated_at\`)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
                 ON DUPLICATE KEY UPDATE
                    \`payload_json\` = VALUES(\`payload_json\`),
                    \`success_count\` = \`success_count\` + VALUES(\`success_count\`),
                    \`fail_count\` = \`fail_count\` + VALUES(\`fail_count\`),
                    \`source_url\` = VALUES(\`source_url\`),
                    \`target_label\` = VALUES(\`target_label\`),
                    \`version\` = \`version\` + 1,
                    \`updated_at\` = NOW()`,
                [targetUid, source.workspace_id, source.cache_type, source.cache_key,
                 payloadJson, source.success_count || 0, source.fail_count || 0,
                 source.source_url || null, source.target_label || null]
            );
            if (result?.affectedRows > 0) shared++;
        }
    } finally {
        conn.release();
    }
    return { shared };
};

/**
 * Find users who also have entries with the same cache_type + cache_key + workspace_id,
 * excluding the given user. Used to display the "shared with" list in the UI.
 */
export const getCacheEntrySharedUsers = async ({ id, userId }) => {
    const uid = toNullableInt(userId);
    if (uid == null) throw Object.assign(new Error('userId is required'), { code: 'bad_request' });
    const entryId = Number.parseInt(String(id), 10);
    if (!Number.isFinite(entryId)) throw Object.assign(new Error('Invalid id'), { code: 'bad_request' });

    const [sourceRows] = await pool.execute(
        `SELECT \`workspace_id\`, \`cache_type\`, \`cache_key\` FROM \`cli_memory_cache\` WHERE \`id\` = ? AND \`user_id\` = ?`,
        [entryId, uid]
    );
    const source = Array.isArray(sourceRows) ? sourceRows[0] : null;
    if (!source) return [];

    const [rows] = await pool.execute(
        `SELECT c.\`user_id\`, u.\`name\` AS user_name, u.\`avatar_url\` AS avatar_url
         FROM \`cli_memory_cache\` c
         LEFT JOIN \`users\` u ON u.\`id\` = c.\`user_id\`
         WHERE c.\`workspace_id\` = ? AND c.\`cache_type\` = ? AND c.\`cache_key\` = ? AND c.\`user_id\` != ?
         ORDER BY c.\`updated_at\` DESC`,
        [source.workspace_id, source.cache_type, source.cache_key, uid]
    );

    return (rows || []).map((r) => ({
        userId: r.user_id,
        userName: r.user_name ? String(r.user_name) : null,
        avatarUrl: r.avatar_url ? String(r.avatar_url) : null
    }));
};

function formatCacheRow(row) {
    let payloadJson = row.payload_json;
    if (typeof payloadJson === 'string') {
        try { payloadJson = JSON.parse(payloadJson); } catch { /* keep string */ }
    }
    return {
        id: typeof row.id === 'bigint' ? Number(row.id) : row.id,
        userId: row.user_id,
        userName: row.user_name ? String(row.user_name) : null,
        workspaceId: row.workspace_id,
        cacheType: row.cache_type,
        cacheKey: row.cache_key,
        payloadJson,
        successCount: row.success_count || 0,
        failCount: row.fail_count || 0,
        sourceUrl: row.source_url || null,
        targetLabel: row.target_label || null,
        version: typeof row.version === 'bigint' ? Number(row.version) : (row.version || 0),
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
    };
}
