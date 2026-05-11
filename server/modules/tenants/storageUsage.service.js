/**
 * Tenant storage usage aggregates (metered billing / profile UI).
 * Tenant-wide sums (workspace billable storage), not per-user ACL.
 * Only rows with persisted byte counts and upload-backed paths are included.
 */

import pool from '../../db.js';

/** Cached: local DBs may omit multi-tenant columns until migrations run. */
const tableColumnPresenceCache = new Map();

/**
 * @param {string} tableName
 * @param {string} columnName
 */
async function tableHasColumn(tableName, columnName) {
    const key = `${tableName}.${columnName}`;
    if (tableColumnPresenceCache.has(key)) return tableColumnPresenceCache.get(key);
    let resolved;
    try {
        const [rows] = await pool.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = ?
                AND COLUMN_NAME = ?
              LIMIT 1`,
            [tableName, columnName]
        );
        resolved = rows.length > 0;
    } catch {
        resolved = false;
    }
    tableColumnPresenceCache.set(key, resolved);
    return resolved;
}

function toBigIntBytes(row) {
    if (row == null) return 0n;
    const v = row.bytes ?? row.BYTES;
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v));
    const n = BigInt(String(v || '0'));
    return n;
}

async function sumBytes(sql, params) {
    try {
        const [[row]] = await pool.execute(sql, params);
        return toBigIntBytes(row);
    } catch (error) {
        // Some self-host/dev databases can lag behind optional module schema.
        // Storage usage should degrade gracefully instead of blocking subscription views.
        if (error?.code === 'ER_NO_SUCH_TABLE' || error?.code === 'ER_BAD_FIELD_ERROR') {
            return 0n;
        }
        throw error;
    }
}

/**
 * @param {string} tenantId
 * @returns {Promise<{ totalBytes: string, categories: Array<{ key: string, label: string, bytes: string }> }>}
 */
export async function getTenantStorageUsageSummary(tenantId) {
    if (!tenantId) {
        return { totalBytes: '0', categories: [] };
    }

    const tid = String(tenantId);
    const [
        hasCustomerTenantColumn,
        hasOrderDocumentsTenantColumn,
        hasOrdersTenantColumn,
    ] = await Promise.all([
        tableHasColumn('customers', 'tenant_id'),
        tableHasColumn('order_documents', 'tenant_id'),
        tableHasColumn('orders', 'tenant_id'),
    ]);

    const marketingDocsSql = hasCustomerTenantColumn
        ? `SELECT COALESCE(SUM(cmd.file_size), 0) AS bytes
             FROM customer_marketing_docs cmd
             LEFT JOIN customers c ON c.id = cmd.customer_id
             WHERE (c.tenant_id = ? OR (cmd.customer_id IS NULL AND cmd.tenant_id = ?))
               AND cmd.source_type = 'Upload'
               AND cmd.file_size IS NOT NULL`
        : `SELECT COALESCE(SUM(cmd.file_size), 0) AS bytes
             FROM customer_marketing_docs cmd
             WHERE cmd.tenant_id = ?
               AND cmd.source_type = 'Upload'
               AND cmd.file_size IS NOT NULL`;
    const marketingDocsParams = hasCustomerTenantColumn ? [tid, tid] : [tid];

    /** Prefer `order_documents.tenant_id`; else `orders.tenant_id`; else `customers.tenant_id`; else 0. */
    let orderDocsSql;
    let orderDocsParams;
    if (hasOrderDocumentsTenantColumn) {
        orderDocsSql = `SELECT COALESCE(SUM(od.file_size), 0) AS bytes
             FROM order_documents od
             WHERE od.tenant_id = ?
               AND od.source_type = 'Upload'
               AND od.file_path IS NOT NULL
               AND od.file_size IS NOT NULL`;
        orderDocsParams = [tid];
    } else if (hasOrdersTenantColumn) {
        orderDocsSql = `SELECT COALESCE(SUM(od.file_size), 0) AS bytes
             FROM order_documents od
             INNER JOIN orders o ON o.id = od.order_id
             WHERE o.tenant_id = ?
               AND od.source_type = 'Upload'
               AND od.file_path IS NOT NULL
               AND od.file_size IS NOT NULL`;
        orderDocsParams = [tid];
    } else if (hasCustomerTenantColumn) {
        orderDocsSql = `SELECT COALESCE(SUM(od.file_size), 0) AS bytes
             FROM order_documents od
             INNER JOIN orders o ON o.id = od.order_id
             INNER JOIN customers c ON c.id = o.customer_id
             WHERE c.tenant_id = ?
               AND od.source_type = 'Upload'
               AND od.file_path IS NOT NULL
               AND od.file_size IS NOT NULL`;
        orderDocsParams = [tid];
    } else {
        orderDocsSql = 'SELECT CAST(0 AS DECIMAL(38,0)) AS bytes';
        orderDocsParams = [];
    }

    const [
        marketingBytes,
        projectDocsBytes,
        deliveryAttachBytes,
        meetingAudioBytes,
        orderDocBytes,
        ticketAttachBytes,
        knowledgeAttachBytes,
        roadmapAttachBytes,
        releaseDocBytes,
        invoiceBytes,
        emailAttachBytes,
        aiChatBytes,
        cliPkgBytes,
        extPkgBytes,
    ] = await Promise.all([
        sumBytes(marketingDocsSql, marketingDocsParams),
        sumBytes(
            `SELECT COALESCE(SUM(pd.file_size), 0) AS bytes
             FROM project_documents pd
             INNER JOIN sales_project p ON p.id = pd.project_id
             WHERE p.tenant_id = ?
               AND pd.source_type = 'Upload'
               AND pd.file_path IS NOT NULL
               AND pd.file_size IS NOT NULL`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(pda.file_size), 0) AS bytes
             FROM project_delivery_phase_attachments pda
             INNER JOIN sales_project p ON p.id = pda.project_id
             WHERE p.tenant_id = ?
               AND pda.file_path IS NOT NULL
               AND pda.file_size IS NOT NULL`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(mm.audio_size_bytes), 0) AS bytes
             FROM meeting_minutes mm
             INNER JOIN sales_project p ON p.id = mm.project_id
             WHERE p.tenant_id = ?
               AND mm.audio_size_bytes IS NOT NULL`,
            [tid],
        ),
        sumBytes(orderDocsSql, orderDocsParams),
        sumBytes(
            `SELECT COALESCE(SUM(ta.file_size), 0) AS bytes
             FROM ticket_attachments ta
             INNER JOIN tickets t ON t.id = ta.ticket_id
             WHERE t.tenant_id = ?
               AND ta.file_path IS NOT NULL`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(ka.file_size), 0) AS bytes
             FROM knowledge_attachments ka
             INNER JOIN knowledge_entries ke ON ke.id = ka.entry_id
             INNER JOIN users u ON u.id = ke.author_id
             WHERE u.tenant_id = ?
               AND ka.file_path IS NOT NULL
               AND ke.deleted_at IS NULL`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(ra.file_size), 0) AS bytes
             FROM roadmap_attachments ra
             INNER JOIN product_roadmaps pr ON pr.id = ra.roadmap_id
             LEFT JOIN users u_eng ON u_eng.id = pr.engineer_owner_id
             LEFT JOIN users u_proj ON u_proj.id = pr.project_owner_id
             LEFT JOIN users u_own ON u_own.id = pr.owner_id
             LEFT JOIN users u_created ON u_created.id = pr.created_by
             WHERE ra.file_path IS NOT NULL
               AND ra.file_size IS NOT NULL
               AND (u_eng.tenant_id = ?
                 OR u_proj.tenant_id = ?
                 OR u_own.tenant_id = ?
                 OR u_created.tenant_id = ?)`,
            [tid, tid, tid, tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(rd.file_size), 0) AS bytes
             FROM release_documents rd
             INNER JOIN release_history rh ON rh.id = rd.release_id
             LEFT JOIN users u_creator ON u_creator.id = rh.created_by
             LEFT JOIN users u_mgr ON u_mgr.id = rh.manager_id
             WHERE rd.source_type = 'Upload'
               AND rd.file_path IS NOT NULL
               AND rd.file_size IS NOT NULL
               AND (u_creator.tenant_id = ? OR u_mgr.tenant_id = ?)`,
            [tid, tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(inv.file_size), 0) AS bytes
             FROM invoices inv
             INNER JOIN users u ON u.id = inv.user_id
             WHERE u.tenant_id = ?
               AND inv.file_path IS NOT NULL
               AND inv.file_size IS NOT NULL`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(ea.size), 0) AS bytes
             FROM email_attachments ea
             INNER JOIN emails em ON em.id = ea.email_id
             INNER JOIN users u ON u.id = em.user_id
             WHERE u.tenant_id = ?
               AND ea.size IS NOT NULL
               AND ea.oss_path IS NOT NULL
               AND ea.oss_path != ''`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(aca.file_size), 0) AS bytes
             FROM ai_chat_attachments aca
             INNER JOIN users u ON u.id = aca.user_id
             WHERE u.tenant_id = ?
               AND aca.oss_object_key IS NOT NULL
               AND aca.oss_object_key != ''`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(c.file_size_bytes), 0) AS bytes
             FROM dsphere_cli_client_configs c
             INNER JOIN users u ON u.id = c.user_id
             WHERE u.tenant_id = ?
               AND c.file_size_bytes IS NOT NULL`,
            [tid],
        ),
        sumBytes(
            `SELECT COALESCE(SUM(c.file_size_bytes), 0) AS bytes
             FROM dsphere_browser_extension_configs c
             INNER JOIN users u ON u.id = c.user_id
             WHERE u.tenant_id = ?
               AND c.file_size_bytes IS NOT NULL`,
            [tid],
        ),
    ]);

    const categories = [
        { key: 'marketing_docs', label: 'Marketing Documents', bytes: marketingBytes },
        { key: 'sales_project_documents', label: 'Sales Project Documents', bytes: projectDocsBytes },
        { key: 'project_delivery_attachments', label: 'Project Delivery Attachments', bytes: deliveryAttachBytes },
        { key: 'meeting_recordings', label: 'Meeting Recordings', bytes: meetingAudioBytes },
        { key: 'order_documents', label: 'Order Documents', bytes: orderDocBytes },
        { key: 'ticket_attachments', label: 'Ticket Attachments', bytes: ticketAttachBytes },
        { key: 'knowledge_attachments', label: 'Knowledge Base Files', bytes: knowledgeAttachBytes },
        { key: 'roadmap_attachments', label: 'Roadmap Attachments', bytes: roadmapAttachBytes },
        { key: 'release_documents', label: 'Release Documents', bytes: releaseDocBytes },
        { key: 'expense_invoices', label: 'Expense Invoice Files', bytes: invoiceBytes },
        { key: 'email_attachments', label: 'Email Attachments', bytes: emailAttachBytes },
        { key: 'ai_chat_uploads', label: 'AI Chat Uploads', bytes: aiChatBytes },
        { key: 'cli_runner_packages', label: 'CLI Runner Packages', bytes: cliPkgBytes },
        { key: 'browser_extension_packages', label: 'Browser Extension Packages', bytes: extPkgBytes },
    ];

    const totalBytes = categories.reduce((acc, c) => acc + c.bytes, 0n);

    return {
        totalBytes: totalBytes.toString(),
        categories: categories.map((c) => ({
            key: c.key,
            label: c.label,
            bytes: c.bytes.toString(),
        })),
    };
}
