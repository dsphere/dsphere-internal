import express from 'express';
const router = express.Router();
import multer from 'multer';
import * as ctrl from './deliveryCenter.controller.js';
import * as dpCtrl from './deliveryProcess.controller.js';
import { licenseController as licCtrl } from './deliveryCenter.licenseController.js';
import { resourceTypeController } from './resource-type.controller.js';
import { requireAuthenticatedActor } from '../../middleware/pageAccess.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB
});

router.use(requireAuthenticatedActor);

router.get('/dashboard', ctrl.getDashboard);
router.post('/dashboard/sync', ctrl.triggerStatsSync);
router.get('/pending-items', ctrl.getPendingItems);
router.get('/projects', ctrl.getProjectList);
router.put('/projects/:projectId/stage', ctrl.updateDeliveryStage);
router.get('/licenses', licCtrl.listLicenses);
router.post('/licenses', licCtrl.createLicense);
router.post('/licenses/import-txt', licCtrl.importLicenseTxt);

// Specific routes BEFORE /licenses/:id to avoid :id matching 'resources' or 'presets'
router.get('/licenses/resources/:versionId', licCtrl.getResourceVersion);
router.get('/licenses/resources', licCtrl.listResources);
router.post('/licenses/resources', licCtrl.importResource);
router.get('/licenses/presets', licCtrl.listPresets);
router.post('/licenses/presets', licCtrl.createPreset);
router.put('/licenses/presets/:id', licCtrl.updatePreset);
router.delete('/licenses/presets/:id', licCtrl.deletePreset);

// Dynamic license routes AFTER specific routes
router.get('/licenses/:id', licCtrl.getLicense);
router.put('/licenses/:id', licCtrl.updateLicense);
router.delete('/licenses/:id', licCtrl.deleteLicense);
router.post('/licenses/:id/extend', licCtrl.extendLicense);
router.get('/licenses/:id/download', licCtrl.downloadLicense);
router.get('/projects/:projectId/acceptance-records', ctrl.getAcceptanceRecords);
router.post('/acceptance-records', ctrl.createAcceptanceRecord);
router.get('/deployment-templates', ctrl.getDeploymentTemplates);
router.post('/deployment-templates', ctrl.createDeploymentTemplate);
router.put('/deployment-templates/:id', ctrl.updateDeploymentTemplate);
router.post('/deployment-templates/:id/duplicate', ctrl.duplicateDeploymentTemplate);
router.get('/capacity/templates', ctrl.listCapacityTemplates);
router.post('/capacity/evaluate', ctrl.evaluateCapacity);
router.post('/capacity/apply-to-deployment', ctrl.applyCapacityToDeploymentConfig);

// Resource Types CRUD
router.get('/resource-types', resourceTypeController.list);
router.get('/resource-types/:id', resourceTypeController.getOne);
router.post('/resource-types', resourceTypeController.create);
router.put('/resource-types/:id', resourceTypeController.update);
router.delete('/resource-types/:id', resourceTypeController.remove);

router.get('/projects/:projectId/delivery-phase', dpCtrl.getDeliveryPhase);
router.put('/projects/:projectId/delivery-phase/output', dpCtrl.updateOutput);
router.put('/projects/:projectId/delivery-phase/checklist', dpCtrl.updateChecklist);
router.post('/projects/:projectId/delivery-phase/advance', dpCtrl.advanceToNextStage);
router.post('/projects/:projectId/delivery-phase/complete', dpCtrl.completePhase);
router.post('/projects/:projectId/delivery-phase/attachment', upload.single('file'), dpCtrl.uploadAttachment);
router.delete('/projects/:projectId/delivery-phase/attachment/:attachmentId', dpCtrl.deleteAttachment);
router.get('/delivery-phase/templates', dpCtrl.getTemplates);
router.post('/delivery-phase/templates/rich-text', dpCtrl.createRichTextTemplate);
router.put('/delivery-phase/templates/rich-text/:id', dpCtrl.updateRichTextTemplate);
router.delete('/delivery-phase/templates/rich-text/:id', dpCtrl.deleteRichTextTemplate);
router.post('/delivery-phase/templates/document', dpCtrl.createDocumentTemplate);
router.put('/delivery-phase/templates/document/:id', dpCtrl.updateDocumentTemplate);
router.delete('/delivery-phase/templates/document/:id', dpCtrl.deleteDocumentTemplate);
router.get('/projects/:projectId/delivery-phase/export', dpCtrl.exportMarkdown);

export default router;
