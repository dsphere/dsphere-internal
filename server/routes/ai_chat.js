

import express from 'express';
import multer from 'multer';
import pool from '../db.js';
import {
    getAllActiveAiModels,
    callAiModel,
    getAiModelForModule,
    getActiveAiModel,
    getTenantAiModeAndPlatformIds,
    fetchEnabledPlatformAiModelRows,
} from '../utils/aiModelHelper.js';
import { randomUUID } from 'crypto';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';
import { chatWithTools } from '../utils/aiChatService.js';
import { saveAiChatUpload } from '../modules/ai_chat/aiChatAttachments.service.js';
import {
    getActiveSuggestions,
    recordSuggestionClick,
    refreshSuggestions,
    needsSuggestionRefresh,
} from '../modules/ai_chat/aiChatSuggestions.service.js';
import { dlpPolicyService } from '../modules/llm_gateway/dlp/dlpPolicyService.js';
import { dlpLogService } from '../modules/llm_gateway/dlp/dlpLogService.js';
import { DLPScanner } from '../modules/llm_gateway/dlp/dlpScanner.js';
import { gatewayConfigService } from '../modules/llm_gateway/gatewayConfig.service.js';
import { logNonGatewayAiRequest } from '../modules/llm_gateway/observability/requestLogBridge.js';
import { recordPlatformAiUsageCharge } from '../modules/wallet/walletBilling.service.js';
import * as aiCallAuditService from '../modules/audit/aiCallAudit.service.js';
import { STORAGE_QUOTA_EXCEEDED } from '../modules/tenants/storageQuota.service.js';
import { resolveTenantIdFromUserId } from '../utils/tenantScope.js';
const { logChatTurn, getAuditUrlForRequestId } = aiCallAuditService;

const router = express.Router();
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Get tenant ID for AI chat with fail-close behavior.
 * Returns tenant ID or throws error if missing - prevents cross-tenant data leaks.
 */
const getAiChatTenantId = async (req) => {
    // Try explicit tenant from session/header
    const explicit = tenantIdFromReq(req);
    if (explicit) return explicit;
    
    // Fail-close: resolve from user's home tenant, error if still missing
    const userId = req.auth?.userId || req.headers['x-user-id'];
    if (userId) {
        const userTenant = await resolveTenantIdFromUserId(userId);
        if (userTenant) {
            console.log(`[ai_chat] resolved tenant from userId ${userId}: ${userTenant}`);
            return userTenant;
        }
    }
    
    // Fail-close: no tenant context available
    const err = new Error('Tenant context is required for AI chat. Please log in again or contact support.');
    err.code = 'TENANT_REQUIRED';
    err.statusCode = 403;
    throw err;
};

const mapDlpActionForAudit = (action) => {
    const normalized = String(action || 'log').toLowerCase();
    if (normalized === 'block') return 'blocked';
    if (normalized === 'mask') return 'masked';
    return 'logged';
};

const buildDlpLogRows = ({ findings, action, masked, requestId, userId }) => {
    if (!Array.isArray(findings) || findings.length === 0) return [];
    const actionTaken = mapDlpActionForAudit(action);
    const grouped = new Map();
    for (const finding of findings) {
        const detectorType = finding.type || 'unknown';
        const policyId = finding.policyId || null;
        const key = `${policyId || 'none'}:${detectorType}`;
        if (!grouped.has(key)) {
            grouped.set(key, {
                requestId,
                userId: String(userId || 'unknown'),
                policyId,
                detectorType,
                actionTaken,
                findingsCount: 0,
                sampleMasked: masked ? String(masked).slice(0, 1000) : null,
            });
        }
        grouped.get(key).findingsCount += 1;
    }
    return [...grouped.values()];
};

async function scanAndEnforceDlp({ tenantId, userId, requestId, text }) {
    const tid = String(tenantId || '').trim();
    if (!tid || !String(text || '').trim()) {
        return { hasSensitiveData: false, action: null, masked: null, findings: [] };
    }

    let config;
    try {
        config = await gatewayConfigService.get(tid);
    } catch {
        config = null;
    }

    if (config?.dlpEnabled === false) {
        return { hasSensitiveData: false, action: null, masked: null, findings: [] };
    }

    const policies = await dlpPolicyService.listEnabled(tid);
    if (!policies.length) {
        return { hasSensitiveData: false, action: null, masked: null, findings: [] };
    }

    const scanner = new DLPScanner(policies);
    const result = await scanner.scan(text, { tenantId: tid, mask: true });
    
    if (result.hasSensitiveData) {
        const rows = buildDlpLogRows({
            findings: result.findings,
            action: result.action,
            masked: result.masked,
            requestId,
            userId,
        });
        if (rows.length) {
            await dlpLogService.createMany(tid, rows);
        }
    }

    return result;
}


async function settleDirectAiWalletUsage(req, aiResult, model, operation, requestId) {
    if (!aiResult || (aiResult.modelSource || model?._source) !== 'platform') {
        return;
    }
    const tenantId = tenantIdFromReq(req);
    if (!tenantId) return;
    try {
        await recordPlatformAiUsageCharge({
            tenantId,
            requestId,
            userId: req.auth?.userId ?? req.headers['x-user-id'] ?? null,
            operation,
            aiModel: {
                provider: aiResult.provider || model?.provider,
                modelName: aiResult.modelName || model?.modelName,
                _source: aiResult.modelSource || model?._source,
                platformModelConfigId: aiResult.platformModelConfigId || model?.platformModelConfigId,
                billingInputCreditsPer1mTokens:
                    aiResult.billingInputCreditsPer1mTokens ?? model?.billingInputCreditsPer1mTokens,
                billingOutputCreditsPer1mTokens:
                    aiResult.billingOutputCreditsPer1mTokens ?? model?.billingOutputCreditsPer1mTokens,
            },
            usage: aiResult.usage || {},
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(`[${operation}] Failed to record wallet AI usage charge:`, error?.message || error);
    }
}

const chatUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
});

/** Logged-in users only (any role). Used so AI features work without SETTINGS page access. */
function requireUserId(req, res, next) {
    const uid = parseInt(req.headers['x-user-id'], 10);
    if (!Number.isFinite(uid) || uid <= 0) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    return next();
}

/**
 * Safe model list for chat / AI modals: no API keys, no decrypted secrets.
 * Shape aligned with GET /api/ai-config rows (snake_case + hasKey) for client reuse.
 */
router.get('/model-directory', requireUserId, async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
        if (usePlatform && platformIds.length) {
            const prows = await fetchEnabledPlatformAiModelRows(platformIds);
            const configs = (prows || []).map((row) => ({
                    id: row.id,
                    provider: row.provider,
                    base_url: row.base_url,
                    model_name: row.model_name,
                    model_alias: '',
                    is_active: 1,
                    updated_at: row.updated_at,
                    hasKey: Boolean(row.api_key_ciphertext && String(row.api_key_ciphertext).length > 0),
                    apiKey: '',
                }));
            return res.json(configs);
        }

        const [rows] = await pool.query(
            `SELECT ai.id,
                    ai.provider,
                    ai.base_url,
                    ai.model_name,
                    ai.model_alias,
                    ai.is_active,
                    ai.updated_at,
                    ai.source,
                    (
                        (LOWER(IFNULL(ai.source, 'custom')) = 'platform' AND pm.api_key_ciphertext IS NOT NULL AND LENGTH(pm.api_key_ciphertext) > 0)
                        OR
                        (LOWER(IFNULL(ai.source, 'custom')) <> 'platform' AND ai.api_key IS NOT NULL AND LENGTH(ai.api_key) > 0)
                    ) AS has_key
             FROM ai_model_configs ai
             LEFT JOIN platform_ai_model_configs pm
                ON pm.id = ai.platform_model_config_id
               AND pm.is_enabled = 1
             WHERE ai.tenant_id = ?`,
            [tid]
        );

        const configs = (rows || []).map((row) => {
            return {
                ...row,
                hasKey: row.has_key === 1 || row.has_key === true,
                _aiSource: String(row.source || '').toLowerCase() === 'platform' ? 'platform' : 'custom',
                apiKey: ''
            };
        });

        res.json(configs);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch AI model directory' });
    }
});

// Get all chat sessions (user-scoped for privacy)
router.get('/sessions', requireUserId, async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const viewerId = parseInt(req.headers['x-user-id'], 10);
        if (!Number.isFinite(viewerId) || viewerId <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        // Phase 1 Trust & Safety: enforce user-level isolation for session listing
        const [rows] = await pool.query(
            `SELECT ch.session_id,
                    MIN(ch.created_at) as created_at,
                    MAX(ch.created_at) as updated_at,
                    COUNT(*) as message_count,
                    (
                        SELECT ch2.content
                        FROM chat_history ch2
                        WHERE ch2.session_id = ch.session_id
                          AND ch2.tenant_id <=> ?
                          AND ch2.user_id = ?
                          AND ch2.role = 'user'
                          AND ch2.content IS NOT NULL
                          AND LENGTH(TRIM(ch2.content)) > 0
                        ORDER BY ch2.created_at ASC
                        LIMIT 1
                    ) as preview_title
             FROM chat_history ch
             WHERE ch.session_id IS NOT NULL
               AND ch.tenant_id <=> ?
               AND ch.user_id = ?
             GROUP BY ch.session_id
             ORDER BY updated_at DESC`,
            [tid, viewerId, tid, viewerId]
        );

        res.json(rows);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Failed to fetch sessions', error);
        res.status(500).json({ error: 'Failed to fetch sessions' });
    }
});

// Get chat history (user-scoped for privacy - Phase 1 Trust & Safety)
router.get('/history', requireUserId, async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const sessionId = req.query.session_id;
        const limit = parseInt(req.query.limit) || 50;
        const viewerId = parseInt(req.headers['x-user-id'], 10);
        
        if (!Number.isFinite(viewerId) || viewerId <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        let query;
        let params;

        if (sessionId) {
            // Session-specific history: only show user's own messages
            query = `SELECT role, content, content_json, provider, created_at
                     FROM chat_history
                     WHERE session_id = ?
                       AND user_id = ?
                       AND tenant_id <=> ?
                     ORDER BY created_at ASC`;
            params = [sessionId, viewerId, tid];
        } else {
            // Recent global history: enforce user-level isolation
            query = `SELECT * FROM (
                         SELECT role, content, content_json, provider, created_at
                         FROM chat_history
                         WHERE tenant_id <=> ?
                           AND user_id = ?
                         ORDER BY created_at DESC LIMIT ?
                     ) sub ORDER BY created_at ASC`;
            params = [tid, viewerId, limit];
        }

        const [rows] = await pool.query(query, params);
        res.json(rows);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Failed to fetch history', error);
        res.status(500).json({ error: 'Failed to fetch history' });
    }
});

// Terminate one chat session for current user (removes persisted messages and uploads for that session)
router.post('/sessions/:sessionId/terminate', async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const viewerId = req.auth?.userId;
        if (!Number.isFinite(Number(viewerId)) || Number(viewerId) <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const sessionId = String(req.params?.sessionId || '').trim();
        if (!sessionId || sessionId.length > 120) {
            return res.status(400).json({ error: 'Invalid sessionId' });
        }

        const [attachmentResult] = await pool.query(
            `DELETE FROM ai_chat_attachments
             WHERE tenant_id <=> ? AND user_id = ? AND session_id = ?`,
            [tid, Number(viewerId), sessionId]
        );
        const [historyResult] = await pool.query(
            `DELETE FROM chat_history
             WHERE tenant_id <=> ? AND user_id = ? AND session_id = ?`,
            [tid, Number(viewerId), sessionId]
        );

        return res.json({
            terminated: true,
            sessionId,
            deletedHistoryCount: Number(historyResult?.affectedRows || 0),
            deletedAttachmentCount: Number(attachmentResult?.affectedRows || 0),
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Failed to terminate AI chat session', error);
        return res.status(500).json({ error: 'Failed to terminate AI chat session' });
    }
});



// Get active AI model configuration
router.get('/active', async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const m = await getActiveAiModel('active endpoint', tid);
        res.json({
            provider: m.provider,
            modelName: m.modelName,
            baseUrl: m.baseURL
        });
    } catch (error) {
        const msg = String(error && error.message ? error.message : error);
        if (msg.includes('No active AI model')) {
            return res.status(404).json({ error: 'No active AI model configured' });
        }
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to get active AI model' });
    }
});

// Upload file/image for web AI chat (stored in DB + OSS or local uploads)
router.post('/chat/attachments', chatUpload.single('file'), async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (userId == null || Number(userId) <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!req.file?.buffer) {
            return res.status(400).json({ error: 'file is required (multipart field name: file)' });
        }
        const sessionId = String(req.body?.sessionId || '').trim();
        if (!sessionId) {
            return res.status(400).json({ error: 'sessionId is required' });
        }
        const row = await saveAiChatUpload(
            req.file.buffer,
            req.file.originalname || 'upload',
            req.file.mimetype || 'application/octet-stream',
            userId,
            sessionId
        );
        return res.status(201).json(row);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai_chat] attachment upload failed', error);
        const code = error.code || 'UPLOAD_FAILED';
        if (code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({ error: error.message || 'Storage quota exceeded', code: STORAGE_QUOTA_EXCEEDED });
        }
        if (code === 'INVALID_ARGUMENT') {
            return res.status(400).json({ error: error.message || 'Invalid upload' });
        }
        if (code === 'UNAUTHORIZED') {
            return res.status(401).json({ error: error.message || 'Unauthorized' });
        }
        return res.status(500).json({ error: error.message || 'Upload failed' });
    }
});

const ALLOWED_CHAT_OPERATIONS = new Set(['web_chat', 'mobile_chat']);
const TOOL_PROGRESS_START_TEXT = {
    en: {
        'rd_projects.list_projects': 'Checking accessible R&D projects...',
        'rd_projects.list_tasks': 'Fetching matching R&D tasks...',
        'rd_projects.get_task': 'Loading R&D task details...',
        'rd_projects.create_task': 'Creating a new R&D task...',
        'rd_projects.update_task': 'Updating the R&D task...',
        'product_roadmap.list_roadmaps': 'Checking available product roadmaps...',
        'product_roadmap.list_features': 'Fetching product features...',
        'product_roadmap.create_feature': 'Creating the feature...',
        'product_roadmap.update_feature': 'Updating the feature...',
        'tickets.list_my_tickets': 'Checking your open tickets...',
        'tickets.search_tickets': 'Searching tickets...',
        'tickets.get_ticket_detail': 'Loading ticket details...',
        'tickets.create_ticket': 'Creating the ticket...',
        'customers.list_customers': 'Checking accessible customers...',
        'customers.get_customer': 'Loading customer details...',
        'customers.create_customer': 'Creating the customer...',
        'customers.update_customer': 'Updating the customer record...',
        'customers.create_follow_up': 'Adding a customer follow-up...',
        'email.search_mailbox_content': 'Searching mailbox content...',
        'runner.dispatch_rdtask_job': 'Dispatching the RDTASK job...',
    },
    zh: {
        'rd_projects.list_projects': '正在检查你可访问的研发项目...',
        'rd_projects.list_tasks': '正在获取匹配的研发任务...',
        'rd_projects.get_task': '正在加载研发任务详情...',
        'rd_projects.create_task': '正在创建研发任务...',
        'rd_projects.update_task': '正在更新研发任务...',
        'product_roadmap.list_roadmaps': '正在检查可用的产品路线图...',
        'product_roadmap.list_features': '正在获取产品功能列表...',
        'product_roadmap.create_feature': '正在创建产品功能...',
        'product_roadmap.update_feature': '正在更新产品功能...',
        'tickets.list_my_tickets': '正在检查你的工单...',
        'tickets.search_tickets': '正在搜索工单...',
        'tickets.get_ticket_detail': '正在加载工单详情...',
        'tickets.create_ticket': '正在创建工单...',
        'customers.list_customers': '正在检查你可访问的客户...',
        'customers.get_customer': '正在加载客户详情...',
        'customers.create_customer': '正在创建客户...',
        'customers.update_customer': '正在更新客户信息...',
        'customers.create_follow_up': '正在添加客户跟进...',
        'email.search_mailbox_content': '正在搜索邮箱内容...',
        'runner.dispatch_rdtask_job': '正在派发 RDTASK 作业...',
    },
};

function normalizeUiLanguage(raw) {
    const v = String(raw || '').trim().toLowerCase();
    if (!v) return 'en';
    if (v.startsWith('zh') || v.includes('zh')) return 'zh';
    return 'en';
}

async function resolveProgressLanguage(req) {
    const fromHeader = normalizeUiLanguage(req.headers['x-user-language'] || req.headers['x-language']);
    if (fromHeader === 'zh') return 'zh';
    if (fromHeader === 'en' && (req.headers['x-user-language'] || req.headers['x-language'])) return 'en';

    const fromAuth = normalizeUiLanguage(req.auth?.preferred_language || req.auth?.preferredLanguage);
    if (fromAuth === 'zh') return 'zh';
    if (fromAuth === 'en' && (req.auth?.preferred_language || req.auth?.preferredLanguage)) return 'en';

    const fromAcceptLanguage = normalizeUiLanguage(req.headers['accept-language']);
    if (fromAcceptLanguage === 'zh') return 'zh';

    const userId = Number(req.auth?.userId || req.headers['x-user-id']);
    const tenantId = tenantIdFromReq(req);
    if (Number.isFinite(userId) && userId > 0) {
        try {
            const [rows] = await pool.query(
                'SELECT preferred_language FROM users WHERE id = ? AND tenant_id <=> ? LIMIT 1',
                [userId, tenantId]
            );
            return normalizeUiLanguage(rows?.[0]?.preferred_language);
        } catch {
            // ignore DB lookup failure and use fallback.
        }
    }
    return fromAcceptLanguage;
}

function humanizeToolName(toolName, lang = 'en') {
    const full = String(toolName || '').trim();
    if (!full) return lang === 'zh' ? '工具' : 'tool';
    const [module, actionRaw = full] = full.split('.');
    const action = String(actionRaw || '').replace(/_/g, ' ').trim();
    if (lang === 'zh') {
        if (module === 'rd_projects') return `研发 ${action}`.trim();
        if (module === 'product_roadmap') return `产品路线图 ${action}`.trim();
        if (module === 'tickets') return `工单 ${action}`.trim();
        if (module === 'customers') return `客户 ${action}`.trim();
        if (module === 'email') return `邮箱 ${action}`.trim();
    } else {
        if (module === 'rd_projects') return `R&D ${action}`.trim();
        if (module === 'product_roadmap') return `product roadmap ${action}`.trim();
        if (module === 'tickets') return `ticket ${action}`.trim();
        if (module === 'customers') return `customer ${action}`.trim();
        if (module === 'email') return `email ${action}`.trim();
    }
    return action || full;
}

function extractPrimaryList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== 'object') return null;
    if (Array.isArray(payload.data)) return payload.data;
    if (Array.isArray(payload.items)) return payload.items;
    if (Array.isArray(payload.rows)) return payload.rows;
    return null;
}

function pickDisplayLabel(item) {
    if (!item || typeof item !== 'object') return '';
    const keys = ['name', 'title', 'taskName', 'projectName', 'customerName', 'companyName', 'email', 'subject'];
    for (const key of keys) {
        const value = item[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return '';
}

function rewriteTechnicalToolSummary(summaryRaw, lang = 'en') {
    const text = String(summaryRaw || '').trim();
    if (!text) return '';

    const compact = text.replace(/\s+/g, ' ').trim();
    const zhCountMatch = compact.match(/^\[(\d+)\s*条记录\]$/);
    if (zhCountMatch) {
        return lang === 'zh' ? `已返回 ${zhCountMatch[1]} 条记录。` : `Returned ${zhCountMatch[1]} records.`;
    }

    try {
        const parsed = JSON.parse(text);
        const list = extractPrimaryList(parsed);
        if (Array.isArray(list)) {
            if (list.length === 0) return lang === 'zh' ? '未找到相关记录。' : 'No records found.';
            const firstLabel = pickDisplayLabel(list[0]);
            if (firstLabel) {
                return lang === 'zh'
                    ? `共找到 ${list.length} 条记录，例如“${firstLabel}”。`
                    : `Found ${list.length} records, including "${firstLabel}".`;
            }
            return lang === 'zh' ? `共找到 ${list.length} 条记录。` : `Found ${list.length} records.`;
        }
        if (parsed && typeof parsed === 'object') {
            const errMsg = parsed.error || parsed.message;
            if (typeof errMsg === 'string' && errMsg.trim()) return errMsg.trim();

            const numericCount = Number(parsed.total ?? parsed.count ?? parsed.totalCount ?? parsed.matchedCount);
            if (Number.isFinite(numericCount) && numericCount >= 0) {
                return lang === 'zh'
                    ? `已返回 ${Math.floor(numericCount)} 条记录。`
                    : `Returned ${Math.floor(numericCount)} records.`;
            }

            const label = pickDisplayLabel(parsed);
            const idVal = parsed.id ?? parsed.taskId ?? parsed.projectId ?? parsed.customerId;
            if (label && idVal != null && String(idVal).trim()) {
                return lang === 'zh'
                    ? `已加载“${label}”（ID: ${String(idVal).trim()}）。`
                    : `Loaded "${label}" (ID: ${String(idVal).trim()}).`;
            }
            if (label) return lang === 'zh' ? `已加载“${label}”。` : `Loaded "${label}".`;

            const boolSuccess = ['ok', 'success', 'created', 'updated', 'deleted']
                .some((k) => parsed[k] === true);
            if (boolSuccess) return lang === 'zh' ? '操作已成功完成。' : 'Action completed successfully.';

            const keys = Object.keys(parsed).filter(Boolean);
            if (keys.length > 0) {
                return lang === 'zh'
                    ? `已返回结构化数据（${keys.slice(0, 3).join('、')}）。`
                    : `Returned structured data (${keys.slice(0, 3).join(', ')}).`;
            }
        }
    } catch {
        // Non-JSON summary; continue with string heuristics.
    }

    const looksLikeIdHeavy =
        /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(compact) ||
        /\b(id|task_id|project_id|customer_id)\b\s*[:=]\s*["']?[a-z0-9_-]{3,}/i.test(compact);
    if (looksLikeIdHeavy) {
        return lang === 'zh' ? '操作已完成，并返回了相关标识信息。' : 'Action completed and returned identifiers.';
    }

    return compact.length > 180 ? `${compact.slice(0, 180)}...` : compact;
}

// Universal chat endpoint that routes to active model
router.post('/chat', async (req, res) => {
    const { messages, provider, modelName, pageContext, sessionId, useModule, attachmentIds, operation: reqOperation, stream } = req.body || {};

    if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: 'Messages array is required' });
    }

    const operation = ALLOWED_CHAT_OPERATIONS.has(reqOperation) ? reqOperation : 'web_chat';
    const wantsStream = stream === true || stream === 1 || stream === '1' || stream === 'true';

    const requestId = randomUUID();
    const progressLanguage = await resolveProgressLanguage(req);
    const decodeName = (raw) => {
        if (!raw || typeof raw !== 'string') return 'User';
        try {
            return decodeURIComponent(raw);
        } catch {
            return raw;
        }
    };
    const caller = {
        userId: String(req.auth?.userId ?? req.headers['x-user-id'] ?? '1'),
        userName: decodeName(req.headers['x-user-name']) || 'User',
        pageAccess: req.auth?.pageAccess,
        userRole: req.headers['x-user-role'] || req.auth?.role || '',
        userRoles: req.headers['x-user-roles']
          ? String(req.headers['x-user-roles']).split(',').map((item) => item.trim()).filter(Boolean)
          : Array.isArray(req.auth?.roleNames) ? req.auth.roleNames : [],
    };
    const startedAt = Date.now();
    const streamClosedRef = { value: false };
    const writeSse = (event, payload) => {
        if (!wantsStream || streamClosedRef.value) return;
        try {
            res.write(`event: ${event}\n`);
            res.write(`data: ${JSON.stringify(payload || {})}\n\n`);
        } catch {
            streamClosedRef.value = true;
        }
    };
    const formatToolProgressMessage = (evt) => {
        const toolName = String(evt?.toolName || '').trim() || 'tool';
        const friendlyTool = humanizeToolName(toolName, progressLanguage);
        if (evt?.phase === 'start') {
            const dict = TOOL_PROGRESS_START_TEXT[progressLanguage] || TOOL_PROGRESS_START_TEXT.en;
            if (dict?.[toolName]) return dict[toolName];
            return progressLanguage === 'zh' ? `正在执行 ${friendlyTool}...` : `Running ${friendlyTool}...`;
        }
        if (evt?.phase === 'result') {
            const summary = String(evt?.summary || '').trim();
            const rewrittenSummary = rewriteTechnicalToolSummary(summary, progressLanguage);
            const shortSummary = rewrittenSummary.length > 240 ? `${rewrittenSummary.slice(0, 240)}...` : rewrittenSummary;
            if (evt?.ok === false) {
                if (progressLanguage === 'zh') {
                    return shortSummary ? `${friendlyTool} 执行失败：${shortSummary}` : `${friendlyTool} 执行失败。`;
                }
                return shortSummary ? `${friendlyTool} failed: ${shortSummary}` : `${friendlyTool} failed.`;
            }
            if (progressLanguage === 'zh') {
                return shortSummary ? `${friendlyTool} 已完成：${shortSummary}` : `${friendlyTool} 已完成。`;
            }
            return shortSummary ? `${friendlyTool} completed: ${shortSummary}` : `${friendlyTool} completed.`;
        }
        if (evt?.phase === 'limit') {
            return String(evt?.summary || (progressLanguage === 'zh' ? '工具调用次数已达上限。' : 'Tool call limit reached.'));
        }
        return '';
    };

    if (wantsStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof res.flushHeaders === 'function') {
            res.flushHeaders();
        }
        res.on('close', () => {
            streamClosedRef.value = true;
        });
        writeSse('status', { phase: 'started', requestId });
    }
    try {
        const finalMessages = [...messages];
        if (pageContext) {
            const lastMsgIndex = finalMessages.length - 1;
            const lastMsg = { ...finalMessages[lastMsgIndex] };
            if (lastMsg.role === 'user') {
                const prefix = `[Context from active page]:\n${pageContext}\n\n[User Query]:\n`;
                if (typeof lastMsg.content === 'string') {
                    lastMsg.content = prefix + lastMsg.content;
                } else if (Array.isArray(lastMsg.content)) {
                    const parts = [...lastMsg.content];
                    const ti = parts.findIndex((p) => p?.type === 'text');
                    if (ti >= 0) {
                        parts[ti] = { ...parts[ti], text: prefix + (parts[ti].text || '') };
                    } else {
                        parts.unshift({ type: 'text', text: prefix.trimEnd() });
                    }
                    lastMsg.content = parts;
                }
                finalMessages[lastMsgIndex] = lastMsg;
            }
        }
        const lastUserMsg = finalMessages.slice().reverse().find((m) => m?.role === 'user');
        let userInput = '';
        if (lastUserMsg) {
            if (typeof lastUserMsg.content === 'string') {
                userInput = lastUserMsg.content;
            } else if (Array.isArray(lastUserMsg.content)) {
                userInput = lastUserMsg.content
                    .map((p) => (p?.type === 'text' && p.text ? p.text : ''))
                    .filter(Boolean)
                    .join('\n');
            }
        }

        let messagesToSend = finalMessages;
        try {
            const dlpResult = await scanAndEnforceDlp({
                tenantId: tenantIdFromReq(req),
                userId: caller.userId,
                requestId,
                text: userInput,
            });

            if (dlpResult.hasSensitiveData) {
                const action = dlpResult.action || 'log';
                
                if (action === 'block') {
                    if (wantsStream) {
                        writeSse('error', {
                            error: 'Request blocked: sensitive data detected',
                            code: 'DLP_BLOCKED',
                            findings: dlpResult.findings?.map((f) => ({ type: f.type })) || [],
                        });
                        if (!streamClosedRef.value) {
                            res.end();
                        }
                        return;
                    }
                    return res.status(400).json({
                        error: 'Request blocked: sensitive data detected',
                        code: 'DLP_BLOCKED',
                        findings: dlpResult.findings?.map(f => ({ type: f.type })) || [],
                    });
                }

                if (action === 'mask' && dlpResult.masked && userInput) {
                    const lastIdx = messagesToSend.length - 1;
                    const lastMsg = messagesToSend[lastIdx];
                    if (lastMsg?.role === 'user') {
                        if (typeof lastMsg.content === 'string') {
                            messagesToSend = [
                                ...messagesToSend.slice(0, lastIdx),
                                { ...lastMsg, content: dlpResult.masked },
                            ];
                        } else if (Array.isArray(lastMsg.content)) {
                            const maskedParts = lastMsg.content.map(part => {
                                if (part?.type === 'text' && part.text) {
                                    const originalText = part.text;
                                    let maskedText = originalText;
                                    for (const finding of dlpResult.findings || []) {
                                        if (finding.match) {
                                            const replacement = {
                                                email: '[EMAIL]',
                                                phone: '[PHONE]',
                                                credit_card: '[CREDIT_CARD]',
                                                ssn: '[ID_NUMBER]',
                                                api_key: '[API_KEY]',
                                            }[finding.type] || '[REDACTED]';
                                            maskedText = maskedText.split(finding.match).join(replacement);
                                        }
                                    }
                                    return { ...part, text: maskedText };
                                }
                                return part;
                            });
                            messagesToSend = [
                                ...messagesToSend.slice(0, lastIdx),
                                { ...lastMsg, content: maskedParts },
                            ];
                        }
                    }
                }
            }
        } catch (dlpError) {
            reportErrorToSystemLog(dlpError, req);
            console.error('[ai_chat] DLP enforcement failed:', dlpError?.message || dlpError);
            
            // Phase 1 Trust & Safety: explicit DLP failure mode policy
            // Check if tenant requires fail-closed mode (default to fail-open for backward compat)
            const dlpFailClosed = req.headers['x-dlp-fail-closed'] === 'true';
            if (dlpFailClosed) {
                if (wantsStream) {
                    writeSse('error', {
                        error: 'Security check failed - request blocked for safety',
                        code: 'DLP_SCAN_FAILED',
                        details: 'DLP policy enforcement encountered an error. In strict mode, requests are blocked when security checks cannot complete.',
                    });
                    if (!streamClosedRef.value) {
                        res.end();
                    }
                    return;
                }
                return res.status(503).json({
                    error: 'Security check failed - request blocked for safety',
                    code: 'DLP_SCAN_FAILED',
                    details: 'DLP policy enforcement encountered an error. In strict mode, requests are blocked when security checks cannot complete.',
                });
            }
            // Fail-open: log and continue (existing behavior)
        }

        const reqTenantId = await getAiChatTenantId(req);
        console.log(`[ai_chat] tenantId resolution: auth.tenantId=${req.auth?.tenantId}, resolvedTenant.id=${req.resolvedTenant?.id}, final=${reqTenantId}, userId=${caller.userId}`);
        
        const result = await chatWithTools({
            messages: messagesToSend,
            sessionId,
            provider,
            modelName,
            tenantId: reqTenantId,
            caller,
            operation,
            useModule,
            attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : [],
            requestId,
            onToolProgress: wantsStream
                ? async (evt) => {
                    const text = formatToolProgressMessage(evt);
                    if (!text) return;
                    writeSse('tool_progress', {
                        text,
                        phase: evt?.phase || '',
                        toolName: String(evt?.toolName || ''),
                        round: Number(evt?.round || 0),
                        ok: evt?.ok,
                    });
                }
                : undefined,
        });

        await logChatTurn({
            requestId,
            userId: caller.userId,
            userName: caller.userName,
            source: 'api',
            sessionOrTraceId: sessionId || undefined,
            durationMs: Date.now() - startedAt,
            resultStatus: 'ok',
            userInput: userInput || undefined,
            aiOutput: result.content || '',
        }).catch(() => {});

        await logNonGatewayAiRequest(req, {
            requestId,
            operation,
            provider: result.provider,
            model: result.modelName,
            usage: result.usage,
            status: 'success',
        });

        if (wantsStream) {
            writeSse('final', {
                role: 'assistant',
                content: result.content,
                provider: result.provider,
                modelName: result.modelName,
                toolCalls: Array.isArray(result.toolCalls) ? result.toolCalls : [],
                toolCallCount: Number(result.toolCallCount || 0),
            });
            if (!streamClosedRef.value) {
                res.end();
            }
            return;
        }
        return res.json({
            role: 'assistant',
            content: result.content,
            provider: result.provider,
            modelName: result.modelName,
            toolCalls: Array.isArray(result.toolCalls) ? result.toolCalls : [],
            toolCallCount: Number(result.toolCallCount || 0),
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        await logChatTurn({
            requestId,
            userId: caller.userId,
            userName: caller.userName,
            source: 'api',
            sessionOrTraceId: sessionId || undefined,
            durationMs: Date.now() - startedAt,
            resultStatus: 'INTERNAL_ERROR',
            userInput: undefined,
            aiOutput: null,
        }).catch(() => {});
        await logNonGatewayAiRequest(req, {
            requestId,
            operation,
            provider: provider || 'unknown',
            model: modelName || 'unknown',
            usage: null,
            status: 'error',
            errorCode: error?.code || 'AI_CHAT_FAILED',
        });
        const auditUrl = getAuditUrlForRequestId(requestId);
        
        // Phase 1 Trust & Safety: normalize error taxonomy for client display
        const normalizeErrorCode = (err) => {
            const code = String(err?.code || '').toUpperCase();
            if (code === 'TENANT_REQUIRED') return { code: 'TENANT_REQUIRED', status: 403, message: err?.message || 'Tenant context required. Please log in again.' };
            if (code === 'FORBIDDEN') return { code: 'FORBIDDEN', status: 403, message: 'Access denied' };
            if (code === 'AI_PROVIDER_UNREACHABLE') return { code: 'PROVIDER_UNREACHABLE', status: 502, message: 'Model provider is unreachable' };
            if (code === 'DLP_BLOCKED') return { code: 'DLP_BLOCKED', status: 400, message: 'Request blocked by security policy' };
            if (code === 'STORAGE_QUOTA_EXCEEDED') return { code: 'QUOTA_EXCEEDED', status: 403, message: 'Storage quota exceeded' };
            if (String(err?.message || '').toLowerCase().includes('timeout')) return { code: 'TIMEOUT', status: 504, message: 'Request timed out' };
            if (err?.status === 400 || code === 'VALIDATION_ERROR') return { code: 'VALIDATION_ERROR', status: 400, message: 'Invalid request' };
            return { code: 'UNKNOWN', status: 500, message: 'Failed to process chat request' };
        };
        
        const normalized = normalizeErrorCode(error);
        if (wantsStream) {
            writeSse('error', {
                error: normalized.message,
                code: normalized.code,
                details: error.message,
                requestId,
                ...(auditUrl && { auditUrl }),
            });
            if (!streamClosedRef.value) {
                res.end();
            }
            return;
        }
        res.status(normalized.status).json({
            error: normalized.message,
            code: normalized.code,
            details: error.message,
            requestId,
            ...(auditUrl && { auditUrl }),
        });
    }
});

// Optimize RDTASK prompt using active AI models with fallback
router.post('/optimize-rdtask-prompt', async (req, res) => {
    const { prompt } = req.body;
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({ error: 'prompt string is required' });
    }

    let models;
    let singleModelOnly = false;
    try {
        const resolved = await getAiModelForModule('rd_task_optimize', () => getAllActiveAiModels(), 'rd_task_optimize');
        if (resolved.fromAssignment && resolved.model) {
            models = [resolved.model];
            singleModelOnly = true;
        } else {
            models = Array.isArray(resolved.model) ? resolved.model : [resolved.model];
        }
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[optimize-rdtask-prompt] Failed to load AI models:', error.message);
        return res.status(500).json({ error: 'Failed to load AI model configurations' });
    }
    if (!models || models.length === 0) {
        return res.status(404).json({ error: 'No active AI model configured. Please activate a model in Settings.' });
    }

    const systemMessage = [
        'You are an AI prompt optimization specialist.',
        'Your task is to optimize an RDTASK prompt that will be sent to an AI coding assistant (Cursor Agent) to implement code changes in a repository.',
        '',
        'Optimize the prompt for:',
        '1. Clarity and precision of requirements',
        '2. Better structured task breakdown and implementation guidance',
        '3. Clear acceptance criteria and verification steps',
        '4. Actionable, unambiguous instructions',
        '',
        'Rules:',
        '- Keep ALL factual information unchanged: task ID, file paths, product line, project paths, archive paths, and any technical identifiers.',
        '- Do NOT remove any required sections (e.g. "Required:" checklist).',
        '- You may restructure, clarify, and add helpful context.',
        '- Return ONLY the optimized prompt text. No explanation, no markdown wrapper.'
    ].join('\n');

    const messages = [
        { role: 'system', content: systemMessage },
        { role: 'user', content: prompt.trim() }
    ];

    const errors = [];
    for (const model of models) {
        try {
            const callRequestId = randomUUID();
            const optimized = await callAiModel(model, messages, {
                temperature: 0.4,
                max_tokens: 4096,
                returnMetadata: true,
                _meta: { operation: 'optimize_rdtask_prompt', requestId: callRequestId }
            });
            await settleDirectAiWalletUsage(req, optimized, model, 'optimize_rdtask_prompt', callRequestId);
            const optimizedText = typeof optimized?.content === 'string' ? optimized.content.trim() : '';
            if (optimizedText) {
                await logNonGatewayAiRequest(req, {
                    requestId: callRequestId,
                    operation: 'optimize_rdtask_prompt',
                    provider: optimized.provider || model.provider,
                    model: optimized.modelName || model.modelName,
                    usage: optimized.usage,
                    status: 'success',
                });
                return res.json({
                    optimizedPrompt: optimizedText,
                    provider: optimized.provider || model.provider,
                    modelName: optimized.modelName || model.modelName
                });
            }
            errors.push(`${model.provider}: empty response`);
        } catch (error) {
            reportErrorToSystemLog(error, req);
            console.error(`[optimize-rdtask-prompt] ${model.provider} failed:`, error.message);
            await logNonGatewayAiRequest(req, {
                requestId: randomUUID(),
                operation: 'optimize_rdtask_prompt',
                provider: model.provider,
                model: model.modelName,
                usage: null,
                status: 'error',
                errorCode: error?.code || 'AI_CHAT_FAILED',
            });
            if (singleModelOnly) throw error;
            errors.push(`${model.provider}: ${error.message}`);
        }
    }

    res.status(502).json({
        error: 'All AI models failed to optimize the prompt',
        details: errors
    });
});

router.post('/optimize-rdtask-task-fields', async (req, res) => {
    const { title, description } = req.body || {};
    const normalizedTitle = typeof title === 'string' ? title.trim() : '';
    const normalizedDescription = typeof description === 'string' ? description.trim() : '';
    if (!normalizedTitle && !normalizedDescription) {
        return res.status(400).json({ error: 'title or description is required' });
    }

    let models;
    let singleModelOnly = false;
    try {
        const resolved = await getAiModelForModule('rd_task_optimize', () => getAllActiveAiModels(), 'rd_task_optimize');
        if (resolved.fromAssignment && resolved.model) {
            models = [resolved.model];
            singleModelOnly = true;
        } else {
            models = Array.isArray(resolved.model) ? resolved.model : [resolved.model];
        }
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[optimize-rdtask-task-fields] Failed to load AI models:', error.message);
        return res.status(500).json({ error: 'Failed to load AI model configurations' });
    }
    if (!models || models.length === 0) {
        return res.status(404).json({ error: 'No active AI model configured. Please activate a model in Settings.' });
    }

    const systemMessage = [
        'You are a task writing assistant.',
        'Your job is to improve an RDTASK title and description for clarity and actionability.',
        '',
        'Rules:',
        '- Preserve the original meaning and all factual details.',
        '- Do NOT add new requirements or remove existing requirements.',
        '- Keep the same language as the input (Chinese stays Chinese, English stays English).',
        '- If the input contains HTML entities or tags, convert to clean plain text while preserving meaning.',
        '- Output JSON only, no markdown, no explanation.',
        '',
        'JSON schema:',
        '{',
        '  "optimizedTitle": "<string>",',
        '  "optimizedDescription": "<string>"',
        '}'
    ].join('\n');

    const userPayload = JSON.stringify({
        title: normalizedTitle,
        description: normalizedDescription
    });

    const messages = [
        { role: 'system', content: systemMessage },
        { role: 'user', content: userPayload }
    ];

    const errors = [];
    for (const model of models) {
        try {
            const callRequestId = randomUUID();
            const raw = await callAiModel(model, messages, {
                temperature: 0.3,
                max_tokens: 2048,
                returnMetadata: true,
                _meta: { operation: 'optimize_rdtask_task_fields', requestId: callRequestId }
            });
            await settleDirectAiWalletUsage(req, raw, model, 'optimize_rdtask_task_fields', callRequestId);
            const text = typeof raw?.content === 'string' ? raw.content.trim() : '';
            const jsonMatch = text.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                errors.push(`${model.provider}: invalid response`);
                continue;
            }
            let parsed;
            try {
                parsed = JSON.parse(jsonMatch[0]);
            } catch {
                errors.push(`${model.provider}: invalid json`);
                continue;
            }
            const optimizedTitle = typeof parsed?.optimizedTitle === 'string' ? parsed.optimizedTitle.trim() : '';
            const optimizedDescription = typeof parsed?.optimizedDescription === 'string' ? parsed.optimizedDescription.trim() : '';
            if (!optimizedTitle && !optimizedDescription) {
                errors.push(`${model.provider}: empty result`);
                continue;
            }
            await logNonGatewayAiRequest(req, {
                requestId: callRequestId,
                operation: 'optimize_rdtask_task_fields',
                provider: raw.provider || model.provider,
                model: raw.modelName || model.modelName,
                usage: raw.usage,
                status: 'success',
            });
            return res.json({
                optimizedTitle: optimizedTitle || normalizedTitle,
                optimizedDescription: optimizedDescription || normalizedDescription,
                provider: raw.provider || model.provider,
                modelName: raw.modelName || model.modelName
            });
        } catch (error) {
            reportErrorToSystemLog(error, req);
            console.error(`[optimize-rdtask-task-fields] ${model.provider} failed:`, error.message);
            await logNonGatewayAiRequest(req, {
                requestId: randomUUID(),
                operation: 'optimize_rdtask_task_fields',
                provider: model.provider,
                model: model.modelName,
                usage: null,
                status: 'error',
                errorCode: error?.code || 'AI_CHAT_FAILED',
            });
            if (singleModelOnly) throw error;
            errors.push(`${model.provider}: ${error.message}`);
        }
    }

    res.status(502).json({
        error: 'All AI models failed to optimize task fields',
        details: errors
    });
});

// ==================== AI Chat Prompt Autocomplete (Phase 5) ====================

/**
 * Task 5.1 & 5.2: Prompt autocomplete hints endpoint
 * 
 * Contract:
 * - Request: { prefix: string, language: string, pageContext?: string, limit?: number }
 * - Response: { hints: Array<{ suggestedText: string, score: number, source: 'personal_history', matchedPrefix: string }> }
 * 
 * Feature flag: chat_prompt_ghost_autocomplete_v1
 * - Default: off
 * - Tenant-targeted rollout
 * - Privacy: user-level isolation only, no tenant-shared prompts
 */
router.get('/autocomplete-hints', requireUserId, async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const userId = parseInt(req.headers['x-user-id'], 10);
        
        if (!Number.isFinite(userId) || userId <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const prefix = String(req.query.prefix || '').trim();
        const language = String(req.query.lang || 'zh').toLowerCase();
        const limit = Math.min(parseInt(req.query.limit) || 5, 10);

        // Task 5.2: Minimum prefix length = 2
        if (prefix.length < 2) {
            return res.json({ hints: [], prefix, reason: 'prefix_too_short' });
        }

        // Task 5.2: Sensitive pattern filtering - skip if contains potential sensitive content
        const sensitivePatterns = [
            /\b(password|密码|secret|token|api[_-]?key)\b/i,
            /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/, // credit card
            /\b\d{3}[-\s]?\d{2}[-\s]?\d{4}\b/, // SSN
        ];
        if (sensitivePatterns.some(p => p.test(prefix))) {
            return res.json({ hints: [], prefix, reason: 'filtered' });
        }

        // Task 5.2: Query user's recent successful prompts (personal history only)
        // Use subquery to get recent prompts first, then dedupe
        const [rows] = await pool.query(
            `SELECT userPrompt FROM (
               SELECT content as userPrompt, MAX(created_at) as latest
               FROM chat_history
               WHERE tenant_id <=> ?
                 AND user_id = ?
                 AND role = 'user'
                 AND content IS NOT NULL
                 AND LENGTH(content) > 5
                 AND LOWER(content) LIKE CONCAT(LOWER(?), '%')
               GROUP BY content
               ORDER BY latest DESC
               LIMIT ?
             ) AS recent_prompts`,
            [tid, userId, prefix, limit * 2]
        );

        // Task 5.2: Build ranked hints with prefix match strength and recency
        const hints = (rows || [])
            .map((row, idx) => {
                const text = String(row.userPrompt || '').trim();
                if (!text || text.length <= prefix.length) return null;
                
                // Skip if same as prefix (user already typed full message)
                if (text.toLowerCase() === prefix.toLowerCase()) return null;
                
                // Score: higher for exact prefix match, recency bonus
                const exactPrefixMatch = text.toLowerCase().startsWith(prefix.toLowerCase());
                const recencyBonus = Math.max(0, 10 - idx);
                const score = (exactPrefixMatch ? 50 : 30) + recencyBonus;
                
                return {
                    suggestedText: text,
                    score,
                    source: 'personal_history',
                    matchedPrefix: prefix,
                };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);

        res.json({ hints, prefix, language });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai_chat] autocomplete-hints error:', error);
        // Task 5.2: Timeout/fallback to empty list
        res.json({ hints: [], error: 'fetch_failed' });
    }
});

// ==================== AI Chat Suggestions ====================

// Default suggestions for immediate response when DB is empty
const DEFAULT_SUGGESTIONS_INLINE = {
    zh: [
        { id: -1, text: '查看我的待处理工单', module: 'tickets', weight: 10 },
        { id: -2, text: '列出最近添加的客户', module: 'customers', weight: 9 },
        { id: -3, text: '搜索知识库文档', module: 'knowledge', weight: 8 },
        { id: -4, text: '查看我的待办任务', module: 'tasks', weight: 7 },
        { id: -5, text: '查看R&D项目进度', module: 'rd_projects', weight: 6 },
    ],
    en: [
        { id: -1, text: 'Show my open tickets', module: 'tickets', weight: 10 },
        { id: -2, text: 'List recent customers', module: 'customers', weight: 9 },
        { id: -3, text: 'Search knowledge base', module: 'knowledge', weight: 8 },
        { id: -4, text: 'View my todo list', module: 'tasks', weight: 7 },
        { id: -5, text: 'Check R&D project progress', module: 'rd_projects', weight: 6 },
    ],
};

// Get suggestions for chat - Phase 2: Non-blocking with async refresh
router.get('/suggestions', requireUserId, async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const language = req.query.lang || 'zh';
        const limit = Math.min(parseInt(req.query.limit) || 10, 20);

        console.log(`[ai_chat] GET /suggestions - tid=${tid}, lang=${language}, limit=${limit}`);

        // Phase 2: Serve cached/default suggestions immediately (non-blocking)
        let suggestions = await getActiveSuggestions(tid, language, limit);
        
        // If no cached suggestions, return defaults immediately
        if (!suggestions || suggestions.length === 0) {
            suggestions = DEFAULT_SUGGESTIONS_INLINE[language] || DEFAULT_SUGGESTIONS_INLINE.zh;
            console.log(`[ai_chat] No cached suggestions, returning ${suggestions.length} defaults`);
        }
        
        // Respond immediately with whatever we have
        res.json({ suggestions, language });

        // Check if refresh is needed and trigger async (don't block response)
        needsSuggestionRefresh(tid, language).then(shouldRefresh => {
            if (shouldRefresh) {
                console.log(`[ai_chat] Async refresh triggered for tid=${tid}, lang=${language}`);
                refreshSuggestions(tid, language).catch(err => {
                    console.error('[ai_chat] Async refresh failed:', err?.message);
                });
            }
        }).catch(err => {
            console.error('[ai_chat] needsSuggestionRefresh check failed:', err?.message);
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai_chat] Failed to get suggestions:', error);
        // Even on error, try to return defaults
        const language = req.query.lang || 'zh';
        const defaults = DEFAULT_SUGGESTIONS_INLINE[language] || DEFAULT_SUGGESTIONS_INLINE.zh;
        res.json({ suggestions: defaults, language, fromCache: false });
    }
});

// Record suggestion click
router.post('/suggestions/:id/click', requireUserId, async (req, res) => {
    try {
        const tid = tenantIdFromReq(req);
        const uid = parseInt(req.headers['x-user-id'], 10);
        const suggestionId = parseInt(req.params.id, 10);

        if (!Number.isFinite(uid) || uid <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!Number.isFinite(suggestionId) || suggestionId <= 0) {
            return res.status(400).json({ error: 'Invalid suggestion ID' });
        }

        await recordSuggestionClick(tid, uid, suggestionId);
        res.json({ ok: true });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai_chat] Failed to record click:', error);
        res.status(500).json({ error: 'Failed to record click' });
    }
});

// ==================== AI Chat Telemetry ====================

// Collect client-side UX telemetry events (Phase 0: Instrumentation Baseline)
router.post('/telemetry', requireUserId, async (req, res) => {
    try {
        const events = req.body?.events;
        if (!Array.isArray(events) || events.length === 0) {
            return res.status(400).json({ error: 'events array is required' });
        }

        const tid = tenantIdFromReq(req);
        const uid = parseInt(req.headers['x-user-id'], 10);

        // Log metrics for monitoring (can be extended to store in DB or send to metrics backend)
        for (const event of events.slice(0, 50)) {
            const eventType = String(event?.eventType || '').trim();
            if (!eventType) continue;
            
            console.log('[ai_chat_telemetry]', JSON.stringify({
                tenantId: tid,
                userId: uid,
                eventType,
                sessionId: event.sessionId || null,
                durationMs: event.durationMs || null,
                errorCategory: event.errorCategory || null,
                modelProvider: event.modelProvider || null,
                metadata: event.metadata || null,
                clientTimestamp: event.timestamp || null,
                serverTimestamp: Date.now(),
            }));
        }

        res.json({ ok: true, received: Math.min(events.length, 50) });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai_chat] telemetry endpoint error:', error);
        res.status(500).json({ error: 'Failed to process telemetry' });
    }
});

// Force refresh suggestions (admin/internal)
router.post('/suggestions/refresh', async (req, res) => {
    try {
        const tid = await getAiChatTenantId(req);
        const language = req.body?.language || 'zh';

        const suggestions = await refreshSuggestions(tid, language);
        res.json({ ok: true, count: suggestions.length });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai_chat] Failed to refresh suggestions:', error);
        res.status(500).json({
            error: 'Failed to refresh suggestions',
            details: error.message,
        });
    }
});

export default router;
