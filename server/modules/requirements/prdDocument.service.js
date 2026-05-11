import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { getOSSClientForTenant } from '../tenants/tenantPrimaryOss.service.js';
import { extractPDFText } from '../../utils/pdfExtractor.js';
import { getAiModelForUseCase, callAiModel, callAiModelForJson, getAiModelForModule } from '../../utils/aiModelHelper.js';
import { settlePlatformAiUsageIfNeeded } from '../wallet/walletBilling.service.js';
import { createAsyncJob, getAsyncJob, runAsyncJob } from '../../utils/asyncJobStore.js';
import { createNotification } from '../notifications/notification.service.js';

const prisma = new PrismaClient();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsPath = path.join(__dirname, '../../../uploads');
const PRD_RISK_PROMPT_VERSION = 'v2.0.0';

const stripHtml = (value = '') => value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const toNullableInt = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};
const fileExtension = (value = '') => path.extname(value || '').toLowerCase();
const toConfidence = (value) => {
    const parsed = Number.parseInt(String(value ?? ''), 10);
    if (Number.isNaN(parsed)) return 60;
    return Math.min(100, Math.max(0, parsed));
};
const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};
const getTenantUserIds = async (tenantId) => {
    const tid = requireTenantId(tenantId);
    const users = await prisma.users.findMany({
        where: { tenant_id: tid },
        select: { id: true }
    });
    return users.map((u) => Number(u.id)).filter((n) => Number.isFinite(n));
};
const _getPrdTenantWhere = async (tenantId) => {
    const tid = requireTenantId(tenantId);
    const userIds = await getTenantUserIds(tenantId);
    if (userIds.length === 0) {
        return { tenant_id: tid, owner_id: -1 };
    }
    return {
        tenant_id: tid,
        OR: [
            { owner_id: { in: userIds } },
            { created_by: { in: userIds } },
            { updated_by: { in: userIds } },
            {
                product_requirements: {
                    some: {
                        OR: [
                            { created_by: { in: userIds } },
                            { updated_by: { in: userIds } },
                            { product_manager_id: { in: userIds } }
                        ]
                    }
                }
            }
        ]
    };
};
const assertUserInTenant = async (userId, tenantId) => {
    const uid = toNullableInt(userId);
    if (!uid) return null;
    const tid = requireTenantId(tenantId);
    const user = await prisma.users.findFirst({
        where: { id: uid, tenant_id: tid },
        select: { id: true }
    });
    if (!user) {
        const err = new Error('User is not accessible in this tenant');
        err.code = 'TENANT_FORBIDDEN';
        throw err;
    }
    return uid;
};
const parseEvaluationMetaFromText = (evaluation = '') => {
    const model = (evaluation.match(/模型:\s*(.+)/)?.[1] || '').trim();
    const promptVersion = (evaluation.match(/提示词版本:\s*(.+)/)?.[1] || '').trim();
    const confidence = (evaluation.match(/置信度:\s*(\d+)/)?.[1] || '').trim();
    return {
        model,
        promptVersion,
        confidence: confidence ? Number(confidence) : null
    };
};
const notifyPRDEvaluationJobResult = async ({
    userId,
    documentId,
    documentName,
    jobId,
    status,
    error = null
}) => {
    if (!userId) return;
    const isSuccess = status === 'success';
    const title = isSuccess
        ? 'PRD AI Risk Evaluation Completed'
        : 'PRD AI Risk Evaluation Failed';
    const message = isSuccess
        ? `AI risk evaluation for "${documentName || 'PRD document'}" is complete.`
        : `AI risk evaluation for "${documentName || 'PRD document'}" failed. ${error || 'Please retry.'}`;
    await createNotification(
        userId,
        isSuccess ? 'success' : 'error',
        title,
        message,
        `/product?prdId=${documentId}`,
        {
            prd_document_id: documentId,
            prd_document_name: documentName || null,
            job_id: jobId,
            status,
            error: error || null
        }
    );
};
const mapDocument = (doc) => {
    const aiEvaluationMeta = parseEvaluationMetaFromText(doc.risk_evaluation || '');
    return {
        ...doc,
        ownerName: doc.users?.name || null,
        ownerAvatarUrl: doc.users?.avatar_url || null,
        aiEvaluationMeta
    };
};

const fetchStoredFileBuffer = async (filePath, tenantId = null) => {
    if (!filePath) return null;

    // Prefer OSS object key (the default upload result in this project).
    const ossClient = await getOSSClientForTenant(tenantId);
    if (ossClient && !/^https?:\/\//i.test(filePath)) {
        try {
            const result = await ossClient.get(filePath);
            if (result?.content) return result.content;
        } catch (error) {
            console.warn(`[PRD] Failed reading OSS file "${filePath}":`, error.message);
        }
    }

    // Fallback: local uploads directory.
    const localPath = path.join(uploadsPath, filePath.replace(/^\/+/, ''));
    try {
        return await fs.readFile(localPath);
    } catch {
        return null;
    }
};

const extractTextFromFileBuffer = async (buffer, ext) => {
    if (!buffer) return '';
    if (ext === '.docx') {
        try {
            const mammothModule = await import('mammoth');
            const mammoth = mammothModule.default || mammothModule;
            const result = await mammoth.extractRawText({ buffer });
            return (result.value || '').trim();
        } catch (error) {
            console.error('[PRD] DOCX extraction failed:', error);
            return '';
        }
    }
    if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
        return buffer.toString('utf-8').trim();
    }
    if (ext === '.pdf') {
        return (await extractPDFText(buffer)).trim();
    }
    return '';
};

const resolvePRDTextForEvaluation = async (document) => {
    const richText = stripHtml(document.content || '');
    const ext = fileExtension(document.file_path || '');
    const canExtractFromFile = ['.docx', '.txt', '.md', '.markdown', '.pdf'].includes(ext);

    if (!document.file_path || !canExtractFromFile) {
        return richText;
    }

    let prdTenantId = null;
    if (document.owner_id) {
        const u = await prisma.users.findFirst({
            where: { id: document.owner_id, tenant_id: requireTenantId(tenantId, 'resolvePRDTextForEvaluation') },
            select: { tenant_id: true },
        });
        prdTenantId = u?.tenant_id ? String(u.tenant_id) : null;
    }
    const buffer = await fetchStoredFileBuffer(document.file_path, prdTenantId);
    const extractedText = await extractTextFromFileBuffer(buffer, ext);

    // Prefer complete file content for AI evaluation as requested.
    return extractedText || richText;
};

/**
 * Get all PRD documents
 */
export async function getAllPRDDocuments(tenantId = null) {
    const tid = requireTenantId(tenantId, 'getAllPRDDocuments');
    const userIds = await getTenantUserIds(tenantId);
    const userWhere = userIds.length === 0
        ? { owner_id: -1 }
        : {
            OR: [
                { owner_id: { in: userIds } },
                { created_by: { in: userIds } },
                { updated_by: { in: userIds } },
                { product_requirements: { some: { OR: [{ created_by: { in: userIds } }, { updated_by: { in: userIds } }, { product_manager_id: { in: userIds } }] } } }
            ]
        };
    const documents = await prisma.prd_documents.findMany({
        where: { tenant_id: tid, ...userWhere },
        include: {
            users: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    avatar_url: true
                }
            }
        },
        orderBy: {
            created_at: 'desc'
        }
    });

    return documents.map((doc) => mapDocument(doc));
}

/** Allowed limit values only; caller (controller) must validate before passing. */
const DEFAULT_PRD_PAGE_SIZE = 10;

/**
 * Get PRD documents with pagination and optional search.
 * Expects page >= 1 and limit in [10, 20, 50, 100] (enforced by controller).
 * @param {{ page: number, limit: number, q?: string }} opts
 * @returns {{ data: any[], pagination: { page, limit, total, totalPages } }}
 */
export async function getAllPRDDocumentsPaginated(opts = {}, tenantId = null) {
    const tid = requireTenantId(tenantId, 'getAllPRDDocumentsPaginated');
    const page = Math.max(1, Number(opts.page) || DEFAULT_PRD_PAGE_SIZE);
    const limit = Number(opts.limit) || DEFAULT_PRD_PAGE_SIZE;
    const q = (opts.q || '').trim();
    const skip = (page - 1) * limit;

    const userIds = await getTenantUserIds(tenantId);
    const userWhere = userIds.length === 0
        ? { owner_id: -1 }
        : {
            OR: [
                { owner_id: { in: userIds } },
                { created_by: { in: userIds } },
                { updated_by: { in: userIds } },
                { product_requirements: { some: { OR: [{ created_by: { in: userIds } }, { updated_by: { in: userIds } }, { product_manager_id: { in: userIds } }] } } }
            ]
        };
    const searchWhere = q
        ? {
            AND: [
                userWhere,
                {
                    OR: [
                        { name: { contains: q } },
                        { version: { contains: q } },
                        { file_path: { contains: q } },
                        { users: { name: { contains: q } } }
                    ]
                }
            ]
          }
        : userWhere;

    const [documents, total] = await Promise.all([
        prisma.prd_documents.findMany({
            where: { tenant_id: tid, ...searchWhere },
            include: {
                users: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        avatar_url: true
                    }
                }
            },
            orderBy: { created_at: 'desc' },
            skip,
            take: limit
        }),
        prisma.prd_documents.count({ where: { tenant_id: tid, ...searchWhere } })
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
        data: documents.map((doc) => mapDocument(doc)),
        pagination: {
            page,
            limit,
            total,
            totalPages
        }
    };
}

/**
 * Get PRD document by ID
 */
export async function getPRDDocumentById(id, tenantId = null) {
    const tid = requireTenantId(tenantId, 'getPRDDocumentById');
    const document = await prisma.prd_documents.findFirst({
        where: { id, tenant_id: tid },
        include: {
            users: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    avatar_url: true
                }
            }
        }
    });

    if (!document) {
        throw new Error('PRD document not found');
    }

    return mapDocument(document);
}

/**
 * Create a new PRD document
 */
export async function createPRDDocument(data, userId, tenantId = null) {
    const tid = requireTenantId(tenantId);
    const ownerId = toNullableInt(data.owner_id);
    const actorId = await assertUserInTenant(userId, tenantId);
    if (ownerId) {
        await assertUserInTenant(ownerId, tenantId);
    }
    const document = await prisma.prd_documents.create({
        data: {
            tenant_id: tid,
            id: uuidv4(),
            name: data.name,
            file_path: data.file_path || null,
            content: data.content || null,
            version: data.version || null,
            owner_id: ownerId,
            risk_evaluation: data.risk_evaluation || null,
            status: data.status || 'Draft',
            created_by: actorId,
            updated_by: actorId
        },
        include: {
            users: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    avatar_url: true
                }
            }
        }
    });

    return mapDocument(document);
}

/**
 * Update PRD document
 */
export async function updatePRDDocument(id, data, userId, tenantId = null) {
    await getPRDDocumentById(id, tenantId);
    const ownerId = toNullableInt(data.owner_id);
    const actorId = await assertUserInTenant(userId, tenantId);
    if (ownerId) {
        await assertUserInTenant(ownerId, tenantId);
    }
    const document = await prisma.prd_documents.update({
        where: { id },
        data: {
            name: data.name,
            file_path: data.file_path,
            content: data.content,
            version: data.version,
            owner_id: ownerId,
            risk_evaluation: data.risk_evaluation,
            status: data.status,
            updated_by: actorId
        },
        include: {
            users: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    avatar_url: true
                }
            }
        }
    });

    return mapDocument(document);
}

/**
 * Delete PRD document
 */
export async function deletePRDDocument(id, tenantId = null) {
    await getPRDDocumentById(id, tenantId);
    await prisma.prd_documents.delete({ where: { id } });
}

/**
 * Trigger AI risk evaluation for a PRD document
 */
export async function evaluatePRDRisk(id, userId, context = {}, tenantId = null) {
    const actorId = await assertUserInTenant(userId, tenantId);
    const existing = await getPRDDocumentById(id, tenantId);

    const { model: aiModel } = await getAiModelForModule(
        'prd_risk_evaluate',
        () => getAiModelForUseCase('prd_risk_model', 'PRD risk evaluation', tenantId),
        'PRD risk evaluation',
        tenantId
    );
    const prdText = await resolvePRDTextForEvaluation(existing);
    const prompt = [
        '你是资深产品交付风险分析师。',
        '请基于以下PRD信息进行评估，并且仅使用简体中文输出。',
        '请优先输出 JSON，字段包含：overallRisk(低|中|高)、topRisks(string[])、mitigations(string[])、compliance(string[])、decision(继续推进|谨慎推进|需返工后再评估)、confidence(0-100)。',
        `PRD名称: ${existing.name || '-'}`,
        `版本: ${existing.version || '-'}`,
        `当前状态: ${existing.status || 'Draft'}`,
        `文件路径: ${existing.file_path || '-'}`,
        'PRD内容：',
        prdText || '(No PRD content provided)'
    ].join('\n');

    let report;
    try {
        const jsonResult = await callAiModelForJson(
            aiModel,
            [
                { role: 'system', content: '你提供结构化、可执行、务实的软件交付风险评估，且必须以简体中文输出。' },
                { role: 'user', content: prompt }
            ],
            {
                temperature: 0.2,
                max_tokens: 1200,
                returnMetadata: true,
                _meta: {
                    requestId: context.requestId || null,
                    operation: 'prd_risk_evaluation_json'
                }
            }
        );
        await settlePlatformAiUsageIfNeeded({
            tenantId,
            requestId: context.requestId || null,
            userId: actorId,
            operation: 'prd_risk_evaluation_json',
            aiModel,
            aiResult: jsonResult
        });
        report = jsonResult.data;
    } catch {
        const fallbackResult = await callAiModel(
            aiModel,
            [
                { role: 'system', content: '你提供结构化、可执行、务实的软件交付风险评估，且必须以简体中文输出。你必须包含监管与合规评估。' },
                { role: 'user', content: prompt }
            ],
            {
                temperature: 0.2,
                max_tokens: 1200,
                returnMetadata: true,
                _meta: {
                    requestId: context.requestId || null,
                    operation: 'prd_risk_evaluation_fallback'
                }
            }
        );
        await settlePlatformAiUsageIfNeeded({
            tenantId,
            requestId: context.requestId || null,
            userId: actorId,
            operation: 'prd_risk_evaluation_fallback',
            aiModel,
            aiResult: fallbackResult
        });
        const fallbackText = String(fallbackResult?.content || '').trim();
        report = {
            overallRisk: '中',
            topRisks: [fallbackText || 'AI 模型未返回结果。'],
            mitigations: [],
            compliance: [],
            decision: '谨慎推进',
            confidence: 60
        };
    }

    const confidence = toConfidence(report.confidence);
    const riskEvaluationText = [
        `模型: ${aiModel.provider} / ${aiModel.modelName}`,
        `提示词版本: ${PRD_RISK_PROMPT_VERSION}`,
        `置信度: ${confidence}`,
        '',
        `总体风险：${report.overallRisk || '中'}`,
        '主要风险：',
        ...(Array.isArray(report.topRisks) ? report.topRisks.map((item, index) => `${index + 1}) ${item}`) : ['1) -']),
        '缓解计划：',
        ...(Array.isArray(report.mitigations) ? report.mitigations.map((item) => `- ${item}`) : ['- -']),
        '合规与监管评估：',
        ...(Array.isArray(report.compliance) ? report.compliance.map((item) => `- ${item}`) : ['- -']),
        `决策建议：${report.decision || '谨慎推进'}`
    ].join('\n');

    const document = await prisma.prd_documents.update({
        where: { id },
        data: {
            risk_evaluation: riskEvaluationText,
            updated_by: actorId ?? existing.updated_by ?? null
        },
        include: {
            users: {
                select: {
                    id: true,
                    name: true,
                    email: true
                }
            }
        }
    });

    return {
        ...mapDocument(document),
        aiEvaluationMeta: {
            provider: aiModel.provider,
            modelName: aiModel.modelName,
            modelVersion: aiModel.modelVersion || null,
            promptVersion: PRD_RISK_PROMPT_VERSION,
            confidence,
            traceId: context.requestId || null
        }
    };
}

export async function startPRDEvaluationJob(id, userId, context = {}, tenantId = null) {
    const actorId = await assertUserInTenant(userId, tenantId);
    const existing = await getPRDDocumentById(id, tenantId);
    const job = createAsyncJob('prd_risk_evaluation', {
        targetId: id,
        initiatedBy: actorId
    }, {
        traceId: context.requestId || null
    });
    setTimeout(async () => {
        await runAsyncJob(job.id, async ({ setProgress }) => {
            try {
                setProgress(20);
                const result = await evaluatePRDRisk(id, userId, context, tenantId);
                setProgress(100);
                await notifyPRDEvaluationJobResult({
                    userId: actorId,
                    documentId: id,
                    documentName: existing.name,
                    jobId: job.id,
                    status: 'success'
                });
                return { resultId: result.id };
            } catch (error) {
                await notifyPRDEvaluationJobResult({
                    userId: actorId,
                    documentId: id,
                    documentName: existing.name,
                    jobId: job.id,
                    status: 'failed',
                    error: error?.message || null
                });
                throw error;
            }
        });
    }, 0);
    return job;
}

export async function getAsyncJobStatus(jobId) {
    return getAsyncJob(jobId);
}

export async function submitPRDEvaluationFeedback(id, userId, payload = {}, tenantId = null) {
    await assertUserInTenant(userId, tenantId);
    const document = await getPRDDocumentById(id, tenantId);
    const verdict = payload.verdict || 'accepted';
    const comment = payload.comment || '';
    const parsedMeta = parseEvaluationMetaFromText(document.risk_evaluation || '');
    const tid = tenantId ? String(tenantId).trim() : null;
    await prisma.audit_logs.create({
        data: {
            user_id: String(userId || '0'),
            user_name: payload.userName || 'System',
            action: 'AI_EVALUATION_FEEDBACK',
            entity_type: 'PRDDocument',
            entity_id: document.id,
            ...(tid ? { tenant_id: tid } : {}),
            details: JSON.stringify({
                verdict,
                comment,
                documentName: document.name,
                promptVersion: parsedMeta.promptVersion || PRD_RISK_PROMPT_VERSION,
                model: parsedMeta.model || null,
                confidence: parsedMeta.confidence
            })
        }
    });
    return { success: true };
}
