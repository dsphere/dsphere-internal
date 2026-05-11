/**
 * Per-user storage consumption for HR Employee Directory (tenant-scoped).
 * "Consumed" sums upload-backed bytes attributed to a user across tracked modules.
 * "Quota per user" = floor(tenant total quota bytes / subscription seat_count) when quota is enforced; otherwise null (unlimited).
 */

import pool from '../../db.js';
import { getTenantStorageQuotaState } from './storageQuota.service.js';
import { tenantUsesPlatformOssForPrimaryStorage } from './tenantPrimaryOss.service.js';

/**
 * @param {string} tenantId
 * @returns {Promise<{
 *   byUserId: Record<string, string>,
 *   perUserQuotaBytes: string | null,
 *   seatCount: number,
 *   unlimited: boolean
 * }>}
 */
export async function getMemberStorageDirectoryStats(tenantId) {
    if (!tenantId) {
        return { byUserId: {}, perUserQuotaBytes: null, seatCount: 1, unlimited: true };
    }

    const tid = String(tenantId);

    const quotaState = await getTenantStorageQuotaState(tid);
    const platformOss = await tenantUsesPlatformOssForPrimaryStorage(tid);
    const effectiveUnlimited = !platformOss || quotaState.unlimited;

    const [subRows] = await pool.execute(
        `SELECT seat_count
         FROM tenant_subscriptions
         WHERE tenant_id = ?
           AND status <> 'cancelled'
         ORDER BY created_at DESC
         LIMIT 1`,
        [tid]
    );
    const seatCount = Math.max(1, Number(subRows[0]?.seat_count) || 1);

    let perUserQuotaBytes = null;
    if (!effectiveUnlimited && quotaState.totalQuotaBytes) {
        const cap = BigInt(quotaState.totalQuotaBytes);
        const seats = BigInt(seatCount);
        perUserQuotaBytes = (cap / seats).toString();
    }

    const [rows] = await pool.execute(
        `
        SELECT uid AS user_id, SUM(part_bytes) AS consumed
        FROM (
            SELECT ta.uploaded_by AS uid, CAST(SUM(ta.file_size) AS UNSIGNED) AS part_bytes
            FROM ticket_attachments ta
            INNER JOIN tickets t ON t.id = ta.ticket_id
            INNER JOIN customers cu ON cu.id = t.customer_id
            WHERE cu.tenant_id = ?
              AND ta.uploaded_by IS NOT NULL
              AND ta.file_path IS NOT NULL
            GROUP BY ta.uploaded_by

            UNION ALL

            SELECT ka.uploaded_by AS uid, CAST(SUM(ka.file_size) AS UNSIGNED) AS part_bytes
            FROM knowledge_attachments ka
            INNER JOIN users u ON u.id = ka.uploaded_by
            WHERE u.tenant_id = ?
            GROUP BY ka.uploaded_by

            UNION ALL

            SELECT inv.user_id AS uid, CAST(SUM(inv.file_size) AS UNSIGNED) AS part_bytes
            FROM invoices inv
            INNER JOIN users u ON u.id = inv.user_id
            WHERE u.tenant_id = ?
              AND inv.file_path IS NOT NULL
              AND inv.file_size IS NOT NULL
            GROUP BY inv.user_id

            UNION ALL

            SELECT aca.user_id AS uid, CAST(SUM(aca.file_size) AS UNSIGNED) AS part_bytes
            FROM ai_chat_attachments aca
            INNER JOIN users u ON u.id = aca.user_id
            WHERE u.tenant_id = ?
              AND aca.oss_object_key IS NOT NULL
              AND aca.oss_object_key != ''
            GROUP BY aca.user_id

            UNION ALL

            SELECT em.user_id AS uid, CAST(SUM(ea.size) AS UNSIGNED) AS part_bytes
            FROM email_attachments ea
            INNER JOIN emails em ON em.id = ea.email_id
            INNER JOIN users u ON u.id = em.user_id
            WHERE u.tenant_id = ?
              AND ea.size IS NOT NULL
              AND ea.oss_path IS NOT NULL
              AND ea.oss_path != ''
            GROUP BY em.user_id

            UNION ALL

            SELECT c.user_id AS uid, CAST(SUM(c.file_size_bytes) AS UNSIGNED) AS part_bytes
            FROM dsphere_cli_client_configs c
            INNER JOIN users u ON u.id = c.user_id
            WHERE u.tenant_id = ?
              AND c.file_size_bytes IS NOT NULL
            GROUP BY c.user_id

            UNION ALL

            SELECT c.user_id AS uid, CAST(SUM(c.file_size_bytes) AS UNSIGNED) AS part_bytes
            FROM dsphere_browser_extension_configs c
            INNER JOIN users u ON u.id = c.user_id
            WHERE u.tenant_id = ?
              AND c.file_size_bytes IS NOT NULL
            GROUP BY c.user_id
        ) AS parts
        WHERE uid IS NOT NULL
        GROUP BY uid
        `,
        [tid, tid, tid, tid, tid, tid, tid]
    );

    /** @type {Record<string, string>} */
    const byUserId = {};
    for (const row of rows || []) {
        const uid = row.user_id != null ? String(row.user_id) : null;
        if (!uid) continue;
        const v = row.consumed;
        const n = v == null ? 0n : BigInt(String(v));
        byUserId[uid] = n.toString();
    }

    return {
        byUserId,
        perUserQuotaBytes,
        seatCount,
        unlimited: effectiveUnlimited,
    };
}
