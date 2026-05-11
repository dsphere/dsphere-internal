import * as svc from './deliveryProcess.service.js';
import multer from 'multer';
import { uploadDeliveryPhaseFile } from './deliveryProcessApi.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// Wrapper object to catch multer errors
const uploadWithErrorHandling = {
  single: (fieldName) => {
    return (req, res, next) => {
      upload.single(fieldName)(req, res, (err) => {
        if (!err) {
          next();
          return;
        }
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ code: 400, message: 'FILE_TOO_LARGE: maximum 50MB' });
          }
          return res.status(400).json({ code: 400, message: err.message });
        }
        next(err);
      });
    };
  }
};

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const getUserId = (req) => req.auth?.userId;

/**
 * GET /delivery-process/:projectId
 * Get full delivery phase data for a project.
 */
async function getDeliveryPhase(req, res) {
  const tenantId = getTenantId(req);
  const { projectId } = req.params;
  try {
    const data = await svc.getDeliveryPhaseFull(Number(projectId), tenantId);
    if (!data) {
      return res.status(404).json({ code: 404, message: 'Delivery phase not found' });
    }
    res.status(200).json({ code: 0, data });
  } catch (e) {
    console.error('[getDeliveryPhase]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * PUT /delivery-process/:projectId/output
 * Update stage output content.
 */
async function updateOutput(req, res) {
  const tenantId = getTenantId(req);
  const _userId = getUserId(req);
  const { projectId } = req.params;
  const { stage, template_id, content } = req.body;

  if (!stage || content === undefined) {
    return res.status(400).json({ code: 400, message: 'stage and content are required' });
  }

  try {
    await svc.updateStageOutput(Number(projectId), tenantId, stage, { template_id: template_id || null, content });
    res.status(200).json({ code: 0, data: { success: true } });
  } catch (e) {
    console.error('[updateOutput]', e);
    if (e.message === 'ARTIFACT_LOCKED') {
      return res.status(400).json({ code: 400, message: 'ARTIFACT_LOCKED' });
    }
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * PUT /delivery-process/:projectId/checklist
 * Update stage checklist items. Optionally delete an item first.
 */
async function updateChecklist(req, res) {
  const tenantId = getTenantId(req);
  const { projectId } = req.params;
  const { stage, items, deleteId } = req.body;

  if (!stage || items === undefined) {
    return res.status(400).json({ code: 400, message: 'stage and items are required' });
  }

  try {
    if (deleteId !== undefined && deleteId !== null) {
      await svc.deleteChecklistItem(deleteId, Number(projectId), tenantId);
    }
    await svc.updateStageChecklist(Number(projectId), tenantId, stage, items);
    res.status(200).json({ code: 0, data: { success: true } });
  } catch (e) {
    console.error('[updateChecklist]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * POST /delivery-process/:projectId/advance
 * Advance delivery phase to the next stage.
 */
async function advanceToNextStage(req, res) {
  const tenantId = getTenantId(req);
  const userId = getUserId(req);
  const { projectId } = req.params;
  const { toStage } = req.body;

  if (!toStage) {
    return res.status(400).json({ code: 400, message: 'toStage is required' });
  }

  try {
    const result = await svc.advanceStage(Number(projectId), tenantId, userId, toStage);
    res.status(200).json({ code: 0, data: result });
  } catch (e) {
    console.error('[advanceToNextStage]', e);
    if (
      e.message === 'INVALID_STAGE' ||
      e.message === 'INVALID_STAGE_DIRECTION' ||
      e.message === 'DELIVERY_PHASE_NOT_FOUND' ||
      e.message === 'MISSING_REQUIRED_ARTIFACTS'
    ) {
      if (e.message === 'MISSING_REQUIRED_ARTIFACTS') {
        return res.status(400).json({ code: 400, message: e.message, missing: e.missing || [] });
      }
      return res.status(400).json({ code: 400, message: e.message });
    }
    res.status(500).json({ code: 500, message: e.message });
  }
}

/**
 * POST /delivery-process/:projectId/complete
 * Mark delivery phase as completed.
 */
async function completePhase(req, res) {
  const tenantId = getTenantId(req);
  const { projectId } = req.params;
  try {
    await svc.completePhase(Number(projectId), tenantId);
    res.status(200).json({ code: 0, data: { success: true } });
  } catch (e) {
    console.error('[completePhase]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

async function uploadAttachment(req, res) {
  try {
    const tenantId = getTenantId(req);
    const { projectId: projectIdFromBody, stage, template_id } = req.body;
    const projectId = req.params.projectId || projectIdFromBody;
    const file = req.file;

    if (!file) return res.status(400).json({ code: 400, message: 'FILE_REQUIRED' });

    const pid = parseInt(projectId, 10);
    if (Number.isNaN(pid)) return res.status(400).json({ code: 400, message: 'INVALID_PROJECT_ID' });

    if (!['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'].includes(stage)) {
      return res.status(400).json({ code: 400, message: 'INVALID_STAGE' });
    }

    // Fix: multer.memoryStorage() decodes filename as Latin-1, re-encode as UTF-8
    const originalFilename = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const { file_path, file_name, file_size, file_type } = await uploadDeliveryPhaseFile(
      file.buffer,
      originalFilename,
      tenantId,
      pid,
      stage,
      template_id ? parseInt(template_id, 10) : null
    );

    const attachment = await svc.createStageAttachment(pid, tenantId, stage, {
      template_id: template_id ? parseInt(template_id, 10) : null,
      name: file_name,
      file_path,
      file_type,
      file_size
    });

    // Convert BigInt to number and snake_case → camelCase for JSON serialization
    const serialized = {
      id: attachment.id,
      name: attachment.name,
      filePath: attachment.file_path,
      fileType: attachment.file_type || null,
      fileSize: attachment.file_size ? Number(attachment.file_size) : null,
      template_id: attachment.template_id,
      createdAt: attachment.created_at ? attachment.created_at.toISOString() : '',
      stage
    };

    console.log('[deliveryProcess] uploadAttachment success. serialized:', JSON.stringify(serialized));
    res.json({ code: 0, data: serialized });
  } catch (err) {
    console.error('[deliveryProcess] uploadAttachment:', err);
    if (err.message.startsWith('INVALID_FILE') || err.message.startsWith('FILE_TOO_LARGE')) {
      return res.status(400).json({ code: 400, message: err.message });
    }
    if (err.message === 'TEMPLATE_NOT_FOUND' || err.message === 'DELIVERY_PHASE_NOT_FOUND' || err.message === 'INVALID_PROJECT_ID') {
      return res.status(400).json({ code: 400, message: err.message });
    }
    if (err.message === 'ARTIFACT_LOCKED' || err.message === 'MAX_FILE_COUNT_EXCEEDED') {
      return res.status(409).json({ code: 409, message: err.message });
    }
    res.status(500).json({ code: 500, message: 'UPLOAD_FAILED' });
  }
}

async function deleteAttachment(req, res) {
  try {
    const tenantId = getTenantId(req);
    await svc.deleteStageAttachment(
      parseInt(req.params.projectId, 10), tenantId, parseInt(req.params.attachmentId, 10)
    );
    res.json({ code: 0, data: { deleted: true } });
  } catch (err) {
    console.error('[deliveryProcess] deleteAttachment:', err);
    if (err.message === 'ARTIFACT_LOCKED') return res.status(409).json({ code: 409, message: 'ARTIFACT_LOCKED' });
    if (err.message === 'ATTACHMENT_NOT_FOUND') return res.status(404).json({ code: 404, message: 'ATTACHMENT_NOT_FOUND' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function getTemplates(req, res) {
  try {
    const tenantId = getTenantId(req);
    const { stage } = req.query;
    const [richTexts, documents] = await Promise.all([
      svc.getRichTextTemplates(tenantId, { stage }),
      svc.getDocumentTemplates(tenantId, { stage })
    ]);
    res.json({ code: 0, data: { richTexts, documents } });
  } catch (err) {
    console.error('[deliveryProcess] getTemplates:', err);
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function createRichTextTemplate(req, res) {
  try {
    const tenantId = getTenantId(req);
    const { stage, title, sort_order, is_required, placeholder } = req.body;
    if (!stage || !title) return res.status(400).json({ code: 400, message: 'STAGE_AND_TITLE_REQUIRED' });

    const template = await svc.createRichTextTemplate(tenantId, {
      stage, title, sort_order, is_required, placeholder
    });
    res.json({ code: 0, data: template });
  } catch (err) {
    console.error('[deliveryProcess] createRichTextTemplate:', err);
    if (err.message === 'DUPLICATE_SORT_ORDER') return res.status(409).json({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    if (err.message === 'INVALID_STAGE') return res.status(400).json({ code: 400, message: 'INVALID_STAGE' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function updateRichTextTemplate(req, res) {
  try {
    const tenantId = getTenantId(req);
    const template = await svc.updateRichTextTemplate(
      tenantId, parseInt(req.params.id, 10), req.body
    );
    res.json({ code: 0, data: template });
  } catch (err) {
    console.error('[deliveryProcess] updateRichTextTemplate:', err);
    if (err.message === 'TEMPLATE_NOT_FOUND') return res.status(404).json({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    if (err.message === 'DUPLICATE_SORT_ORDER') return res.status(409).json({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function deleteRichTextTemplate(req, res) {
  try {
    const tenantId = getTenantId(req);
    await svc.deleteRichTextTemplate(tenantId, parseInt(req.params.id, 10));
    res.json({ code: 0, data: { deleted: true } });
  } catch (err) {
    console.error('[deliveryProcess] deleteRichTextTemplate:', err);
    if (err.message === 'TEMPLATE_NOT_FOUND') return res.status(404).json({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    if (err.message === 'TEMPLATE_IN_USE') return res.status(409).json({ code: 409, message: 'TEMPLATE_IN_USE' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function createDocumentTemplate(req, res) {
  try {
    const tenantId = getTenantId(req);
    const { stage, title, sort_order, is_required, allowed_extensions, max_file_count } = req.body;
    if (!stage || !title) return res.status(400).json({ code: 400, message: 'STAGE_AND_TITLE_REQUIRED' });

    const template = await svc.createDocumentTemplate(tenantId, {
      stage, title, sort_order, is_required, allowed_extensions, max_file_count
    });
    res.json({ code: 0, data: template });
  } catch (err) {
    console.error('[deliveryProcess] createDocumentTemplate:', err);
    if (err.message.startsWith('INVALID_EXTENSION')) return res.status(400).json({ code: 400, message: err.message });
    if (err.message === 'DUPLICATE_SORT_ORDER') return res.status(409).json({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function updateDocumentTemplate(req, res) {
  try {
    const tenantId = getTenantId(req);
    const template = await svc.updateDocumentTemplate(
      tenantId, parseInt(req.params.id, 10), req.body
    );
    res.json({ code: 0, data: template });
  } catch (err) {
    console.error('[deliveryProcess] updateDocumentTemplate:', err);
    if (err.message === 'TEMPLATE_NOT_FOUND') return res.status(404).json({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    if (err.message === 'DUPLICATE_SORT_ORDER') return res.status(409).json({ code: 409, message: 'DUPLICATE_SORT_ORDER' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function deleteDocumentTemplate(req, res) {
  try {
    const tenantId = getTenantId(req);
    await svc.deleteDocumentTemplate(tenantId, parseInt(req.params.id, 10));
    res.json({ code: 0, data: { deleted: true } });
  } catch (err) {
    console.error('[deliveryProcess] deleteDocumentTemplate:', err);
    if (err.message === 'TEMPLATE_NOT_FOUND') return res.status(404).json({ code: 404, message: 'TEMPLATE_NOT_FOUND' });
    if (err.message === 'TEMPLATE_IN_USE') return res.status(409).json({ code: 409, message: 'TEMPLATE_IN_USE' });
    res.status(400).json({ code: 400, message: err.message });
  }
}

async function exportMarkdown(req, res) {
  const tenantId = getTenantId(req);
  const { projectId } = req.params;
  const { stage, format } = req.query;

  if (format !== 'markdown') {
    return res.status(400).json({ code: 400, message: 'UNSUPPORTED_FORMAT' });
  }

  try {
    const data = await svc.getDeliveryPhaseFull(Number(projectId), tenantId);
    if (!data) {
      return res.status(404).json({ code: 404, message: 'Delivery phase not found' });
    }

    const markdown = svc.generateMarkdown(data, stage || null);
    res.setHeader('Content-Type', 'text/markdown;charset=utf-8');
    res.send(markdown);
  } catch (e) {
    console.error('[exportMarkdown]', e);
    res.status(500).json({ code: 500, message: e.message });
  }
}

export { getDeliveryPhase, updateOutput, updateChecklist, advanceToNextStage, completePhase, uploadAttachment, deleteAttachment, getTemplates, createRichTextTemplate, updateRichTextTemplate, deleteRichTextTemplate, createDocumentTemplate, updateDocumentTemplate, deleteDocumentTemplate, uploadWithErrorHandling as upload, exportMarkdown };
