import { randomUUID } from 'crypto';
import pool from '../../db.js';
import { getOSSClientForTenant, uploadToOSS } from '../../utils/ossClient.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';

const MANUAL_GENERATION_ENABLED = String(process.env.MANUAL_GENERATION_ENABLED || 'true').toLowerCase() !== 'false';
const MANUAL_GROUNDING_ENABLED = String(process.env.MANUAL_GROUNDING_ENABLED || 'true').toLowerCase() !== 'false';

const normalizeLower = (value) => String(value || '').trim().toLowerCase();

const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isFinite(parsed) ? parsed : null;
};

const toNonNegativeInt = (value, fallback = 0) => {
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isFinite(parsed) || parsed < 0) return fallback;
    return parsed;
};

const parseJsonSafe = (value) => {
    if (!value) return null;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
};

const normalizeStoragePath = (value) => String(value || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');

const fetchTextBestEffort = async (url) => {
    if (!url) return '';
    try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) return '';
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        const response = await fetch(parsed.toString(), {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': 'dsphere-manual-service/1.0',
                Accept: 'application/json,text/plain,*/*'
            }
        });
        clearTimeout(timeout);
        if (!response.ok) return '';
        const body = await response.text();
        return String(body || '').trim();
    } catch {
        return '';
    }
};

const resolveTenantIdFromUserId = async (uid) => {
    const id = toNullableInt(uid);
    if (!id) return null;
    const [[urow]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [id]);
    return urow?.tenant_id ? String(urow.tenant_id) : null;
};

const readStorageText = async ({ filePath, fileUrl, tenantId = null }) => {
    const normalizedPath = normalizeStoragePath(filePath);
    const normalizedUrl = String(fileUrl || '').trim();
    if (normalizedPath) {
        try {
            const client = await getOSSClientForTenant(tenantId);
            if (client) {
                const object = await client.get(normalizedPath);
                const data = object?.content;
                if (typeof data === 'string') return data.trim();
                if (Buffer.isBuffer(data)) return data.toString('utf8').trim();
            }
        } catch {
            // Fall through to URL fetch.
        }
    }
    if (normalizedUrl) {
        return fetchTextBestEffort(normalizedUrl);
    }
    return '';
};

const persistManualFilesToOSS = async ({ job, manualMarkdown, manualContextJson }) => {
    const jobId = String(job?.id || randomUUID()).trim();
    const lineKey = String(job?.productLineName || job?.productLineId || 'product-line')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '') || 'product-line';
    const folder = `product-manuals/${lineKey}/${jobId}`;
    const markdownText = String(manualMarkdown || '').trim();
    const contextObject = manualContextJson && typeof manualContextJson === 'object'
        ? manualContextJson
        : {};
    const contextText = JSON.stringify(contextObject, null, 2);
    if (!markdownText) throw new Error('manual markdown content is required');

    const triggerUid = toNullableInt(job?.triggered_by ?? job?.triggeredBy);
    let manualTenantId = null;
    if (triggerUid) {
        const [[urow]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [triggerUid]);
        manualTenantId = urow?.tenant_id ? String(urow.tenant_id) : null;
    }
    const mdBuf = Buffer.from(markdownText, 'utf8');
    const ctxBuf = Buffer.from(contextText, 'utf8');
    await throwIfStorageQuotaExceeded(manualTenantId, mdBuf.length + ctxBuf.length);

    const markdownUpload = await uploadToOSS(mdBuf, `${jobId}_PRODUCT_MANUAL.md`, folder, manualTenantId);
    const contextUpload = await uploadToOSS(ctxBuf, `${jobId}_PRODUCT_MANUAL.context.json`, folder, manualTenantId);

    return {
        markdown: {
            filePath: markdownUpload?.path || null,
            fileUrl: markdownUpload?.url || null
        },
        context: {
            filePath: contextUpload?.path || null,
            fileUrl: contextUpload?.url || null
        }
    };
};

const normalizeManualRow = (row) => ({
    id: row.id,
    productLineId: row.product_line_id,
    productLineName: row.product_line_name,
    title: row.title,
    manualMarkdown: row.manual_markdown || '',
    manualContextJson: parseJsonSafe(row.manual_context_json) || null,
    manualMarkdownFilePath: row.manual_markdown_file_path || null,
    manualMarkdownFileUrl: row.manual_markdown_file_url || null,
    manualContextFilePath: row.manual_context_file_path || null,
    manualContextFileUrl: row.manual_context_file_url || null,
    status: row.status || 'draft',
    version: Number(row.version || 1),
    sourceProjectName: row.source_project_name || '',
    sourceProjectPath: row.source_project_path || '',
    generatedBy: row.generated_by != null ? String(row.generated_by) : null,
    generatedByName: row.generated_by_name || null,
    generatedAt: row.generated_at || null,
    approvedAt: row.approved_at || null,
    approvedBy: row.approved_by != null ? String(row.approved_by) : null,
    approvedByName: row.approved_by_name || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

const normalizeJobRow = (row) => ({
    id: row.id,
    productLineId: row.product_line_id,
    productLineName: row.product_line_name,
    projectName: row.project_name || '',
    projectPath: row.project_path || '',
    status: row.status || 'queued',
    mode: row.mode || 'queue',
    triggeredBy: row.triggered_by != null ? String(row.triggered_by) : null,
    triggeredByName: row.triggered_by_name || null,
    runnerAgentId: row.runner_agent_id || null,
    runnerMachineName: row.runner_machine_name || null,
    progressPercent: Number(row.progress_percent || 0),
    message: row.message || '',
    manualId: row.manual_id || null,
    resultMarkdownPath: row.result_markdown_path || null,
    resultContextPath: row.result_context_path || null,
    cursorPid: row.cursor_pid != null ? Number(row.cursor_pid) : null,
    cursorCommand: row.cursor_command || null,
    startedAt: row.started_at || null,
    finishedAt: row.finished_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

const assertGenerationEnabled = () => {
    if (!MANUAL_GENERATION_ENABLED) {
        throw new Error('product manual generation is disabled');
    }
};

const resolveProductLine = async ({ productLineId, productLineName }) => {
    const normalizedId = String(productLineId || '').trim();
    const normalizedName = String(productLineName || '').trim();
    if (!normalizedId && !normalizedName) {
        throw new Error('productLineId or productLineName is required');
    }
    if (normalizedId) {
        const [rows] = await pool.query(
            'SELECT id, name FROM product_lines WHERE id = ? LIMIT 1',
            [normalizedId]
        );
        if (!rows.length) throw new Error('product line not found');
        return { id: rows[0].id, name: rows[0].name };
    }
    const [rows] = await pool.query(
        'SELECT id, name FROM product_lines WHERE LOWER(name) = LOWER(?) LIMIT 1',
        [normalizedName]
    );
    if (!rows.length) throw new Error('product line not found');
    return { id: rows[0].id, name: rows[0].name };
};

const getAllowList = () => String(process.env.MANUAL_PRODUCT_LINE_ALLOWLIST || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const assertProductLineAllowed = (line) => {
    const allowlist = getAllowList();
    if (allowlist.length <= 0) return;
    const matches = allowlist.some((item) => (
        normalizeLower(item) === normalizeLower(line.id)
        || normalizeLower(item) === normalizeLower(line.name)
    ));
    if (!matches) throw new Error('product line is not allowed for manual generation');
};

export const getFeatureFlags = () => ({
    manualGenerationEnabled: MANUAL_GENERATION_ENABLED,
    manualGroundingEnabled: MANUAL_GROUNDING_ENABLED,
    productLineAllowList: getAllowList()
});

export const createManualJob = async (payload = {}, userId) => {
    assertGenerationEnabled();
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const [users] = await pool.query('SELECT id, name FROM users WHERE id = ? LIMIT 1', [actorId]);
    if (!users.length) throw new Error('user not found');

    const line = await resolveProductLine({
        productLineId: payload?.productLineId,
        productLineName: payload?.productLineName
    });
    assertProductLineAllowed(line);

    const id = String(payload?.id || randomUUID()).trim();
    const mode = String(payload?.mode || 'queue').trim().toLowerCase() || 'queue';
    const projectName = String(payload?.projectName || '').trim();
    const projectPath = String(payload?.projectPath || '').trim();
    const message = String(payload?.message || '').trim();
    const progressPercent = toNonNegativeInt(payload?.progressPercent, 0);

    await pool.query(
        `
        INSERT INTO product_manual_jobs (
            id, product_line_id, product_line_name, project_name, project_path, status, mode,
            triggered_by, triggered_by_name, progress_percent, message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, NOW(), NOW())
        `,
        [
            id,
            line.id,
            line.name,
            projectName || null,
            projectPath || null,
            mode,
            actorId,
            users[0].name || null,
            progressPercent,
            message || null
        ]
    );
    return getManualJobById(id);
};

export const listManualJobs = async (filters = {}) => {
    const clauses = [];
    const args = [];
    const productLineId = String(filters?.productLineId || '').trim();
    const status = String(filters?.status || '').trim();
    if (productLineId) {
        clauses.push('product_line_id = ?');
        args.push(productLineId);
    }
    if (status) {
        clauses.push('status = ?');
        args.push(status);
    }
    const limit = Math.max(1, Math.min(200, Number(filters?.limit || 50)));
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `
        SELECT *
        FROM product_manual_jobs
        ${whereSql}
        ORDER BY created_at DESC
        LIMIT ?
        `,
        [...args, limit]
    );
    return rows.map(normalizeJobRow);
};

export const getManualJobById = async (jobId) => {
    const id = String(jobId || '').trim();
    if (!id) throw new Error('jobId is required');
    const [rows] = await pool.query(
        'SELECT * FROM product_manual_jobs WHERE id = ? LIMIT 1',
        [id]
    );
    if (!rows.length) return null;
    return normalizeJobRow(rows[0]);
};

export const updateManualJobStatus = async (payload = {}) => {
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const status = String(payload?.status || '').trim().toLowerCase();
    if (!status) throw new Error('status is required');
    const progressPercent = toNonNegativeInt(payload?.progressPercent, 0);
    const message = String(payload?.message || '').trim();
    const cursorPid = payload?.cursorPid == null ? null : toNonNegativeInt(payload?.cursorPid, 0);
    const cursorCommand = String(payload?.cursorCommand || '').trim();
    const runnerAgentId = String(payload?.runnerAgentId || '').trim();
    const runnerMachineName = String(payload?.runnerMachineName || '').trim();

    const startNow = status === 'running';
    const finishNow = ['completed', 'failed', 'cancelled'].includes(status);
    await pool.query(
        `
        UPDATE product_manual_jobs
        SET status = ?,
            progress_percent = ?,
            message = ?,
            cursor_pid = COALESCE(?, cursor_pid),
            cursor_command = COALESCE(?, cursor_command),
            runner_agent_id = COALESCE(?, runner_agent_id),
            runner_machine_name = COALESCE(?, runner_machine_name),
            started_at = CASE WHEN ? THEN COALESCE(started_at, NOW()) ELSE started_at END,
            finished_at = CASE WHEN ? THEN NOW() ELSE finished_at END,
            updated_at = NOW()
        WHERE id = ?
        `,
        [
            status,
            progressPercent,
            message || null,
            cursorPid,
            cursorCommand || null,
            runnerAgentId || null,
            runnerMachineName || null,
            startNow,
            finishNow,
            jobId
        ]
    );
    return getManualJobById(jobId);
};

export const upsertManualDocumentFromJob = async (payload = {}) => {
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const job = await getManualJobById(jobId);
    if (!job) throw new Error('manual job not found');

    const title = String(payload?.title || `${job.productLineName} Product Manual`).trim();
    const manualMarkdown = String(payload?.manualMarkdown || '').trim();
    const manualContextJson = payload?.manualContextJson && typeof payload.manualContextJson === 'object'
        ? payload.manualContextJson
        : parseJsonSafe(payload?.manualContextJson) || {};
    const manualMarkdownFilePathRaw = String(payload?.manualMarkdownFilePath || '').trim();
    const manualMarkdownFileUrl = String(payload?.manualMarkdownFileUrl || '').trim();
    const manualContextFilePathRaw = String(payload?.manualContextFilePath || '').trim();
    const manualContextFileUrl = String(payload?.manualContextFileUrl || '').trim();
    const status = String(payload?.status || 'approved').trim().toLowerCase();
    const resultMarkdownPath = String(payload?.resultMarkdownPath || '').trim();
    const resultContextPath = String(payload?.resultContextPath || '').trim();
    const actorId = toNullableInt(payload?.userId || job.triggeredBy);
    const actorName = String(payload?.userName || job.triggeredByName || '').trim();
    let manualMarkdownFilePath = normalizeStoragePath(manualMarkdownFilePathRaw);
    let manualContextFilePath = normalizeStoragePath(manualContextFilePathRaw);
    let resolvedMarkdownFileUrl = manualMarkdownFileUrl || null;
    let resolvedContextFileUrl = manualContextFileUrl || null;

    if (!manualMarkdownFilePath || !manualContextFilePath) {
        if (!manualMarkdown) {
            throw new Error('manual markdown file path or content is required');
        }
        const uploaded = await persistManualFilesToOSS({
            job,
            manualMarkdown,
            manualContextJson
        });
        manualMarkdownFilePath = uploaded.markdown.filePath;
        manualContextFilePath = uploaded.context.filePath;
        resolvedMarkdownFileUrl = uploaded.markdown.fileUrl;
        resolvedContextFileUrl = uploaded.context.fileUrl;
    }

    const [latestRows] = await pool.query(
        `
        SELECT id, version
        FROM product_manual_documents
        WHERE product_line_id = ?
        ORDER BY version DESC, updated_at DESC
        LIMIT 1
        `,
        [job.productLineId]
    );
    const nextVersion = latestRows.length > 0 ? Number(latestRows[0].version || 1) + 1 : 1;
    const documentId = randomUUID();
    await pool.query(
        `
        INSERT INTO product_manual_documents (
            id, product_line_id, product_line_name, title,
            manual_markdown, manual_context_json,
            manual_markdown_file_path, manual_markdown_file_url,
            manual_context_file_path, manual_context_file_url,
            status, version,
            source_project_name, source_project_path, generated_by, generated_by_name, generated_at,
            approved_at, approved_by, approved_by_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, NOW(), NOW())
        `,
        [
            documentId,
            job.productLineId,
            job.productLineName,
            title || `${job.productLineName} Product Manual`,
            null,
            null,
            manualMarkdownFilePath || null,
            resolvedMarkdownFileUrl || null,
            manualContextFilePath || null,
            resolvedContextFileUrl || null,
            status || 'approved',
            nextVersion,
            job.projectName || null,
            job.projectPath || null,
            actorId,
            actorName || null,
            status === 'approved' ? new Date() : null,
            status === 'approved' ? actorId : null,
            status === 'approved' ? actorName || null : null
        ]
    );

    await pool.query(
        `
        UPDATE product_manual_jobs
        SET status = 'completed',
            progress_percent = 100,
            manual_id = ?,
            result_markdown_path = ?,
            result_context_path = ?,
            finished_at = NOW(),
            updated_at = NOW()
        WHERE id = ?
        `,
        [documentId, resultMarkdownPath || null, resultContextPath || null, jobId]
    );
    return getManualJobById(jobId);
};

export const leaseNextManualJob = async ({ runnerAgentId, machineName } = {}) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query(
            `
            SELECT *
            FROM product_manual_jobs
            WHERE status = 'queued'
            ORDER BY created_at ASC
            LIMIT 1
            FOR UPDATE
            `
        );
        if (!rows.length) {
            await conn.commit();
            return null;
        }
        const job = rows[0];
        await conn.query(
            `
            UPDATE product_manual_jobs
            SET status = 'running',
                progress_percent = 10,
                runner_agent_id = ?,
                runner_machine_name = ?,
                started_at = COALESCE(started_at, NOW()),
                updated_at = NOW()
            WHERE id = ?
            `,
            [String(runnerAgentId || '').trim() || null, String(machineName || '').trim() || null, job.id]
        );
        await conn.commit();
        const claimed = await getManualJobById(job.id);
        return claimed;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

export const failManualJob = async ({ jobId, message }) => {
    return updateManualJobStatus({
        jobId,
        status: 'failed',
        progressPercent: 100,
        message: String(message || '').trim() || 'Failed'
    });
};

export const listProductManualDocuments = async (filters = {}) => {
    const clauses = [];
    const args = [];
    const productLineId = String(filters?.productLineId || '').trim();
    const status = String(filters?.status || '').trim();
    if (productLineId) {
        clauses.push('product_line_id = ?');
        args.push(productLineId);
    }
    if (status) {
        clauses.push('status = ?');
        args.push(status);
    }
    const limit = Math.max(1, Math.min(200, Number(filters?.limit || 50)));
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `
        SELECT *
        FROM product_manual_documents
        ${whereSql}
        ORDER BY version DESC, updated_at DESC
        LIMIT ?
        `,
        [...args, limit]
    );
    return rows.map(normalizeManualRow);
};

export const getProductManualDocumentById = async (id) => {
    const manualId = String(id || '').trim();
    if (!manualId) throw new Error('manualId is required');
    const [rows] = await pool.query(
        'SELECT * FROM product_manual_documents WHERE id = ? LIMIT 1',
        [manualId]
    );
    if (!rows.length) return null;
    const row = rows[0];
    const normalized = normalizeManualRow(row);
    const storageTenantId = await resolveTenantIdFromUserId(row.generated_by ?? row.approved_by);
    const markdown = await readStorageText({
        filePath: row.manual_markdown_file_path,
        fileUrl: row.manual_markdown_file_url,
        tenantId: storageTenantId,
    });
    const contextRaw = await readStorageText({
        filePath: row.manual_context_file_path,
        fileUrl: row.manual_context_file_url,
        tenantId: storageTenantId,
    });
    return {
        ...normalized,
        manualMarkdown: markdown || normalized.manualMarkdown || '',
        manualContextJson: parseJsonSafe(contextRaw) || normalized.manualContextJson || null
    };
};

export const getLatestApprovedProductManual = async ({ productLineId, productLineName }) => {
    if (!MANUAL_GROUNDING_ENABLED) return null;
    const line = await resolveProductLine({ productLineId, productLineName });
    const [rows] = await pool.query(
        `
        SELECT *
        FROM product_manual_documents
        WHERE product_line_id = ? AND status = 'approved'
        ORDER BY version DESC, updated_at DESC
        LIMIT 1
        `,
        [line.id]
    );
    if (!rows.length) return null;
    const row = rows[0];
    const normalized = normalizeManualRow(row);
    const storageTenantId = await resolveTenantIdFromUserId(row.generated_by ?? row.approved_by);
    const markdown = await readStorageText({
        filePath: row.manual_markdown_file_path,
        fileUrl: row.manual_markdown_file_url,
        tenantId: storageTenantId,
    });
    const contextRaw = await readStorageText({
        filePath: row.manual_context_file_path,
        fileUrl: row.manual_context_file_url,
        tenantId: storageTenantId,
    });
    return {
        ...normalized,
        manualMarkdown: markdown || normalized.manualMarkdown || '',
        manualContextJson: parseJsonSafe(contextRaw) || normalized.manualContextJson || null
    };
};
