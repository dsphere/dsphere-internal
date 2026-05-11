import pool from '../../db.js';

const MAX_DETAILS_LEN = 48 * 1024;
const MAX_QUERY_LEN = 2048;

const shouldRedactKey = (key) => {
    if (!key) return true;
    const k = String(key);
    if (/^x-op-action-code$/i.test(k)) return true;
    return /secret|password|token|access_key|credential|authorization|cookie/i.test(k);
};

/**
 * @param {unknown} value
 * @returns {unknown}
 */
export const redactForAuditLog = (value) => {
    if (value == null) return null;
    if (Array.isArray(value)) return value.map((v) => redactForAuditLog(v));
    if (typeof value === 'object') {
        const out = {};
        for (const k of Object.keys(value)) {
            if (shouldRedactKey(k)) {
                out[k] = '***REDACTED***';
            } else {
                out[k] = redactForAuditLog(value[k]);
            }
        }
        return out;
    }
    if (typeof value === 'string' && value.length > 2000) return `${value.slice(0, 2000)}…`;
    return value;
};

/**
 * @param {string} method
 * @param {string} fullPath
 * @returns {string}
 */
export const resolveActionLabel = (method, fullPath) => {
    const p0 = (fullPath || '').split('?')[0] || '';
    const m = String(method || '').toUpperCase();

    if (p0.includes('/confirmations/action') && m === 'POST') return 'Request Action Code';
    if (p0.includes('/audit-logs') && m === 'GET') return 'List Audit Log';
    if (p0.includes('/audit/activity') && m === 'POST') return 'Record Page Activity';
    if (p0.includes('/stats') && m === 'GET') return 'Get Platform Stats';
    if (/\/tenants$/.test(p0) && m === 'GET') return 'List Tenants';
    if (p0.includes('/tenants/') && p0.includes('/members') && m === 'GET') return 'List Tenant Members';
    if (p0.includes('/tenants/') && m === 'PUT') return 'Update Tenant';
    if (p0.includes('/tenants/') && m === 'DELETE') return 'Delete Tenant';
    if (p0.includes('/tenants/') && m === 'GET' && !p0.includes('/members')) return 'Get Tenant';
    if (/\/tenants$/.test(p0) && m === 'POST') return 'Create Tenant';
    if (p0.includes('impersonate') && m === 'POST' && p0.includes('redeem')) return 'Redeem Impersonation';
    if (p0.includes('impersonate') && m === 'POST') return 'Issue Impersonation';
    if (p0.includes('/client-nav-catalog') && m === 'GET') return 'Get Client Nav Catalog';
    if (p0.includes('/plans/') && p0.includes('/features') && m === 'PUT') return 'Update Plan Features';
    if (p0.includes('/plans/') && p0.includes('/menu-policy') && m === 'PUT') return 'Update Plan Menu Policy';
    if (p0.includes('/plans/') && m === 'PUT') return 'Update Plan';
    if (/\/plans$/.test(p0) && m === 'GET') return 'List Plans';
    if (/\/plans$/.test(p0) && m === 'POST') return 'Create Plan';
    if (p0.includes('/invoices') && m === 'GET') return 'List Invoice Requests';
    if (p0.includes('/invoices/') && m === 'PATCH') return 'Update Invoice Request';
    if (p0.includes('/invoices/') && p0.includes('upload') && m === 'POST') return 'Upload Invoice File';
    if (/\/op-users$/.test(p0) && m === 'GET') return 'List Operation Users';
    if (/\/op-users$/.test(p0) && m === 'POST') return 'Create Operation User';
    if (p0.includes('/op-users/') && m === 'PUT') return 'Update Operation User';
    if (p0.includes('/op-users/') && m === 'DELETE') return 'Delete Operation User';
    if (p0.includes('/oss-buckets/') && m === 'GET') return 'Get OSS Bucket';
    if (/\/oss-buckets$/.test(p0) && m === 'GET') return 'List OSS Buckets';
    if (/\/oss-buckets$/.test(p0) && m === 'POST') return 'Create OSS Bucket';
    if (p0.includes('/oss-buckets/') && m === 'PUT') return 'Update OSS Bucket';
    if (p0.includes('/oss-buckets/') && p0.includes('enabled') && m === 'PATCH') return 'Set OSS Bucket Enabled';
    if (p0.includes('/ai-model-configs/') && m === 'GET') return 'Get AI Model Config';
    if (/\/ai-model-configs$/.test(p0) && m === 'GET') return 'List AI Model Configs';
    if (/\/ai-model-configs$/.test(p0) && m === 'POST') return 'Create AI Model Config';
    if (p0.includes('/ai-model-configs/') && m === 'PUT') return 'Update AI Model Config';
    if (p0.includes('/ai-model-configs/') && p0.includes('enabled') && m === 'PATCH') return 'Set AI Model Config Enabled';
    return `${m} ${p0.replace(/.*\/api\/platform-admin/, '') || p0}`.trim();
};

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {number} startMs
 * @param {string} [overrides]
 */
const buildHttpDetailsJson = (req) => {
    const body = req.body;
    if (body != null && typeof body === 'object' && !Buffer.isBuffer(body)) {
        return JSON.stringify(redactForAuditLog(body));
    }
    return null;
};

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {number} startMs
 * @param {object} [opts]
 * @param {import('http').IncomingMessage} [opts.localsMeta]
 */
export const insertHttpAuditLog = async (req, res, startMs) => {
    const pa = res.locals?.platformAudit;
    const summary = pa?.summary != null ? String(pa.summary).slice(0, 512) : null;
    const actionLabelOverride = pa?.actionLabel != null ? String(pa.actionLabel) : null;
    const op = req.opPlatformUser;
    if (!op) return;
    const fullPath = `${req.baseUrl || ''}${req.path || ''}` || (req.originalUrl || '').split('?')[0] || '';
    const method = String(req.method || 'GET');
    const actionLabel = actionLabelOverride || resolveActionLabel(method, fullPath);
    const qs = String(req.url || '').includes('?') ? (req.url || '').split('?').slice(1).join('?') : '';
    const qsCapped = qs.length > MAX_QUERY_LEN ? `${qs.slice(0, MAX_QUERY_LEN)}…` : qs;
    let detailsJson = buildHttpDetailsJson(req) || null;
    if (pa?.details != null) {
        const extra = redactForAuditLog(pa.details);
        try {
            const merged = detailsJson ? { ...JSON.parse(detailsJson), ...extra } : extra;
            detailsJson = JSON.stringify(merged);
        } catch {
            detailsJson = JSON.stringify(extra);
        }
    }
    if (detailsJson && detailsJson.length > MAX_DETAILS_LEN) {
        detailsJson = `${detailsJson.slice(0, MAX_DETAILS_LEN)}…`;
    }
    const duration = Math.max(0, Date.now() - startMs);
    const ip = req.ip || req.connection?.remoteAddress || null;
    const ua = String(req.get('user-agent') || '').slice(0, 512) || null;
    const requestId = req.requestId != null ? String(req.requestId).slice(0, 64) : null;
    const statusCode = res.statusCode;
    const actor = String(op.displayName || '').slice(0, 255) || 'Admin';
    try {
        await pool.query(
            `INSERT INTO operation_platform_admin_audit_log
             (op_user_id, actor_display_name, source, action_label, summary, http_method, path, query_string, status_code, duration_ms, ip, user_agent, request_id, details_json)
             VALUES (?, ?, 'http', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                op.id,
                actor,
                actionLabel,
                summary,
                method,
                fullPath,
                qsCapped || null,
                statusCode,
                duration,
                ip,
                ua,
                requestId,
                detailsJson
            ]
        );
    } catch (e) {
        console.error('[platformAdminAuditLog] insert failed', e);
    }
};

const ALLOWED_PAGE_KEYS = new Set([
    'overview',
    'tenants',
    'tenant',
    'plans',
    'storage',
    'invoices',
    'invoice-requests',
    'users',
    'audit',
    'admin-users',
]);

/**
 * @param {import('express').Request} req
 * @param {{ pageKey?: string, tenantId?: string, tab?: string }} body
 */
export const insertPageActivityAudit = async (req, body) => {
    const op = req.opPlatformUser;
    if (!op) {
        const e = new Error('Unauthorized');
        e.statusCode = 401;
        throw e;
    }
    const key = String(body?.pageKey || body?.key || '').trim();
    if (!ALLOWED_PAGE_KEYS.has(key)) {
        const e = new Error('Invalid page key');
        e.statusCode = 400;
        throw e;
    }
    const titleCase = (s) => s.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    let summary = `Viewed ${titleCase(key)}`;
    if (key === 'tenant' && (body.tenantId || body.tab)) {
        summary = `Viewed tenant${body.tab ? ` (${String(body.tab)})` : ''}`;
    }
    const pathKey = `page/${key}${body.tenantId ? `/${body.tenantId}` : ''}${body.tab ? `/${body.tab}` : ''}`.slice(0, 512);
    const detailsJson = JSON.stringify(redactForAuditLog({ pageKey: key, tenantId: body.tenantId, tab: body.tab }));
    const ip = req.ip || req.connection?.remoteAddress || null;
    const ua = String(req.get('user-agent') || '').slice(0, 512) || null;
    const rid = req.requestId != null ? String(req.requestId).slice(0, 64) : null;
    try {
        await pool.query(
            `INSERT INTO operation_platform_admin_audit_log
             (op_user_id, actor_display_name, source, action_label, summary, http_method, path, query_string, status_code, duration_ms, ip, user_agent, request_id, details_json)
             VALUES (?, ?, 'page', 'View Page', ?, NULL, ?, NULL, 200, NULL, ?, ?, ?, ?)`,
            [op.id, String(op.displayName || '').slice(0, 255) || 'Admin', summary, pathKey, ip, ua, rid, detailsJson]
        );
    } catch (e) {
        console.error('[platformAdminAuditLog] page insert failed', e);
    }
    return { ok: true };
};

/**
 * @param {object} q
 * @param {string} [q.opUserId]
 * @param {string} [q.from]
 * @param {string} [q.to]
 * @param {string} [q.source]
 * @param {string} [q.page]
 * @param {string} [q.pageSize]
 */
export const listAdminAuditLogs = async (q) => {
    const page = Math.max(1, parseInt(String(q.page || '1'), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(q.pageSize || '20'), 10) || 20));
    const offset = (page - 1) * pageSize;
    const cond = [];
    const args = [];
    if (q.opUserId) {
        cond.push('op_user_id = ?');
        args.push(parseInt(String(q.opUserId), 10));
    }
    if (q.source) {
        cond.push('source = ?');
        args.push(String(q.source));
    }
    if (q.from) {
        cond.push('created_at >= ?');
        args.push(new Date(String(q.from)));
    }
    if (q.to) {
        cond.push('created_at <= ?');
        args.push(new Date(String(q.to)));
    }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS c FROM operation_platform_admin_audit_log ${where}`,
        args
    );
    const total = Number(countRows[0]?.c || 0);
    const [rows] = await pool.query(
        `SELECT id, op_user_id, actor_display_name, source, action_label, summary, http_method, path, query_string,
                status_code, duration_ms, ip, user_agent, request_id, details_json, created_at
         FROM operation_platform_admin_audit_log
         ${where}
         ORDER BY id DESC
         LIMIT ? OFFSET ?`,
        [...args, pageSize, offset]
    );
    return {
        rows: rows.map((r) => ({
            id: r.id,
            op_user_id: r.op_user_id,
            actor_display_name: r.actor_display_name,
            source: r.source,
            action_label: r.action_label,
            summary: r.summary,
            http_method: r.http_method,
            path: r.path,
            query_string: r.query_string,
            status_code: r.status_code,
            duration_ms: r.duration_ms,
            ip: r.ip,
            user_agent: r.user_agent,
            request_id: r.request_id,
            details_json: r.details_json,
            created_at: r.created_at
        })),
        total,
        page,
        pageSize
    };
};
