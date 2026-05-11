import { randomUUID } from 'crypto';
import fetch from 'node-fetch';
import pool from '../../../db.js';
import { getOSSClientForTenant } from '../../../utils/ossClient.js';
import { callAiModel, getAllActiveAiModels, resolveAiModelTenantId, getActiveConfigForProviderModel } from '../../../utils/aiModelHelper.js';
import { parseJsonArray, parseJsonSafe } from '../shared/dspherecli.shared.js';
import { settlePlatformAiUsageIfNeeded } from '../../wallet/walletBilling.service.js';

export const resolveProductLineByIdOrName = async ({ productLineId, productLineName }) => {
    const normalizedId = String(productLineId || '').trim();
    const normalizedName = String(productLineName || '').trim();
    if (!normalizedId && !normalizedName) throw new Error('productLineId or productLineName is required');
    if (normalizedId) {
        const [rows] = await pool.query(
            'SELECT id, name, ai_coding_property FROM product_lines WHERE id = ? LIMIT 1',
            [normalizedId]
        );
        if (!rows.length) throw new Error('product line not found');
        return rows[0];
    }
    const [rows] = await pool.query(
        'SELECT id, name, ai_coding_property FROM product_lines WHERE LOWER(name) = LOWER(?) LIMIT 1',
        [normalizedName]
    );
    if (!rows.length) throw new Error('product line not found');
    return rows[0];
};

const normalizeAiCodingProperty = (value) => {
    if (!value) {
        return {
            version: '1.0.0',
            generatedAt: new Date().toISOString(),
            source: 'manual',
            rules: [],
            generatedRules: [],
            metadata: {}
        };
    }
    const parsed = typeof value === 'string' ? parseJsonSafe(value) : value;
    const asObject = parsed && typeof parsed === 'object' ? parsed : {};
    const normalizeRule = (rule) => ({
        id: String(rule?.id || randomUUID()),
        title: String(rule?.title || '').trim(),
        instruction: String(rule?.instruction || '').trim(),
        scope: String(rule?.scope || 'general').trim() || 'general',
        severity: String(rule?.severity || 'medium').trim() || 'medium',
        confidence: Number.isFinite(Number(rule?.confidence)) ? Number(rule.confidence) : null,
        evidence: Array.from(new Set(parseJsonArray(rule?.evidence).map((item) => String(item || '').trim()).filter(Boolean))),
        tags: Array.from(new Set(parseJsonArray(rule?.tags).map((item) => String(item || '').trim()).filter(Boolean))),
        source: String(rule?.source || 'manual').trim() || 'manual'
    });
    return {
        version: String(asObject.version || '1.0.0').trim() || '1.0.0',
        generatedAt: String(asObject.generatedAt || new Date().toISOString()),
        source: String(asObject.source || 'manual'),
        metadata: asObject.metadata && typeof asObject.metadata === 'object' ? asObject.metadata : {},
        rules: parseJsonArray(asObject.rules).map(normalizeRule).filter((rule) => rule.title && rule.instruction),
        generatedRules: parseJsonArray(asObject.generatedRules).map(normalizeRule).filter((rule) => rule.title && rule.instruction)
    };
};

const buildFallbackCodingInstruction = ({
    productLineName,
    requirementText,
    aiCodingProperty,
    productManualContext
}) => {
    const explicitRules = Array.isArray(aiCodingProperty?.rules) ? aiCodingProperty.rules : [];
    const generatedRules = Array.isArray(aiCodingProperty?.generatedRules) ? aiCodingProperty.generatedRules : [];
    const topRules = [...explicitRules, ...generatedRules].slice(0, 18);
    const ruleLines = topRules.map((rule, index) => {
        const scope = String(rule.scope || 'general');
        const severity = String(rule.severity || 'medium');
        const evidence = Array.isArray(rule.evidence) && rule.evidence.length > 0
            ? ` (evidence: ${rule.evidence.slice(0, 3).join(', ')})`
            : '';
        return `${index + 1}. [${scope}/${severity}] ${rule.title}: ${rule.instruction}${evidence}`;
    });
    return [
        `Product line: ${productLineName || '-'}`,
        '',
        'Convert the requirement into implementation with the following strict constraints:',
        ...(ruleLines.length > 0 ? ruleLines : ['1. Keep changes minimal, safe, and backward-compatible.']),
        ...(productManualContext ? ['', 'Product manual context (high priority):', productManualContext] : []),
        '',
        'Requirement / bug description:',
        requirementText || '-',
        '',
        'Expected output:',
        '- Proposed file-level change plan',
        '- Concrete implementation steps',
        '- Verification and tests',
        '- Risk and rollback notes'
    ].join('\n');
};

const generateCodingInstructionFromRequirement = async ({
    productLineId,
    productLineName,
    requirementText,
    aiCodingProperty,
    preferredProvider,
    productManualContext,
    tenantId = null,
    userId = null,
}) => {
    const normalizedRequirement = String(requirementText || '').trim();
    if (!normalizedRequirement) {
        return { instruction: '', usedModel: null };
    }
    const normalizedProperty = normalizeAiCodingProperty(aiCodingProperty);
    let models = [];
    const normalizedPreferredProvider = String(preferredProvider || '').trim().toLowerCase();
    if (normalizedPreferredProvider) {
        try {
            const tid = await resolveAiModelTenantId(tenantId);
            const resolved = await getActiveConfigForProviderModel(tid, normalizedPreferredProvider, null);
            if (resolved && resolved.apiKey) {
                models.push({
                    id: resolved.id,
                    provider: normalizedPreferredProvider,
                    apiKey: resolved.apiKey,
                    modelName: resolved.model_name,
                    baseURL: resolved.base_url,
                    modelVersion: null,
                    _source: resolved._source || 'custom',
                    platformModelConfigId: resolved.platform_model_config_id || null,
                    billingInputCreditsPer1mTokens: Number(resolved.billing_input_credits_per_1m || 0),
                    billingOutputCreditsPer1mTokens: Number(resolved.billing_output_credits_per_1m || 0),
                });
            }
        } catch {
            // ignore preferred provider load failures and continue with active models
        }
    }
    try {
        const activeModels = await getAllActiveAiModels(tenantId);
        if (Array.isArray(activeModels) && activeModels.length > 0) {
            const preferredProviderKey = String(models[0]?.provider || '').toLowerCase();
            const nonDuplicated = preferredProviderKey
                ? activeModels.filter((model) => String(model?.provider || '').toLowerCase() !== preferredProviderKey)
                : activeModels;
            models = [...models, ...nonDuplicated];
        }
    } catch {
        models = models || [];
    }
    if (!Array.isArray(models) || models.length <= 0) {
        return {
            instruction: buildFallbackCodingInstruction({
                productLineName,
                requirementText: normalizedRequirement,
                aiCodingProperty: normalizedProperty,
                productManualContext
            }),
            usedModel: null
        };
    }

    const messages = [
        {
            role: 'system',
            content: [
                'You are a senior software architect translating requirements into actionable AI coding instructions.',
                'Preserve facts, avoid hallucination, and generate implementation-oriented guidance.',
                'Return plain text only.',
                'Required sections:',
                '1) Scope',
                '2) Constraints',
                '3) Implementation Plan',
                '4) Test Plan',
                '5) Risks & Rollback'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                productLineId: productLineId || '',
                productLine: productLineName || '',
                requirement: normalizedRequirement,
                aiCodingProperty: normalizedProperty,
                productManualContext: productManualContext || ''
            })
        }
    ];

    for (const model of models) {
        try {
            const callRequestId = randomUUID();
            const text = await callAiModel(model, messages, {
                temperature: 0.2,
                max_tokens: 4096,
                returnMetadata: true,
                _meta: { operation: 'generate_requirement_ai_coding_instruction', requestId: callRequestId }
            });
            await settlePlatformAiUsageIfNeeded({
                tenantId,
                requestId: callRequestId,
                userId,
                operation: 'generate_requirement_ai_coding_instruction',
                aiModel: model,
                aiResult: text
            });
            const normalized = String(text?.content || '').trim();
            if (normalized) {
                return {
                    instruction: normalized,
                    usedModel: {
                        provider: String(text?.provider || model?.provider || '').trim() || null,
                        modelName: String(text?.modelName || model?.modelName || '').trim() || null
                    }
                };
            }
        } catch {
            // try next model
        }
    }
    return {
        instruction: buildFallbackCodingInstruction({
            productLineName,
            requirementText: normalizedRequirement,
            aiCodingProperty: normalizedProperty,
            productManualContext
        }),
        usedModel: null
    };
};

const loadLatestApprovedProductManualContext = async ({ productLineId, productLineName, tenantId = null }) => {
    const normalizedId = String(productLineId || '').trim();
    const normalizedName = String(productLineName || '').trim();
    if (!normalizedId && !normalizedName) return '';
    const whereSql = normalizedId
        ? 'product_line_id = ?'
        : 'LOWER(product_line_name) = LOWER(?)';
    const [rows] = await pool.query(
        `
        SELECT
            manual_markdown,
            manual_context_json,
            manual_markdown_file_path,
            manual_markdown_file_url,
            manual_context_file_path,
            manual_context_file_url
        FROM product_manual_documents
        WHERE ${whereSql}
          AND status = 'approved'
        ORDER BY version DESC, updated_at DESC
        LIMIT 1
        `,
        [normalizedId || normalizedName]
    );
    if (!rows.length) return '';
    const row = rows[0] || {};
    const markdownStorage = await loadScriptContentFromStorage({
        scriptFilePath: row.manual_markdown_file_path,
        scriptFileUrl: row.manual_markdown_file_url,
        tenantId
    });
    const contextStorageRaw = await loadScriptContentFromStorage({
        scriptFilePath: row.manual_context_file_path,
        scriptFileUrl: row.manual_context_file_url,
        tenantId
    });
    const markdown = String(markdownStorage || row.manual_markdown || '').trim();
    const contextJson = parseJsonSafe(contextStorageRaw) || parseJsonSafe(row.manual_context_json);
    const contextText = contextJson ? JSON.stringify(contextJson, null, 2) : '';
    const merged = [markdown, contextText].filter(Boolean).join('\n\n').trim();
    if (!merged) return '';
    return merged.slice(0, 12000);
};

const fetchTextBestEffort = async (url) => {
    if (!url) return '';
    try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) return '';
        const controller = new globalThis.AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        const response = await fetch(parsed.toString(), {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': 'dsphere-qa-runner/1.0',
                Accept: 'text/plain,text/x-typescript,text/typescript,*/*;q=0.8'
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

export const loadScriptContentFromStorage = async ({ scriptFilePath, scriptFileUrl, tenantId = null }) => {
    const normalizedPath = String(scriptFilePath || '').trim();
    const normalizedUrl = String(scriptFileUrl || '').trim();

    if (normalizedPath) {
        if (/^https?:\/\//i.test(normalizedPath)) {
            const viaHttpPath = await fetchTextBestEffort(normalizedPath);
            if (viaHttpPath) return viaHttpPath;
        } else {
            try {
                const client = await getOSSClientForTenant(tenantId);
                if (client) {
                    const object = await client.get(normalizedPath);
                    const content = object?.content != null ? object.content.toString('utf-8').trim() : '';
                    if (content) return content;
                }
            } catch {
                // Fallback to URL fetch below.
            }
        }
    }

    if (normalizedUrl) {
        const viaUrl = await fetchTextBestEffort(normalizedUrl);
        if (viaUrl) return viaUrl;
    }

    return '';
};

export const convertRequirementToAiCodingInstruction = async (payload = {}) => {
    const productLineId = String(payload?.productLineId || '').trim();
    const productLineName = String(payload?.productLineName || '').trim();
    const tenantIdRaw = payload?.tenantId;
    const tenantId = tenantIdRaw != null && String(tenantIdRaw).trim() !== '' ? String(tenantIdRaw).trim() : null;
    const requirementText = String(payload?.requirementText || '').trim();
    const aiProvider = String(payload?.aiProvider || '').trim();
    if (!requirementText) {
        throw new Error('requirementText is required');
    }

    let line = null;
    if (productLineId) {
        const [rows] = await pool.query(
            'SELECT id, name, ai_coding_property FROM product_lines WHERE id = ? LIMIT 1',
            [productLineId]
        );
        line = rows?.[0] || null;
    } else if (productLineName) {
        const [rows] = await pool.query(
            'SELECT id, name, ai_coding_property FROM product_lines WHERE LOWER(name) = LOWER(?) LIMIT 1',
            [productLineName]
        );
        line = rows?.[0] || null;
    }

    const generation = await generateCodingInstructionFromRequirement({
        productLineId: line?.id || productLineId || '',
        productLineName: line?.name || productLineName || '',
        requirementText,
        aiCodingProperty: line?.ai_coding_property || null,
        preferredProvider: aiProvider,
        tenantId,
        userId: payload?.userId || null,
        productManualContext: await loadLatestApprovedProductManualContext({
            productLineId: line?.id || productLineId || '',
            productLineName: line?.name || productLineName || '',
            tenantId
        })
    });
    return {
        productLineId: line?.id || null,
        productLineName: line?.name || productLineName || null,
        aiCodingInstruction: String(generation?.instruction || '').trim(),
        usedProvider: generation?.usedModel?.provider || null,
        usedModelName: generation?.usedModel?.modelName || null
    };
};
