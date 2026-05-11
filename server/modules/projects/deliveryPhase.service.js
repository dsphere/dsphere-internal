/**
 * Delivery Phase service: phase state, outputs, checklist, advance, export.
 * Aligned with document-prd/delivery_phase_technical_design.md
 */

import prisma from '../../utils/prisma.js';
import { signUrl } from '../../utils/ossClient.js';
import { syncStats } from '../delivery_center/deliveryCenter.statsService.js';

const STAGES = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'];
const NEXT_STAGE = { pre_poc: 'poc', poc: 'pre_prod', pre_prod: 'prod', prod: 'maintenance', maintenance: null };

const OUTPUT_KEYS_BY_STAGE = {
    pre_poc: ['requirements_summary', 'usage_scenario', 'user_count', 'delivery_method_notes'],
    poc: ['match_assessment', 'new_requirements_and_scope'],
    pre_prod: ['pre_prod_confirmation_notes', 'deployment_env_info', 'license_feature_parity_notes'],
    prod: ['final_acceptance_notes', 'go_live_time_version']
};

const DEFAULT_CHECKLIST_TEMPLATE = [
    { stage: 'pre_poc', sort_order: 0, title: '有客户确认的使用场景，以及需求描述', is_required: true },
    { stage: 'pre_poc', sort_order: 1, title: '已告知交付过程有需要客户配合的多次功能验收流程', is_required: true },
    { stage: 'poc', sort_order: 0, title: '生成最终的功能清单，并让客户确认', is_required: true },
    { stage: 'poc', sort_order: 1, title: '安全能力沟通确认，并让客户确认', is_required: true },
    { stage: 'poc', sort_order: 2, title: '若有安全网关：是否启用 HTTPS 证书；若不启用，对应风险说明', is_required: true },
    { stage: 'poc', sort_order: 3, title: '是否开启 SSL Pinning；若不启用，对应风险说明', is_required: true },
    { stage: 'poc', sort_order: 4, title: '客户验收报告：认为当前环境的能力可作为本次完整交付', is_required: true },
    { stage: 'pre_prod', sort_order: 0, title: '预上线环境与交付范围已获客户确认', is_required: true },
    { stage: 'pre_prod', sort_order: 1, title: '已具备使用预上线 License 进行正式部署的条件', is_required: true }
];

const DELIVERY_STAGE_MAP = {
    'PRE-POC': 'pre_poc',
    PRE_POC: 'pre_poc',
    pre_poc: 'pre_poc',
    prePoc: 'pre_poc',
    POC: 'poc',
    poc: 'poc',
    'PRE-PRODUCTION': 'pre_prod',
    PRE_PRODUCTION: 'pre_prod',
    pre_prod: 'pre_prod',
    preProd: 'pre_prod',
    PRODUCTION: 'prod',
    prod: 'prod'
};

function ensureProjectExists(projectId, tenantId) {
    return prisma.projects.findUnique({
        where: { id: parseInt(projectId, 10), tenant_id: tenantId },
        select: { id: true, tenant_id: true }
    });
}

async function ensurePhaseNotCompleted(projectId, tenantId) {
    const phase = await prisma.project_delivery_phase.findUnique({
        where: { project_id: parseInt(projectId, 10), tenant_id: tenantId },
        select: { phase_completed_at: true }
    });
    if (phase?.phase_completed_at) throw new Error('PHASE_COMPLETED');
}

function allowedOutputKeys(stage) {
    return OUTPUT_KEYS_BY_STAGE[stage] || [];
}

function formatPhaseRecord(record) {
    if (!record) return null;
    return {
        id: record.id,
        projectId: record.project_id,
        currentStage: record.current_stage,
        phaseCompletedAt: record.phase_completed_at,
        phaseCompleted: !!record.phase_completed_at,
        prePocEnteredAt: record.pre_poc_entered_at,
        pocEnteredAt: record.poc_entered_at,
        preProdEnteredAt: record.pre_prod_entered_at,
        prodEnteredAt: record.prod_entered_at,
        maintenanceEnteredAt: record.maintenance_entered_at,
        prePocUpdatedAt: record.pre_poc_updated_at,
        pocUpdatedAt: record.poc_updated_at,
        preProdUpdatedAt: record.pre_prod_updated_at,
        prodUpdatedAt: record.prod_updated_at,
        maintenanceUpdatedAt: record.maintenance_updated_at,
        createdAt: record.created_at,
        updatedAt: record.updated_at
    };
}

function _formatOutputRecord(r) {
    return {
        id: r.id,
        projectId: r.project_id,
        stage: r.stage,
        outputKey: r.output_key,
        contentText: r.content_text || '',
        contentJson: r.content_json
    };
}

function formatChecklistItem(item) {
    return {
        id: item.id,
        stage: item.stage,
        sortOrder: item.sort_order,
        title: item.title,
        isRequired: item.is_required,
        isCompleted: item.is_completed,
        completedAt: item.completed_at,
        note: item.note,
        isSystem: item.is_system,
        parentId: item.parent_id,
        children: []
    };
}

function formatTransition(t, userName = null) {
    return {
        id: t.id,
        fromStage: t.from_stage,
        toStage: t.to_stage,
        userId: t.user_id,
        userName: userName ?? (t.user_id != null ? String(t.user_id) : null),
        createdAt: t.created_at,
        note: t.note
    };
}

function formatAttachment(a) {
    return {
        id: a.id,
        projectId: a.project_id,
        stage: a.stage,
        name: a.name,
        filePath: a.file_path,
        fileType: a.file_type,
        fileSize: a.file_size != null ? Number(a.file_size) : null,
        note: a.note,
        createdAt: a.created_at
    };
}

function normalizeTemplateStage(rawStage) {
    const text = String(rawStage ?? '').trim();
    return DELIVERY_STAGE_MAP[text] || null;
}

function parseTemplateRequired(rawValue) {
    if (typeof rawValue === 'boolean') return rawValue;
    const text = String(rawValue ?? '').trim().toLowerCase();
    if (['true', '1', 'yes', 'y'].includes(text)) return true;
    if (['false', '0', 'no', 'n'].includes(text)) return false;
    return true;
}

function formatChecklistTemplateItem(item) {
    return {
        id: item.id,
        stage: item.stage,
        sortOrder: item.sort_order,
        title: item.title,
        isRequired: item.is_required,
        createdAt: item.created_at,
        updatedAt: item.updated_at
    };
}

/**
 * Get or create project_delivery_phase; ensure default checklist for current stage exists.
 */
export async function getOrCreatePhase(projectId, tenantId) {
    const pid = parseInt(projectId, 10);
    if (Number.isNaN(pid)) return null;

    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) return null;

    let phase = await prisma.project_delivery_phase.findUnique({
        where: { project_id: pid, tenant_id: tenantId }
    });

    if (!phase) {
        phase = await prisma.project_delivery_phase.create({
            data: {
                project_id: pid,
                tenant_id: tenantId,
                current_stage: 'pre_poc',
                pre_poc_entered_at: new Date()
            }
        });
        await seedChecklistForStage(pid, 'pre_poc', tenantId);
    }

    return formatPhaseRecord(phase);
}

/**
 * Seed default checklist items for a stage (only if none exist for that project+stage).
 */
async function seedChecklistForStage(projectId, stage, tenantId) {
    const existing = await prisma.project_delivery_phase_checklist.count({
        where: { project_id: projectId, stage, tenant_id: tenantId }
    });
    if (existing > 0) return;

    const templateRows = await prisma.project_delivery_phase_checklist_templates.findMany({
        where: { stage },
        orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    });
    const items = templateRows.length > 0
        ? templateRows.map((row) => ({
            stage: row.stage,
            sort_order: row.sort_order,
            title: row.title,
            is_required: row.is_required
        }))
        : DEFAULT_CHECKLIST_TEMPLATE.filter((t) => t.stage === stage);
    if (items.length === 0) return;

    await prisma.project_delivery_phase_checklist.createMany({
        data: items.map((t) => ({
            project_id: projectId,
            tenant_id: tenantId,
            stage: t.stage,
            sort_order: t.sort_order,
            title: t.title,
            is_required: t.is_required,
            is_system: true
        }))
    });
}

export async function listChecklistTemplates(tenantId) {
    const where = {};
    if (tenantId) where.tenant_id = tenantId;
    const rows = await prisma.project_delivery_phase_checklist_templates.findMany({
        where,
        orderBy: [{ stage: 'asc' }, { sort_order: 'asc' }, { id: 'asc' }]
    });
    return rows.map(formatChecklistTemplateItem);
}

export async function createChecklistTemplate(payload, tenantId) {
    const stage = normalizeTemplateStage(payload?.stage);
    if (!stage) throw new Error('INVALID_STAGE');
    const title = String(payload?.title ?? '').trim();
    if (!title) throw new Error('TITLE_REQUIRED');

    const parsedOrder = Number(payload?.sortOrder);
    const hasOrder = Number.isFinite(parsedOrder) && parsedOrder >= 0;
    let sortOrder = hasOrder ? Math.floor(parsedOrder) : null;
    if (sortOrder == null) {
        const where = { stage };
        if (tenantId) where.tenant_id = tenantId;
        const maxRow = await prisma.project_delivery_phase_checklist_templates.findFirst({
            where,
            orderBy: { sort_order: 'desc' },
            select: { sort_order: true }
        });
        sortOrder = (maxRow?.sort_order ?? -1) + 1;
    }

    const data = {
        stage,
        sort_order: sortOrder,
        title,
        is_required: parseTemplateRequired(payload?.isRequired)
    };
    if (tenantId) data.tenant_id = tenantId;

    const created = await prisma.project_delivery_phase_checklist_templates.create({ data });
    return formatChecklistTemplateItem(created);
}

export async function updateChecklistTemplate(templateId, payload, tenantId) {
    const id = parseInt(templateId, 10);
    if (Number.isNaN(id)) throw new Error('INVALID_TEMPLATE_ID');

    const where = { id };
    if (tenantId) where.tenant_id = tenantId;
    const existing = await prisma.project_delivery_phase_checklist_templates.findFirst({ where });
    if (!existing) throw new Error('TEMPLATE_NOT_FOUND');

    const nextStage = payload?.stage != null ? normalizeTemplateStage(payload.stage) : existing.stage;
    if (!nextStage) throw new Error('INVALID_STAGE');
    const title = payload?.title != null ? String(payload.title).trim() : existing.title;
    if (!title) throw new Error('TITLE_REQUIRED');
    const nextRequired = payload?.isRequired != null ? parseTemplateRequired(payload.isRequired) : existing.is_required;
    const nextOrder = payload?.sortOrder != null && Number.isFinite(Number(payload.sortOrder))
        ? Math.max(0, Math.floor(Number(payload.sortOrder)))
        : existing.sort_order;

    const updated = await prisma.project_delivery_phase_checklist_templates.update({
        where: { id },
        data: {
            stage: nextStage,
            sort_order: nextOrder,
            title,
            is_required: nextRequired,
            updated_at: new Date()
        }
    });
    return formatChecklistTemplateItem(updated);
}

export async function deleteChecklistTemplate(templateId, tenantId) {
    const id = parseInt(templateId, 10);
    if (Number.isNaN(id)) throw new Error('INVALID_TEMPLATE_ID');

    const where = { id };
    if (tenantId) where.tenant_id = tenantId;
    const deleted = await prisma.project_delivery_phase_checklist_templates.deleteMany({ where });
    if (deleted.count === 0) throw new Error('TEMPLATE_NOT_FOUND');
    return { deleted: true };
}

/**
 * Get full delivery phase overview for a project (phase, outputs by stage, checklist by stage, transitions).
 */
export async function getPhaseOverview(projectId, tenantId) {
    const phase = await getOrCreatePhase(projectId, tenantId);
    if (!phase) return null;

    const pid = parseInt(projectId, 10);
    const attachmentsModel = prisma.project_delivery_phase_attachments;
    const [outputs, checklist, transitions, attachments] = await Promise.all([
        prisma.project_delivery_phase_outputs.findMany({ where: { project_id: pid, tenant_id: tenantId }, orderBy: [{ stage: 'asc' }, { output_key: 'asc' }] }),
        prisma.project_delivery_phase_checklist.findMany({ where: { project_id: pid, tenant_id: tenantId }, orderBy: [{ stage: 'asc' }, { sort_order: 'asc' }] }),
        prisma.project_delivery_phase_transitions.findMany({ where: { project_id: pid, tenant_id: tenantId }, orderBy: { created_at: 'desc' }, take: 50 }),
        attachmentsModel
            ? attachmentsModel.findMany({ where: { project_id: pid, tenant_id: tenantId }, orderBy: [{ stage: 'asc' }, { created_at: 'asc' }] })
            : Promise.resolve([])
    ]);

    const userIds = [...new Set((transitions || []).map((t) => t.user_id).filter(Boolean))];
    const users = userIds.length > 0
        ? await prisma.users.findMany({ where: { id: { in: userIds }, tenant_id: tenantId }, select: { id: true, name: true } })
        : [];
    const userMap = new Map((users || []).map((u) => [u.id, u.name || '']));

    const outputsByStage = {};
    for (const stage of STAGES) outputsByStage[stage] = {};
    for (const o of outputs) {
        if (!outputsByStage[o.stage]) outputsByStage[o.stage] = {};
        const val = o.content_text ?? (o.content_json != null ? JSON.stringify(o.content_json) : '');
        if (o.output_key === 'user_count' && o.content_json != null) {
            outputsByStage[o.stage][o.output_key] = o.content_json;
        } else {
            outputsByStage[o.stage][o.output_key] = val || null;
        }
    }
    for (const stage of STAGES) {
        const keys = OUTPUT_KEYS_BY_STAGE[stage] || [];
        for (const k of keys) {
            if (outputsByStage[stage][k] === undefined) outputsByStage[stage][k] = null;
        }
    }

    const checklistByStage = {};
    for (const stage of STAGES) checklistByStage[stage] = [];
    for (const c of checklist) {
        const item = formatChecklistItem(c);
        if (checklistByStage[c.stage]) checklistByStage[c.stage].push(item);
    }

    const attachmentsByStage = {};
    for (const stage of STAGES) attachmentsByStage[stage] = [];
    for (const a of attachments) {
        if (attachmentsByStage[a.stage]) attachmentsByStage[a.stage].push(formatAttachment(a));
    }

    const stageEnteredAt = {
        pre_poc: phase.prePocEnteredAt,
        poc: phase.pocEnteredAt,
        pre_prod: phase.preProdEnteredAt,
        prod: phase.prodEnteredAt,
        maintenance: phase.maintenanceEnteredAt
    };
    const stageUpdatedAt = {
        pre_poc: phase.prePocUpdatedAt,
        poc: phase.pocUpdatedAt,
        pre_prod: phase.preProdUpdatedAt,
        prod: phase.prodUpdatedAt,
        maintenance: phase.maintenanceUpdatedAt
    };

    return {
        projectId: pid,
        currentStage: phase.currentStage,
        phaseCompleted: phase.phaseCompleted,
        phaseCompletedAt: phase.phaseCompletedAt,
        stageEnteredAt,
        stageUpdatedAt,
        outputs: outputsByStage,
        checklist: checklistByStage,
        attachments: attachmentsByStage,
        transitions: transitions.map((t) => formatTransition(t, userMap.get(t.user_id)))
    };
}

/**
 * Add an attachment to a stage (after file is uploaded; stores metadata).
 */
export async function addAttachment(projectId, stage, payload, tenantId) {
    if (!STAGES.includes(stage)) throw new Error('INVALID_STAGE');
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');
    await ensurePhaseNotCompleted(projectId, tenantId);

    const name = String(payload.name ?? '').trim();
    const filePath = String(payload.filePath ?? payload.file_path ?? '').trim();
    if (!name || !filePath) throw new Error('NAME_AND_FILE_PATH_REQUIRED');

    const pid = parseInt(projectId, 10);
    const created = await prisma.project_delivery_phase_attachments.create({
        data: {
            project_id: pid,
            tenant_id: tenantId,
            stage,
            name,
            file_path: filePath,
            file_type: payload.fileType ?? payload.file_type ?? null,
            file_size: payload.fileSize ?? payload.file_size != null ? BigInt(payload.fileSize ?? payload.file_size) : null,
            note: payload.note != null ? String(payload.note) : null
        }
    });
    return formatAttachment(created);
}

/**
 * Delete an attachment. Ensures it belongs to the project.
 */
export async function deleteAttachment(projectId, attachmentId, tenantId) {
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');
    await ensurePhaseNotCompleted(projectId, tenantId);

    const pid = parseInt(projectId, 10);
    const id = parseInt(attachmentId, 10);
    if (Number.isNaN(id)) throw new Error('INVALID_ATTACHMENT_ID');

    const deleted = await prisma.project_delivery_phase_attachments.deleteMany({
        where: { id, project_id: pid, tenant_id: tenantId }
    });
    if (deleted.count === 0) throw new Error('ATTACHMENT_NOT_FOUND');
    return { deleted: true };
}

/**
 * Get a signed URL for viewing/downloading an attachment.
 */
export async function getAttachmentUrl(projectId, attachmentId, tenantId) {
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');

    const pid = parseInt(projectId, 10);
    const id = parseInt(attachmentId, 10);
    if (Number.isNaN(id)) throw new Error('INVALID_ATTACHMENT_ID');

    const attachment = await prisma.project_delivery_phase_attachments.findFirst({
        where: { id, project_id: pid, tenant_id: tenantId }
    });
    if (!attachment) throw new Error('ATTACHMENT_NOT_FOUND');

    const url = await signUrl(attachment.file_path, attachment.name, 3600);
    if (!url) throw new Error('SIGNED_URL_UNAVAILABLE');
    return { url };
}

/**
 * Save outputs for a stage. Only allowed output keys are written.
 */
export async function saveOutputs(projectId, stage, outputs, tenantId) {
    if (!STAGES.includes(stage)) throw new Error('INVALID_STAGE');
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');
    await ensurePhaseNotCompleted(projectId, tenantId);

    const keys = allowedOutputKeys(stage);
    const pid = parseInt(projectId, 10);
    const now = new Date();

    for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(outputs, key)) continue;
        const val = outputs[key];
        const contentText = typeof val === 'string' ? val : (val != null ? String(val) : null);
        const contentJson = key === 'user_count' && (typeof val === 'number' || (typeof val === 'object' && val !== null)) ? val : null;

        await prisma.project_delivery_phase_outputs.upsert({
            where: {
                project_id_stage_output_key: { project_id: pid, stage, output_key: key }
            },
            create: {
                project_id: pid,
                tenant_id: tenantId,
                stage,
                output_key: key,
                content_text: contentText,
                content_json: contentJson
            },
            update: {
                content_text: contentText,
                content_json: contentJson,
                updated_at: now
            }
        });
    }

    const updated = await prisma.project_delivery_phase_outputs.findMany({
        where: { project_id: pid, stage, tenant_id: tenantId }
    });
    const result = {};
    for (const k of keys) result[k] = null;
    for (const o of updated) {
        if (o.output_key === 'user_count' && o.content_json != null) result[o.output_key] = o.content_json;
        else result[o.output_key] = o.content_text || null;
    }
    return result;
}

/**
 * Get checklist for a stage (optional API).
 */
export async function getChecklistByStage(projectId, stage, tenantId) {
    if (!STAGES.includes(stage)) throw new Error('INVALID_STAGE');
    const pid = parseInt(projectId, 10);
    const items = await prisma.project_delivery_phase_checklist.findMany({
        where: { project_id: pid, stage, tenant_id: tenantId },
        orderBy: { sort_order: 'asc' }
    });
    return items.map(formatChecklistItem);
}

/**
 * Upsert checklist for a stage: replace items (update existing by id, add new without id, remove custom items not in list).
 */
export async function upsertChecklist(projectId, stage, items, tenantId) {
    if (!STAGES.includes(stage)) throw new Error('INVALID_STAGE');
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');
    await ensurePhaseNotCompleted(projectId, tenantId);

    const pid = parseInt(projectId, 10);
    const incomingIds = new Set();
    const now = new Date();

    for (const item of items || []) {
        const id = item.id != null ? parseInt(item.id, 10) : null;
        const sortOrder = item.sortOrder != null ? parseInt(item.sortOrder, 10) : 0;
        const title = String(item.title ?? '').trim() || '未命名';
        const isRequired = item.isRequired !== false;
        const isCompleted = Boolean(item.isCompleted);
        const completedAt = isCompleted ? (item.completedAt ? new Date(item.completedAt) : new Date()) : null;
        const note = item.note != null ? String(item.note) : null;
        const isSystem = item.isSystem === true;

        if (id && !Number.isNaN(id)) {
            incomingIds.add(id);
            await prisma.project_delivery_phase_checklist.updateMany({
                where: { id, project_id: pid, stage, tenant_id: tenantId },
                data: { sort_order: sortOrder, title, is_required: isRequired, is_completed: isCompleted, completed_at: completedAt, note, updated_at: now }
            });
        } else {
            const created = await prisma.project_delivery_phase_checklist.create({
                data: {
                    project_id: pid,
                    tenant_id: tenantId,
                    stage,
                    sort_order: sortOrder,
                    title,
                    is_required: isRequired,
                    is_completed: isCompleted,
                    completed_at: completedAt,
                    note,
                    is_system: isSystem
                }
            });
            incomingIds.add(created.id);
        }
    }

    const customIdsToKeep = [...incomingIds].filter((x) => Number.isInteger(x));
    const toDelete = await prisma.project_delivery_phase_checklist.findMany({
        where: {
            project_id: pid,
            tenant_id: tenantId,
            stage,
            is_system: false,
            ...(customIdsToKeep.length > 0 ? { id: { notIn: customIdsToKeep } } : {})
        }
    });
    const idsToDelete = toDelete.map((d) => d.id);
    if (idsToDelete.length > 0) {
        await prisma.project_delivery_phase_checklist.deleteMany({
            where: { id: { in: idsToDelete }, project_id: pid, stage, tenant_id: tenantId }
        });
    }

    return getChecklistByStage(projectId, stage);
}

/**
 * Advance to next stage. Validates toStage is next; optional required checklist gate (force bypass).
 */
export async function advanceStage(projectId, toStage, userId, note, force = false, tenantId) {
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');
    await ensurePhaseNotCompleted(projectId, tenantId);

    if (!STAGES.includes(toStage)) throw new Error('INVALID_STAGE');

    const phase = await prisma.project_delivery_phase.findUnique({
        where: { project_id: parseInt(projectId, 10), tenant_id: tenantId }
    });
    if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');

    const current = phase.current_stage;
    const expectedNext = NEXT_STAGE[current];
    if (expectedNext !== toStage) throw new Error('INVALID_STAGE');

    const gateEnabled = process.env.DELIVERY_PHASE_CHECKLIST_GATE !== 'off';
    if (gateEnabled && !force) {
        const checklist = await prisma.project_delivery_phase_checklist.findMany({
            where: { project_id: parseInt(projectId, 10), stage: current, tenant_id: tenantId, is_required: true }
        });
        const incomplete = checklist.filter((c) => !c.is_completed);
        if (incomplete.length > 0) throw new Error('CHECKLIST_REQUIRED');
    }

    const pid = parseInt(projectId, 10);
    const now = new Date();
    const updateData = {
        current_stage: toStage,
        updated_at: now
    };
    if (toStage === 'pre_poc') {
        updateData.pre_poc_entered_at = now;
        updateData.pre_poc_updated_at = now;
    } else if (toStage === 'poc') {
        updateData.poc_entered_at = now;
        updateData.poc_updated_at = now;
    } else if (toStage === 'pre_prod') {
        updateData.pre_prod_entered_at = now;
        updateData.pre_prod_updated_at = now;
    } else if (toStage === 'prod') {
        updateData.prod_entered_at = now;
        updateData.prod_updated_at = now;
    } else if (toStage === 'maintenance') {
        updateData.maintenance_entered_at = now;
        updateData.maintenance_updated_at = now;
    }

    await prisma.$transaction([
        prisma.project_delivery_phase.update({
            where: { project_id: pid, tenant_id: tenantId },
            data: updateData
        }),
        prisma.project_delivery_phase_transitions.create({
            data: {
                project_id: pid,
                tenant_id: tenantId,
                from_stage: current,
                to_stage: toStage,
                user_id: userId != null ? parseInt(userId, 10) : null,
                note: note != null ? String(note).slice(0, 512) : null
            }
        })
    ]);

    await seedChecklistForStage(pid, toStage, tenantId);

    // Sync stats after stage change (fire and forget)
    syncStats(tenantId).catch(e => console.error('[deliveryPhase] Stats sync failed:', e.message));

    return getPhaseOverview(projectId, tenantId);
}

/**
 * Manually set stage to maintenance. Allows transitioning from prod to maintenance directly.
 */
export async function setStageToMaintenance(projectId, userId, note, tenantId) {
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');
    await ensurePhaseNotCompleted(projectId, tenantId);

    const phase = await prisma.project_delivery_phase.findUnique({
        where: { project_id: parseInt(projectId, 10), tenant_id: tenantId }
    });
    if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');

    const current = phase.current_stage;
    if (current === 'maintenance') throw new Error('ALREADY_MAINTENANCE');

    const pid = parseInt(projectId, 10);
    const now = new Date();

    await prisma.$transaction([
        prisma.project_delivery_phase.update({
            where: { project_id: pid, tenant_id: tenantId },
            data: {
                current_stage: 'maintenance',
                maintenance_entered_at: now,
                maintenance_updated_at: now,
                updated_at: now
            }
        }),
        prisma.project_delivery_phase_transitions.create({
            data: {
                project_id: pid,
                tenant_id: tenantId,
                from_stage: current,
                to_stage: 'maintenance',
                user_id: userId != null ? parseInt(userId, 10) : null,
                note: note != null ? String(note).slice(0, 512) : null
            }
        })
    ]);

    // Sync stats after stage change (fire and forget)
    syncStats(tenantId).catch(e => console.error('[deliveryPhase] Stats sync failed:', e.message));

    return getPhaseOverview(projectId, tenantId);
}

/**
 * Mark delivery phase as completed (all stages read-only). Only when current_stage is prod.
 */
export async function completeDeliveryPhase(projectId, _userId = null, tenantId) {
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) throw new Error('PROJECT_NOT_FOUND');

    const phase = await prisma.project_delivery_phase.findUnique({
        where: { project_id: parseInt(projectId, 10), tenant_id: tenantId }
    });
    if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');
    if (phase.phase_completed_at) throw new Error('ALREADY_COMPLETED');
    if (phase.current_stage !== 'prod') throw new Error('STAGE_MUST_BE_PROD');

    const now = new Date();
    const pid = parseInt(projectId, 10);
    await prisma.project_delivery_phase.update({
        where: { project_id: pid, tenant_id: tenantId },
        data: { phase_completed_at: now, updated_at: now }
    });

    import('../feishu/feishu.project-automation.service.js')
        .then(mod => mod.notifyProjectComplete(pid, project.tenant_id))
        .catch(err => console.error('[DELIVERY_PHASE] 飞书项目完成通知失败:', err));

    return getPhaseOverview(projectId, tenantId);
}

/**
 * Get transitions for a project (paginated).
 */
export async function getTransitions(projectId, limit = 50, offset = 0, tenantId) {
    const project = await ensureProjectExists(projectId, tenantId);
    if (!project) return null;

    const pid = parseInt(projectId, 10);
    const [items, total] = await Promise.all([
        prisma.project_delivery_phase_transitions.findMany({
            where: { project_id: pid, tenant_id: tenantId },
            orderBy: { created_at: 'desc' },
            take: Math.min(Number(limit) || 50, 100),
            skip: Math.max(0, Number(offset) || 0)
        }),
        prisma.project_delivery_phase_transitions.count({ where: { project_id: pid, tenant_id: tenantId } })
    ]);

    const userIds = [...new Set(items.map((t) => t.user_id).filter(Boolean))];
    const users = userIds.length
        ? await prisma.users.findMany({ where: { id: { in: userIds }, tenant_id: tenantId }, select: { id: true, name: true } })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u.name || '']));

    return {
        items: items.map((t) => formatTransition(t, userMap.get(t.user_id))),
        total
    };
}

/**
 * Build markdown export for checklist (all stages or single stage).
 */
export async function buildExportMarkdown(projectId, stageFilter = null, tenantId) {
    const overview = await getPhaseOverview(projectId, tenantId);
    if (!overview) return null;

    const project = await prisma.projects.findUnique({
        where: { id: parseInt(projectId, 10), tenant_id: tenantId },
        select: { name: true }
    });
    const projectName = project?.name || `Project ${projectId}`;

    const stages = stageFilter ? [stageFilter] : STAGES;
    const lines = [`# 交付过程 Checklist — ${projectName}`, '', `当前阶段: ${overview.currentStage}`, '', '---', ''];

    for (const stage of stages) {
        const items = overview.checklist[stage] || [];
        if (items.length === 0) continue;
        lines.push(`## ${stage}`, '');
        for (const item of items) {
            const status = item.isCompleted ? '[x]' : '[ ]';
            lines.push(`- ${status} ${item.title}`);
        }
        lines.push('');
    }

    return lines.join('\n');
}
