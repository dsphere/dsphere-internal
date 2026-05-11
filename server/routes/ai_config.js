import express from 'express';
import OpenAI from 'openai';
import pool from '../db.js';
import { decryptApiKey, encryptApiKey } from '../utils/apiKeyEncryption.js';
import { logAction } from '../auditService.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';
import {
    parseModuleAssignmentStoredValue,
    getTenantAiModeAndPlatformIds,
    fetchEnabledPlatformAiModelRows,
    AGENT_DIALECT,
    getActiveAiModel,
} from '../utils/aiModelHelper.js';
import { decrypt as decryptGlobal } from '../encryption.js';
import { getVibeCodeAgentByIdForUser, isGlobalVibeRuleActive } from '../modules/dsphere_cli/vibe/dspherecli.vibeCoding.service.js';
import {
    ASSISTANT_COMPONENT_CATALOG,
    ASSISTANT_COMPONENT_KEY_SET,
    listTenantAssistantComponentAccess,
    upsertTenantAssistantComponentAccess,
} from '../skills/assistantComponentAccess.service.js';

const router = express.Router();

const MODULE_KEYS = [
    'web_ai_chat', 'mobile_ai_chat', 'feishu_ai', 'rd_task_optimize', 'qa_automation', 'hr_certificate_parse',
    'invoice_text_parse', 'invoice_image_parse', 'recruitment_resume', 'recruitment_evaluate', 'report_summary',
    'dsphere_cli_skill_match',
    'dsphere_cli_default',
    'dsphere_cli_unknown_command_plan',
    'dsphere_cli_browser_plan',
    'dsphere_cli_terminal_plan',
    'dsphere_cli_filesystem_plan',
    'dsphere_cli_extension_plan_step',
    'dsphere_cli_dom_clean',
    'dsphere_cli_computer_task_plan',
    'dsphere_cli_code_plan',
    'dsphere_cli_embedding',
    // Binds a model row to "ship its api_key/base_url/model to the dsphere-cli
    // runner subprocess" — consumed by selectClaudeRunnerCredential().
    'dsphere_cli_runner_credential',
    'product_requirement_doc', 'rd_task_translate', 'prd_risk_evaluate'
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isUuid = (s) => UUID_RE.test(String(s || '').trim());

const DIALECT_WHITELIST = new Set(['openai', 'anthropic']);

/**
 * Normalize + validate the endpoints array. Returns
 *   { ok: true, endpoints: [...] } or { ok: false, error: '...' }
 *
 * Rules (spec §2.3):
 * - every element has non-empty string base_url and whitelisted dialect
 * - no duplicate dialects
 * - if zero is_default, force the first element true
 * - if >1 is_default, keep the first true, force the rest false
 * - if raw is null/undefined, synthesize one default entry from legacyBaseUrl
 */
function normalizeEndpoints(raw, legacyBaseUrl) {
    if (raw === undefined || raw === null) {
        const url = String(legacyBaseUrl || '').trim();
        if (!url) return { ok: false, error: 'base_url or endpoints is required' };
        return { ok: true, endpoints: [{ dialect: 'openai', base_url: url, is_default: true }] };
    }
    if (!Array.isArray(raw) || raw.length === 0) {
        return { ok: false, error: 'endpoints must be a non-empty array' };
    }
    const seenDialects = new Set();
    const out = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') {
            return { ok: false, error: 'endpoint entries must be objects' };
        }
        const dialect = String(item.dialect || '').trim().toLowerCase();
        const base_url = String(item.base_url || '').trim();
        if (!DIALECT_WHITELIST.has(dialect)) {
            return { ok: false, error: `unknown dialect: ${dialect}` };
        }
        if (seenDialects.has(dialect)) {
            return { ok: false, error: `duplicate dialect: ${dialect}` };
        }
        if (!base_url) {
            return { ok: false, error: `endpoint base_url is required (dialect=${dialect})` };
        }
        seenDialects.add(dialect);
        out.push({ dialect, base_url, is_default: Boolean(item.is_default) });
    }
    const firstTrueIdx = out.findIndex((e) => e.is_default);
    if (firstTrueIdx < 0) {
        out[0].is_default = true;
    } else {
        out.forEach((e, i) => { e.is_default = i === firstTrueIdx; });
    }
    return { ok: true, endpoints: out };
}

function defaultEndpointUrl(endpoints) {
    const found = endpoints.find((e) => e.is_default);
    return found?.base_url || endpoints[0]?.base_url || '';
}

/** @param {import('express').Request} req */
const resolveActorUserId = (req) => {
    const fromAuth = req.auth?.userId;
    if (fromAuth != null && Number(fromAuth) > 0) return Number(fromAuth);
    const h = parseInt(String(req.headers['x-user-id'] || '').trim(), 10);
    return Number.isFinite(h) && h > 0 ? h : null;
};

const buildConfigKey = (provider, modelName) => `${String(provider || '').trim().toLowerCase()}::${String(modelName || '').trim()}`;
const normalizeAiSource = (raw) => (String(raw || '').trim().toLowerCase() === 'platform' ? 'platform' : 'custom');
const normalizeModelAlias = (raw) => String(raw || '').trim();
const normalizeModelAliasLookup = (raw) => String(raw || '').trim().toLowerCase();

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const normalizeAssistantAccessEntries = (raw) => {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => ({
        componentKey: String(entry?.componentKey || '').trim(),
        canRead: entry?.canRead === true || entry?.canRead === 1 || entry?.canRead === '1',
        canUpdate: entry?.canUpdate === true || entry?.canUpdate === 1 || entry?.canUpdate === '1',
    }));
};

/** Fail-close: return tenant id or throw */
const requireTenantId = (req) => {
    const tid = tenantIdFromReq(req);
    if (!tid) {
        const err = new Error('Tenant context is required for AI config operations');
        err.code = 'TENANT_REQUIRED';
        err.statusCode = 403;
        throw err;
    }
    return tid;
};



/**
 * GET /api/ai-config/selectable?agent=claude_code|cursor
 *
 * Returns tenant-scoped ai_model_configs rows annotated with per-agent
 * compatibility for the NewTaskDialog. Inactive rows are returned (with
 * `compatible=false, incompatible_reason="Model is inactive…"`) so users
 * see why a familiar row is not selectable and what to do about it.
 *
 * Never throws on per-row parse issues; malformed endpoints JSON is treated
 * as an empty list (compatible=false with the missing-dialect reason).
 */
router.get('/selectable', async (req, res) => {
    try {
        const agent = String(req.query.agent || '').trim();
        const requiredDialect = AGENT_DIALECT[agent];
        if (!requiredDialect) {
            return res.status(400).json({
                error: `agent query param required; allowed: ${Object.keys(AGENT_DIALECT).join(', ')}`,
            });
        }
        const [rows] = await pool.query(
            `SELECT id, provider, model_name, is_active, endpoints
               FROM ai_model_configs`
        );
        const items = rows.map((row) => {
            let endpoints = [];
            try {
                if (Array.isArray(row.endpoints)) endpoints = row.endpoints;
                else if (row.endpoints) endpoints = JSON.parse(row.endpoints);
            } catch { endpoints = []; }
            if (!Array.isArray(endpoints)) endpoints = [];
            const isActive = Boolean(row.is_active);
            const hasRequiredDialect = endpoints.some((e) => e && e.dialect === requiredDialect);
            let compatible = false;
            let reason = null;
            if (!isActive) {
                reason = 'Model is inactive. Activate it in AI Model settings.';
            } else if (!hasRequiredDialect) {
                reason = `No ${requiredDialect} endpoint configured. Add one in AI Model settings.`;
            } else {
                compatible = true;
            }
            return {
                // Coerce to string — ai_model_configs.id is an integer column,
                // but the frontend `<option value>` round-trips through the DOM
                // as a string, and `form.modelId === item.id` would fail
                // (string vs. number) making every selection appear invalid.
                id: String(row.id),
                provider: row.provider,
                model_name: row.model_name,
                is_active: isActive,
                endpoints,
                compatible,
                incompatible_reason: reason,
            };
        });
        return res.json({
            agent,
            required_dialect: requiredDialect,
            items,
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ai-config/selectable] failed:', error);
        return res.status(500).json({ error: 'Failed to fetch selectable AI models' });
    }
});

// GET all AI configs
router.get('/', async (req, res) => {
    try {
        const tid = requireTenantId(req);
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
                    apiKey: '',
                    endpoints: [],
                    hasKey: Boolean(row.api_key_ciphertext && String(row.api_key_ciphertext).length > 0),
                    _aiSource: 'platform',
                }));
            return res.json(configs);
        }

        const [rows] = await pool.query(
            `SELECT ai.id,
                    ai.provider,
                    ai.api_key,
                    ai.base_url,
                    ai.endpoints,
                    ai.model_name,
                    ai.model_alias,
                    ai.is_active,
                    ai.updated_at,
                    ai.source,
                    ai.platform_model_config_id,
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

        const configs = await Promise.all(rows.map(async (row) => {
            const normalizedSource = normalizeAiSource(row.source);
            let resolvedApiKey = '';
            if (normalizedSource !== 'platform' && row.api_key) {
                try {
                    resolvedApiKey = (await decryptApiKey(row.api_key, tid)) || '';
                } catch {
                    resolvedApiKey = '';
                }
            }

            let parsedEndpoints = [];
            try {
                if (Array.isArray(row.endpoints)) {
                    parsedEndpoints = row.endpoints;
                } else if (row.endpoints) {
                    parsedEndpoints = JSON.parse(row.endpoints);
                }
            } catch { parsedEndpoints = []; }

            return {
                ...row,
                _aiSource: normalizedSource,
                endpoints: parsedEndpoints,
                apiKey: resolvedApiKey,
                hasKey: row.has_key === 1 || row.has_key === true
            };
        }));

        res.json(configs);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch AI configurations' });
    }
});

// POST (Upsert) AI config
router.post('/', async (req, res) => {
    const {
        provider,
        apiKey,
        baseUrl,
        modelName,
        modelAlias,
        isActive,
        source,
        platformModelConfigId,
        originalProvider,
        originalModelName
    } = req.body;
    const userName = req.headers['x-user-name'] || 'System';
    const normalizedSource = normalizeAiSource(source);
    let normalizedProvider = String(provider || '').trim().toLowerCase();
    let normalizedModelName = String(modelName || '').trim();
    const normalizedModelAlias = normalizeModelAlias(modelAlias);
    const normalizedOriginalProvider = String(originalProvider || '').trim().toLowerCase();
    const normalizedOriginalModelName = String(originalModelName || '').trim();

    if (!normalizedProvider) {
        return res.status(400).json({ error: 'Provider is required' });
    }
    if (!normalizedModelName) {
        return res.status(400).json({ error: 'Model Name is required' });
    }
    if (!normalizedModelAlias) {
        return res.status(400).json({ error: 'Model Alias is required' });
    }

    try {
        const tid = requireTenantId(req);
        const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
        if (usePlatform && platformIds.length) {
            return res.status(403).json({
                error: 'AI models are managed by the platform operator. Switch to Custom Mode in System Configuration to edit API keys here.',
                code: 'AI_MODELS_PLATFORM_MODE',
            });
        }

        let normalizedPlatformModelConfigId = null;
        let normalizedBaseUrl = baseUrl;
        let endpointsJson = null;

        if (normalizedSource === 'platform') {
            const pid = Math.floor(Number(platformModelConfigId));
            if (!Number.isFinite(pid) || pid <= 0) {
                return res.status(400).json({ error: 'Platform model reference is required for Platform source' });
            }
            const [platformRows] = await pool.query(
                `SELECT id, provider, model_name, base_url
                 FROM platform_ai_model_configs
                 WHERE id = ? AND is_enabled = 1
                 LIMIT 1`,
                [pid]
            );
            const platformRow = platformRows?.[0];
            if (!platformRow) {
                return res.status(400).json({ error: 'Selected platform model is not available' });
            }
            normalizedPlatformModelConfigId = Number(platformRow.id);
            normalizedProvider = String(platformRow.provider || '').trim().toLowerCase();
            normalizedModelName = String(platformRow.model_name || '').trim();
            normalizedBaseUrl = platformRow.base_url || '';
        } else {
            const endpointsResult = normalizeEndpoints(req.body?.endpoints, baseUrl);
            if (!endpointsResult.ok) {
                return res.status(400).json({ error: endpointsResult.error });
            }
            const endpoints = endpointsResult.endpoints;
            endpointsJson = JSON.stringify(endpoints);
            normalizedBaseUrl = defaultEndpointUrl(endpoints);
        }
        let existing = [];
        if (normalizedOriginalProvider && normalizedOriginalModelName) {
            [existing] = await pool.query(
                'SELECT * FROM ai_model_configs WHERE tenant_id = ? AND LOWER(provider) = ? AND model_name = ?',
                [tid, normalizedOriginalProvider, normalizedOriginalModelName]
            );
        } else {
            [existing] = await pool.query(
                'SELECT * FROM ai_model_configs WHERE tenant_id = ? AND LOWER(provider) = ? AND model_name = ?',
                [tid, normalizedProvider, normalizedModelName]
            );
        }

        const trimmedApiKey = String(apiKey ?? '').trim();
        const shouldUpdateApiKey = normalizedSource !== 'platform' && Boolean(trimmedApiKey) && trimmedApiKey !== '******';
        let encryptedKey = null;
        if (shouldUpdateApiKey) {
            encryptedKey = await encryptApiKey(trimmedApiKey, tid);
            if (!encryptedKey) {
                return res.status(400).json({ error: 'Failed to encrypt API Key' });
            }
        }
        if (
            existing.length > 0
            && normalizedSource !== 'platform'
            && normalizeAiSource(existing[0]?.source) === 'platform'
            && !shouldUpdateApiKey
        ) {
            return res.status(400).json({ error: 'API Key is required when converting a platform reference to a custom model' });
        }

        if (existing.length > 0) {
            // Update
            const setClauses = [];
            const params = [];

            setClauses.push('source = ?');
            params.push(normalizedSource);

            if (normalizedSource === 'platform') {
                setClauses.push('platform_model_config_id = ?');
                params.push(normalizedPlatformModelConfigId);
                setClauses.push('api_key = NULL');
            } else {
                setClauses.push('platform_model_config_id = NULL');
            }

            if (shouldUpdateApiKey) {
                setClauses.push('api_key = ?');
                params.push(encryptedKey);
            }
            if (normalizedBaseUrl !== undefined) {
                setClauses.push('base_url = ?');
                params.push(normalizedBaseUrl);
            }
            if (endpointsJson !== null) {
                setClauses.push('endpoints = ?');
                params.push(endpointsJson);
            }
            setClauses.push('model_alias = ?');
            params.push(normalizedModelAlias);
            if (modelName !== undefined) {
                setClauses.push('model_name = ?');
                params.push(normalizedModelName);
            }
            if (isActive !== undefined) {
                setClauses.push('is_active = ?');
                params.push(isActive);
            }

            if (setClauses.length === 0) {
                return res.status(400).json({ error: 'No fields provided to update' });
            }

            let query = 'UPDATE ai_model_configs SET ';
            query += setClauses.join(', ');
            query += ' WHERE tenant_id = ? AND LOWER(provider) = ? AND model_name = ?';
            params.push(tid);
            if (normalizedOriginalProvider && normalizedOriginalModelName) {
                params.push(normalizedOriginalProvider, normalizedOriginalModelName);
            } else {
                params.push(normalizedProvider, normalizedModelName);
            }

            await pool.query(query, params);
            logAction('0', userName, 'UPDATE', 'Settings', '0', `Updated AI config for ${normalizedProvider}/${normalizedModelName}`, null, tid);
        } else {
            // Insert
            if (normalizedSource !== 'platform' && (!shouldUpdateApiKey || !encryptedKey)) {
                return res.status(400).json({ error: 'API Key is required for new configuration' });
            }

            await pool.query(
                `INSERT INTO ai_model_configs
                    (tenant_id, source, platform_model_config_id, provider, api_key, base_url, endpoints, model_name, model_alias, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    tid,
                    normalizedSource,
                    normalizedSource === 'platform' ? normalizedPlatformModelConfigId : null,
                    normalizedProvider,
                    normalizedSource === 'platform' ? null : encryptedKey,
                    normalizedBaseUrl || '',
                    endpointsJson,
                    normalizedModelName,
                    normalizedModelAlias,
                    isActive !== undefined ? isActive : true,
                ]
            );
            logAction('0', userName, 'CREATE', 'Settings', '0', `Created AI config for ${normalizedProvider}/${normalizedModelName}`, null, tid);
        }

        res.json({ success: true, message: 'Configuration saved' });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        if (error?.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'A configuration with this Provider + Model Name or Model Alias already exists' });
        }
        res.status(500).json({ error: 'Failed to save configuration' });
    }
});

// POST connectivity test for a provider/model config
router.post('/test-connectivity', async (req, res) => {
    const provider = String(req.body?.provider || '').trim().toLowerCase();
    const modelName = String(req.body?.modelName || '').trim();
    const baseUrl = String(req.body?.baseUrl || '').trim();
    const directApiKey = String(req.body?.apiKey || '').trim();

    if (!provider) {
        return res.status(400).json({ error: 'Provider is required' });
    }
    if (!modelName) {
        return res.status(400).json({ error: 'Model Name is required' });
    }
    if (!baseUrl) {
        return res.status(400).json({ error: 'Base URL is required' });
    }

    try {
        const tid = requireTenantId(req);
        const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
        if (usePlatform && platformIds.length && !directApiKey) {
            return res.status(403).json({
                error: 'Platform catalog API keys are not accessible from tenant APIs. Enter a temporary API key to test connectivity.',
                code: 'PLATFORM_API_KEY_NOT_ACCESSIBLE',
            });
        }
        let apiKey = directApiKey;
        if (!apiKey) {
            if (usePlatform && platformIds.length) {
                const prows = await fetchEnabledPlatformAiModelRows(platformIds);
                const pmatch = (prows || []).find(
                    (r) =>
                        String(r.provider || '').toLowerCase() === provider
                        && String(r.model_name || '') === String(modelName)
                );
                if (pmatch?.api_key_ciphertext) {
                    apiKey = (await decryptGlobal(pmatch.api_key_ciphertext, null)) || '';
                }
            } else {
                const [rows] = await pool.query(
                    `SELECT ai.api_key, ai.source, ai.platform_model_config_id, pm.api_key_ciphertext
                     FROM ai_model_configs ai
                     LEFT JOIN platform_ai_model_configs pm
                        ON pm.id = ai.platform_model_config_id
                       AND pm.is_enabled = 1
                     WHERE ai.tenant_id = ? AND LOWER(ai.provider) = ? AND ai.model_name = ? LIMIT 1`,
                    [tid, provider, modelName]
                );
                const row = rows?.[0];
                if (normalizeAiSource(row?.source) === 'platform') {
                    apiKey = row?.api_key_ciphertext ? ((await decryptGlobal(row.api_key_ciphertext, null)) || '') : '';
                } else {
                    const encrypted = row?.api_key;
                    apiKey = encrypted ? ((await decryptApiKey(encrypted, tid)) || '') : '';
                }
            }
        }
        if (!apiKey) {
            return res.status(400).json({ error: 'API Key is required for connectivity test' });
        }

        const client = new OpenAI({
            baseURL: baseUrl,
            apiKey
        });
        const completion = await client.chat.completions.create({
            model: modelName,
            messages: [{ role: 'user', content: 'Reply with OK only.' }],
            max_tokens: 8,
            temperature: 0
        }, {
            timeout: 15000
        });
        const text = String(completion?.choices?.[0]?.message?.content || '').trim();
        return res.json({
            success: true,
            message: text ? `Connectivity test passed: ${text}` : 'Connectivity test passed'
        });
    } catch (error) {
        const statusCode = Number(error?.status || error?.statusCode || 0) || 500;
        const detail = String(error?.message || '').trim();
        let message = 'Connectivity test failed';
        if (statusCode === 401) message = 'Authentication failed: invalid API key';
        else if (statusCode === 404) message = 'Model or endpoint not found';
        else if (statusCode === 429) message = 'Rate limited by model provider';
        else if (statusCode >= 500) message = 'Model provider service unavailable';
        if (detail && statusCode === 500) {
            message = `${message}. ${detail}`;
        }
        return res.status(statusCode).json({ error: message, statusCode });
    }
});

// POST Toggle Active Provider (Multiple allowed)
router.post('/active', async (req, res) => {
    const { provider, modelName, isActive } = req.body;
    const userName = req.headers['x-user-name'] || 'System';
    const normalizedProvider = String(provider || '').trim().toLowerCase();
    const normalizedModelName = String(modelName || '').trim();

    if (!normalizedProvider) {
        return res.status(400).json({ error: 'Provider is required' });
    }
    if (!normalizedModelName) {
        return res.status(400).json({ error: 'Model Name is required' });
    }

    try {
        const tid = requireTenantId(req);
        const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
        if (usePlatform && platformIds.length) {
            return res.status(403).json({
                error: 'AI model activation is managed in System Configuration (platform catalog) or by the operator.',
                code: 'AI_MODELS_PLATFORM_MODE',
            });
        }
        // Toggle the active status for the specified provider/model pair.
        const [result] = await pool.query(
            'UPDATE ai_model_configs SET is_active = ? WHERE tenant_id = ? AND LOWER(provider) = ? AND model_name = ?',
            [isActive !== undefined ? isActive : true, tid, normalizedProvider, normalizedModelName]
        );

        if (result.affectedRows === 0) {
            // If the provider doesn't exist yet, we can't activate it. User must configure it first.
            return res.status(404).json({ error: 'Provider/model configuration not found. Please configure it first.' });
        }

        logAction('0', userName, 'UPDATE', 'Settings', '0', `${isActive ? 'Activated' : 'Deactivated'} AI model ${normalizedProvider}/${normalizedModelName}`, null, tid);

        res.json({ success: true, message: `AI model ${normalizedProvider}/${normalizedModelName} ${isActive ? 'activated' : 'deactivated'}` });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to update model status' });
    }
});

// GET module model assignments (assignments + resolution per module)
router.get('/module-assignments', async (req, res) => {
    try {
        const tid = requireTenantId(req);
        const hasResolvableDefaultModel = await getActiveAiModel('module assignments', tid)
            .then(() => true)
            .catch(() => false);
        const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
        const platformRowsCache =
            usePlatform && platformIds.length ? await fetchEnabledPlatformAiModelRows(platformIds) : null;
        const [rows] = await pool.query(
            'SELECT module_key, assignment_value FROM ai_module_model_assignments WHERE tenant_id = ?',
            [tid]
        );
        const raw = {};
        (rows || []).forEach((r) => {
            const key = (r.module_key || '').trim();
            if (key) raw[key] = (r.assignment_value || '').trim();
        });
        const legacyInvoiceValue = raw.invoice_parse || '';
        const assignments = {};
        const resolution = {};
        for (const k of MODULE_KEYS) {
            const value = (
                raw[k]
                || ((k === 'invoice_text_parse' || k === 'invoice_image_parse') ? legacyInvoiceValue : '')
                || null
            );
            assignments[k] = value || null;
            if (!value) {
                resolution[k] = hasResolvableDefaultModel ? 'default' : 'unavailable';
                continue;
            }
            const parsed = parseModuleAssignmentStoredValue(value);
            if (parsed.kind === 'vibe') {
                if (!isUuid(parsed.ruleId)) {
                    resolution[k] = 'unavailable';
                    continue;
                }
                try {
                    const ok = await isGlobalVibeRuleActive(parsed.ruleId);
                    resolution[k] = ok ? 'assigned' : 'unavailable';
                } catch {
                    resolution[k] = 'unavailable';
                }
                continue;
            }
            if (parsed.kind === 'codeagent') {
                const actorId = resolveActorUserId(req);
                if (!actorId || !isUuid(parsed.agentId)) {
                    resolution[k] = 'unavailable';
                    continue;
                }
                try {
                    const row = await getVibeCodeAgentByIdForUser(parsed.agentId, actorId);
                    resolution[k] = row ? 'assigned' : 'unavailable';
                } catch {
                    resolution[k] = 'unavailable';
                }
                continue;
            }
            if (parsed.kind === 'local') {
                resolution[k] = 'assigned';
                continue;
            }
            if (parsed.kind === 'alias') {
                const [aliasRows] = await pool.query(
                    `SELECT ai.provider,
                            ai.model_name,
                            ai.api_key,
                            ai.source,
                            ai.platform_model_config_id,
                            pm.api_key_ciphertext
                     FROM ai_model_configs ai
                     LEFT JOIN platform_ai_model_configs pm
                        ON pm.id = ai.platform_model_config_id
                       AND pm.is_enabled = 1
                     WHERE ai.tenant_id = ? AND ai.is_active = 1 AND LOWER(ai.model_alias) = ? LIMIT 1`,
                    [tid, normalizeModelAliasLookup(parsed.alias)]
                );
                const aliasCfg = aliasRows?.[0];
                if (!aliasCfg) {
                    resolution[k] = 'unavailable';
                    continue;
                }
                const decrypted = normalizeAiSource(aliasCfg.source) === 'platform'
                    ? (aliasCfg.api_key_ciphertext ? await decryptGlobal(aliasCfg.api_key_ciphertext, null) : '')
                    : await decryptApiKey(aliasCfg.api_key, tid);
                resolution[k] = decrypted ? 'assigned' : 'unavailable';
                continue;
            }
            if (parsed.kind !== 'ai') {
                resolution[k] = 'unavailable';
                continue;
            }
            const { provider, modelName } = parsed;
            if (platformRowsCache) {
                const pmatch = platformRowsCache.find(
                    (r) =>
                        String(r.provider || '').toLowerCase() === String(provider).toLowerCase()
                        && String(r.model_name || '') === String(modelName)
                );
                if (!pmatch) {
                    resolution[k] = 'unavailable';
                    continue;
                }
                const d = pmatch.api_key_ciphertext
                    ? await decryptGlobal(pmatch.api_key_ciphertext, null)
                    : '';
                resolution[k] = d ? 'assigned' : 'unavailable';
                continue;
            }
            const [configRows] = await pool.query(
                `SELECT ai.api_key, ai.source, ai.platform_model_config_id, pm.api_key_ciphertext
                 FROM ai_model_configs ai
                 LEFT JOIN platform_ai_model_configs pm
                    ON pm.id = ai.platform_model_config_id
                   AND pm.is_enabled = 1
                 WHERE ai.tenant_id = ? AND ai.is_active = 1 AND LOWER(ai.provider) = ? AND ai.model_name = ? LIMIT 1`,
                [tid, provider, modelName]
            );
            if (!configRows?.length) {
                resolution[k] = 'unavailable';
                continue;
            }
            const cfg = configRows[0];
            const decrypted = normalizeAiSource(cfg.source) === 'platform'
                ? (cfg.api_key_ciphertext ? await decryptGlobal(cfg.api_key_ciphertext, null) : '')
                : await decryptApiKey(cfg.api_key, tid);
            resolution[k] = decrypted ? 'assigned' : 'unavailable';
        }
        res.json({ assignments, resolution });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch module assignments' });
    }
});

// PUT module model assignments (body: partial flat { [moduleKey]: "provider::modelName" | "" })
router.put('/module-assignments', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const userName = req.headers['x-user-name'] || 'System';
    const tid = requireTenantId(req);
    const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
    let allConfigs;
    if (usePlatform && platformIds.length) {
        const prows = await fetchEnabledPlatformAiModelRows(platformIds);
        allConfigs = (prows || []).map((p) => ({
            provider: p.provider,
            model_name: p.model_name,
            model_alias: '',
            api_key: p.api_key_ciphertext,
            _fromPlatform: true
        }));
    } else {
        const [rows] = await pool.query(
            `SELECT ai.provider,
                    ai.model_name,
                    ai.model_alias,
                    ai.api_key,
                    ai.source,
                    ai.platform_model_config_id,
                    pm.api_key_ciphertext
             FROM ai_model_configs ai
             LEFT JOIN platform_ai_model_configs pm
                ON pm.id = ai.platform_model_config_id
               AND pm.is_enabled = 1
             WHERE ai.tenant_id = ? AND ai.is_active = 1`,
            [tid]
        );
        allConfigs = (rows || []).map((r) => ({
            ...r,
            _fromPlatform: normalizeAiSource(r.source) === 'platform'
        }));
    }
    const configKeySet = new Set(allConfigs.map((r) => buildConfigKey(r.provider, r.model_name)));
    const configAliasMap = new Map();
    allConfigs.forEach((r) => {
        const alias = normalizeModelAliasLookup(r.model_alias);
        if (!alias) return;
        if (!configAliasMap.has(alias)) {
            configAliasMap.set(alias, r);
        }
    });

    const placeholders = MODULE_KEYS.map(() => '?').join(',');
    const [prevRows] = await pool.query(
        `SELECT module_key, assignment_value FROM ai_module_model_assignments WHERE tenant_id = ? AND module_key IN (${placeholders})`,
        [tid, ...MODULE_KEYS]
    );
    const prevMap = {};
    (prevRows || []).forEach((r) => {
        const mk = (r.module_key || '').trim();
        if (mk) prevMap[mk] = (r.assignment_value || '').trim();
    });

    const providedKeys = MODULE_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(body, k));
    if (providedKeys.length === 0) {
        return res.status(400).json({ error: 'No valid module keys provided' });
    }
    const toWrite = {};
    const changed = [];
    for (const k of providedKeys) {
        const raw = body[k];
        const value = (raw === undefined || raw === null) ? '' : String(raw).trim();
        toWrite[k] = value;
        const prev = prevMap[k] || '';
        if (prev !== value) changed.push(k);
        if (!value) continue;
        const parsed = parseModuleAssignmentStoredValue(value);
        if (parsed.kind === 'vibe') {
            if (k !== 'dsphere_cli_code_plan') {
                return res.status(400).json({ error: `Vibe Coding link is only allowed for dsphere_cli_code_plan (got ${k})` });
            }
            if (!isUuid(parsed.ruleId)) {
                return res.status(400).json({ error: 'Invalid Vibe Coding rule id' });
            }
            try {
                const ok = await isGlobalVibeRuleActive(parsed.ruleId);
                if (!ok) {
                    return res.status(400).json({
                        error: 'Selected Vibe Coding rule was not found or is inactive in the global rules catalog'
                    });
                }
            } catch (e) {
                return res.status(400).json({
                    error: `Cannot validate Vibe Coding rule: ${String(e?.message || e)}`
                });
            }
            continue;
        }
        if (parsed.kind === 'codeagent') {
            if (k !== 'dsphere_cli_code_plan') {
                return res.status(400).json({ error: `Code Agent link is only allowed for dsphere_cli_code_plan (got ${k})` });
            }
            if (!isUuid(parsed.agentId)) {
                return res.status(400).json({ error: 'Invalid Code Agent id' });
            }
            const actorId = resolveActorUserId(req);
            if (!actorId) {
                return res.status(401).json({ error: 'Sign in to assign a Code Agent for Code Planner' });
            }
            try {
                const row = await getVibeCodeAgentByIdForUser(parsed.agentId, actorId);
                if (!row) {
                    return res.status(400).json({ error: 'Selected Code Agent was not found for your account' });
                }
            } catch (e) {
                return res.status(400).json({
                    error: `Cannot validate Code Agent: ${String(e?.message || e)}`
                });
            }
            continue;
        }
        if (parsed.kind === 'local') {
            if (k !== 'dsphere_cli_embedding') {
                return res.status(400).json({ error: `Local provider is only allowed for dsphere_cli_embedding (got ${k})` });
            }
            continue;
        }
        if (parsed.kind === 'alias') {
            const row = configAliasMap.get(normalizeModelAliasLookup(parsed.alias));
            if (!row) {
                return res.status(400).json({ error: `Model alias ${parsed.alias} not found or not active for module ${k}` });
            }
            const _ckey = buildConfigKey(row.provider, row.model_name);
            const kdec = row?._fromPlatform
                ? (row?.api_key_ciphertext ? await decryptGlobal(row.api_key_ciphertext, null) : '')
                : (row ? (await decryptApiKey(row.api_key, tid)) : '');
            if (!kdec) {
                return res.status(400).json({ error: `API key invalid for alias ${parsed.alias} (module ${k})` });
            }
            continue;
        }
        if (parsed.kind !== 'ai') {
            return res.status(400).json({
                error: `Invalid value for ${k}: expected alias::modelAlias, provider::modelName, codeagent::<agentId>, local::<provider>, or vibe::<ruleId> (legacy)`
            });
        }
        const { provider, modelName } = parsed;
        const ckey = buildConfigKey(provider, modelName);
        if (!configKeySet.has(ckey)) {
            return res.status(400).json({ error: `Model ${ckey} not found or not active for module ${k}` });
        }
        const row = allConfigs.find((r) => buildConfigKey(r.provider, r.model_name) === ckey);
        const kdec = row?._fromPlatform
            ? (row?.api_key_ciphertext ? await decryptGlobal(row.api_key_ciphertext, null) : '')
            : (row ? (await decryptApiKey(row.api_key, tid)) : '');
        if (!row || !kdec) {
            return res.status(400).json({ error: `API key invalid for ${ckey} (module ${k})` });
        }
    }

    try {
        for (const k of providedKeys) {
            const val = toWrite[k] || '';
            await pool.query(
                `INSERT INTO ai_module_model_assignments (tenant_id, module_key, assignment_value, created_at, updated_at)
                 VALUES (?, ?, ?, NOW(), NOW())
                 ON DUPLICATE KEY UPDATE assignment_value = VALUES(assignment_value), updated_at = VALUES(updated_at)`,
                [tid, k, val]
            );
        }
        if (changed.length > 0) {
            logAction('0', userName, 'UPDATE', 'AiModuleAssignment', '0', `Updated: ${changed.join(', ')}`, null, tid);
        }
        res.json({ success: true });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to save module assignments' });
    }
});

// GET AI assistant per-component access flags
router.get('/assistant-component-access', async (req, res) => {
    try {
        const tid = requireTenantId(req);
        const items = await listTenantAssistantComponentAccess(tid);
        return res.json({
            catalog: ASSISTANT_COMPONENT_CATALOG,
            entries: items,
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        return res.status(500).json({ error: 'Failed to fetch assistant component access' });
    }
});

// PUT AI assistant per-component access flags
router.put('/assistant-component-access', async (req, res) => {
    try {
        const tid = requireTenantId(req);
        const entries = normalizeAssistantAccessEntries(req.body?.entries || req.body);
        if (!Array.isArray(entries) || entries.length < 1) {
            return res.status(400).json({ error: 'entries is required' });
        }
        for (const row of entries) {
            if (!ASSISTANT_COMPONENT_KEY_SET.has(row.componentKey)) {
                return res.status(400).json({ error: `Unknown component key: ${row.componentKey}` });
            }
        }
        await upsertTenantAssistantComponentAccess(tid, entries);
        const updated = await listTenantAssistantComponentAccess(tid);
        return res.json({
            success: true,
            entries: updated,
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        return res.status(500).json({ error: 'Failed to save assistant component access' });
    }
});

// DELETE AI config by provider
router.delete('/:provider', async (req, res) => {
    const provider = String(req.params.provider || '').trim();
    const modelName = String(req.query.modelName || '').trim();
    const userName = req.headers['x-user-name'] || 'System';

    if (!provider) {
        return res.status(400).json({ error: 'Provider is required' });
    }
    if (!modelName) {
        return res.status(400).json({ error: 'Model Name is required' });
    }

    try {
        const tid = requireTenantId(req);
        const { usePlatform, platformIds } = await getTenantAiModeAndPlatformIds(tid);
        if (usePlatform && platformIds.length) {
            return res.status(403).json({
                error: 'AI models are platform-managed. Switch to Custom Mode in System Configuration to remove tenant keys here.',
                code: 'AI_MODELS_PLATFORM_MODE',
            });
        }
        const [result] = await pool.query(
            'DELETE FROM ai_model_configs WHERE tenant_id = ? AND LOWER(provider) = ? AND model_name = ?',
            [tid, provider.toLowerCase(), modelName]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Provider/model configuration not found' });
        }
        logAction('0', userName, 'DELETE', 'Settings', '0', `Deleted AI config for ${provider}/${modelName}`, null, tid);
        res.json({ success: true, message: 'Configuration deleted' });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to delete configuration' });
    }
});

export default router;
