/**
 * Delivery phase routes. Mount at /api/projects/:projectId/delivery-phase
 * req.params.projectId is set by parent router.
 */

import express from 'express';
import {
    getDeliveryPhase,
    putStage,
    putOutputs,
    getChecklist,
    putChecklist,
    advance,
    exportMarkdown,
    getTransitions,
    completePhase,
    postAttachment,
    deleteAttachment,
    getAttachmentUrl,
    getChecklistTemplates,
    postChecklistTemplate,
    putChecklistTemplate,
    deleteChecklistTemplate
} from './deliveryPhase.controller.js';

const router = express.Router({ mergeParams: true });

router.get('/', getDeliveryPhase);
router.put('/stage', putStage);
router.put('/outputs', putOutputs);
router.get('/checklist', getChecklist);
router.put('/checklist', putChecklist);
router.post('/advance', advance);
router.post('/complete', completePhase);
router.get('/export', exportMarkdown);
router.get('/transitions', getTransitions);
router.post('/attachments', postAttachment);
router.delete('/attachments/:attachmentId', deleteAttachment);
router.get('/attachments/:attachmentId/url', getAttachmentUrl);
router.get('/checklist-templates', getChecklistTemplates);
router.post('/checklist-templates', postChecklistTemplate);
router.put('/checklist-templates/:templateId', putChecklistTemplate);
router.delete('/checklist-templates/:templateId', deleteChecklistTemplate);

export default router;
