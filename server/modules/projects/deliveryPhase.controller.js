/**
 * Delivery Phase controller. Reuses project context; no extra auth beyond project routes.
 */

import * as deliveryPhaseService from './deliveryPhase.service.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';
import { requireSalesProjectAccessOr404 } from './projectAccess.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const getActorId = (req) => req.auth?.userId || null;

function sendError(res, code, status = 400) {
    res.status(status).json({ error: code });
}

export async function putStage(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const { stage } = req.body || {};
        if (stage !== 'maintenance') {
            return res.status(400).json({ error: 'Only stage=maintenance is supported' });
        }
        const actorId = getActorId(req);
        const overview = await deliveryPhaseService.setStageToMaintenance(projectId, actorId, null, tenantId);
        res.json(overview);
    } catch (err) {
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'DELIVERY_PHASE_NOT_FOUND') return sendError(res, 'DELIVERY_PHASE_NOT_FOUND', 404);
        if (err.message === 'ALREADY_MAINTENANCE') return sendError(res, 'ALREADY_MAINTENANCE', 400);
        if (err.message === 'PHASE_COMPLETED') return sendError(res, 'PHASE_COMPLETED', 403);
        console.error('putStage:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function getDeliveryPhase(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const overview = await deliveryPhaseService.getPhaseOverview(projectId, tenantId);
        if (overview == null) {
            return sendError(res, 'PROJECT_NOT_FOUND', 404);
        }
        res.json(overview);
    } catch (err) {
        console.error('getDeliveryPhase:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function putOutputs(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const { stage, outputs } = req.body || {};
        if (!stage || !outputs || typeof outputs !== 'object') {
            return res.status(400).json({ error: 'stage and outputs required' });
        }
        const result = await deliveryPhaseService.saveOutputs(projectId, stage, outputs, tenantId);
        res.json(result);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'PHASE_COMPLETED') return sendError(res, 'PHASE_COMPLETED', 403);
        console.error('putOutputs:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function getChecklist(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const stage = req.query.stage;
        if (!stage) {
            return res.status(400).json({ error: 'stage query required' });
        }
        const items = await deliveryPhaseService.getChecklistByStage(projectId, stage, tenantId);
        res.json(items);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        console.error('getChecklist:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function putChecklist(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const { stage, items } = req.body || {};
        if (!stage) {
            return res.status(400).json({ error: 'stage required' });
        }
        const result = await deliveryPhaseService.upsertChecklist(projectId, stage, items, tenantId);
        res.json(result);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'PHASE_COMPLETED') return sendError(res, 'PHASE_COMPLETED', 403);
        console.error('putChecklist:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function advance(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const { toStage, note, force } = req.body || {};
        if (!toStage) {
            return res.status(400).json({ error: 'toStage required' });
        }
        const actorId = getActorId(req);
        const overview = await deliveryPhaseService.advanceStage(projectId, toStage, actorId, note, force === true, tenantId);
        res.json(overview);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'DELIVERY_PHASE_NOT_FOUND') return sendError(res, 'DELIVERY_PHASE_NOT_FOUND', 404);
        if (err.message === 'CHECKLIST_REQUIRED') return sendError(res, 'CHECKLIST_REQUIRED', 400);
        if (err.message === 'CONFLICT_STAGE') return sendError(res, 'CONFLICT_STAGE', 409);
        if (err.message === 'PHASE_COMPLETED') return sendError(res, 'PHASE_COMPLETED', 403);
        console.error('advance:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function exportMarkdown(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const format = req.query.format || 'markdown';
        const stage = req.query.stage || null;
        if (format !== 'markdown') {
            return res.status(400).json({ error: 'Only format=markdown supported' });
        }
        const markdown = await deliveryPhaseService.buildExportMarkdown(projectId, stage || null, tenantId);
        if (markdown == null) {
            return sendError(res, 'PROJECT_NOT_FOUND', 404);
        }
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="delivery-phase-${projectId}.md"`);
        res.send(markdown);
    } catch (err) {
        console.error('exportMarkdown:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function getTransitions(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const limit = req.query.limit != null ? parseInt(req.query.limit, 10) : 50;
        const offset = req.query.offset != null ? parseInt(req.query.offset, 10) : 0;
        const result = await deliveryPhaseService.getTransitions(projectId, limit, offset, tenantId);
        if (result == null) {
            return sendError(res, 'PROJECT_NOT_FOUND', 404);
        }
        res.json(result);
    } catch (err) {
        console.error('getTransitions:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function completePhase(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const actorId = getActorId(req);
        const overview = await deliveryPhaseService.completeDeliveryPhase(projectId, actorId, tenantId);
        res.json(overview);
    } catch (err) {
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'DELIVERY_PHASE_NOT_FOUND') return sendError(res, 'DELIVERY_PHASE_NOT_FOUND', 404);
        if (err.message === 'ALREADY_COMPLETED') return sendError(res, 'ALREADY_COMPLETED', 400);
        if (err.message === 'STAGE_MUST_BE_PROD') return sendError(res, 'STAGE_MUST_BE_PROD', 400);
        console.error('completePhase:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function postAttachment(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const { stage, name, filePath, file_path, fileType, file_type, fileSize, file_size, note } = req.body || {};
        if (!stage || !name || (!filePath && !file_path)) {
            return res.status(400).json({ error: 'stage, name and filePath required' });
        }
        const result = await deliveryPhaseService.addAttachment(projectId, stage, {
            name,
            filePath: filePath || file_path,
            fileType: fileType || file_type,
            fileSize: fileSize ?? file_size,
            note
        }, tenantId);
        res.status(201).json(result);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'PHASE_COMPLETED') return sendError(res, 'PHASE_COMPLETED', 403);
        if (err.message === 'NAME_AND_FILE_PATH_REQUIRED') return sendError(res, 'NAME_AND_FILE_PATH_REQUIRED', 400);
        console.error('postAttachment:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function deleteAttachment(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId, attachmentId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        await deliveryPhaseService.deleteAttachment(projectId, attachmentId, tenantId);
        res.json({ deleted: true });
    } catch (err) {
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'PHASE_COMPLETED') return sendError(res, 'PHASE_COMPLETED', 403);
        if (err.message === 'INVALID_ATTACHMENT_ID') return sendError(res, 'INVALID_ATTACHMENT_ID', 400);
        if (err.message === 'ATTACHMENT_NOT_FOUND') return sendError(res, 'ATTACHMENT_NOT_FOUND', 404);
        console.error('deleteAttachment:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function getAttachmentUrl(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { projectId, attachmentId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const result = await deliveryPhaseService.getAttachmentUrl(projectId, attachmentId, tenantId);
        res.json(result);
    } catch (err) {
        if (err.message === 'PROJECT_NOT_FOUND') return sendError(res, 'PROJECT_NOT_FOUND', 404);
        if (err.message === 'INVALID_ATTACHMENT_ID') return sendError(res, 'INVALID_ATTACHMENT_ID', 400);
        if (err.message === 'ATTACHMENT_NOT_FOUND') return sendError(res, 'ATTACHMENT_NOT_FOUND', 404);
        if (err.message === 'SIGNED_URL_UNAVAILABLE') return sendError(res, 'SIGNED_URL_UNAVAILABLE', 503);
        console.error('getAttachmentUrl:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function getChecklistTemplates(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        if (!hasApiPermissionFromReq(req, 'DELIVERY_ASSETS', 'READ')) return sendError(res, 'FORBIDDEN', 403);
        const rows = await deliveryPhaseService.listChecklistTemplates(tenantId);
        res.json(rows);
    } catch (err) {
        console.error('getChecklistTemplates:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function postChecklistTemplate(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        if (!hasApiPermissionFromReq(req, 'DELIVERY_ASSETS', 'EDIT')) return sendError(res, 'FORBIDDEN', 403);
        const created = await deliveryPhaseService.createChecklistTemplate(req.body || {}, tenantId);
        res.status(201).json(created);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        if (err.message === 'TITLE_REQUIRED') return sendError(res, 'TITLE_REQUIRED', 400);
        console.error('postChecklistTemplate:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function putChecklistTemplate(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        if (!hasApiPermissionFromReq(req, 'DELIVERY_ASSETS', 'EDIT')) return sendError(res, 'FORBIDDEN', 403);
        const { templateId } = req.params;
        const updated = await deliveryPhaseService.updateChecklistTemplate(templateId, req.body || {}, tenantId);
        res.json(updated);
    } catch (err) {
        if (err.message === 'INVALID_STAGE') return sendError(res, 'INVALID_STAGE', 400);
        if (err.message === 'TITLE_REQUIRED') return sendError(res, 'TITLE_REQUIRED', 400);
        if (err.message === 'INVALID_TEMPLATE_ID') return sendError(res, 'INVALID_TEMPLATE_ID', 400);
        if (err.message === 'TEMPLATE_NOT_FOUND') return sendError(res, 'TEMPLATE_NOT_FOUND', 404);
        console.error('putChecklistTemplate:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}

export async function deleteChecklistTemplate(req, res) {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        if (!hasApiPermissionFromReq(req, 'DELIVERY_ASSETS', 'DELETE')) return sendError(res, 'FORBIDDEN', 403);
        const { templateId } = req.params;
        await deliveryPhaseService.deleteChecklistTemplate(templateId, tenantId);
        res.json({ deleted: true });
    } catch (err) {
        if (err.message === 'INVALID_TEMPLATE_ID') return sendError(res, 'INVALID_TEMPLATE_ID', 400);
        if (err.message === 'TEMPLATE_NOT_FOUND') return sendError(res, 'TEMPLATE_NOT_FOUND', 404);
        console.error('deleteChecklistTemplate:', err);
        res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
}
