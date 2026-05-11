import express from 'express';
import multer from 'multer';
import * as skillMarketplaceController from './skillMarketplace.controller.js';

const router = express.Router();
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 }
});

router.get('/skills', skillMarketplaceController.listSkills);
// IMPORTANT: literal sub-paths must precede `/skills/:id` so they win over the
// id matcher in express's linear router.
router.get('/skills/bindings', skillMarketplaceController.listBindings);
router.post('/skills/bindings', skillMarketplaceController.upsertBinding);
router.delete('/skills/bindings/:taskType/:skillId', skillMarketplaceController.deleteBinding);
router.get('/skills/insights', skillMarketplaceController.getInsights);
router.post('/skills/sync', skillMarketplaceController.postSyncSkill);
router.get('/skills/sync/jobs/:jobId', skillMarketplaceController.getSyncJobStatus);
router.post('/skills/sync/jobs/:jobId/cancel', skillMarketplaceController.cancelSyncJob);
router.get('/skills/sync/logs', skillMarketplaceController.listSyncLogs);
router.get('/skills/create-request/:requestId', skillMarketplaceController.getCreateRequestStatus);
router.get('/skills/:id', skillMarketplaceController.getSkillById);
router.get('/skills/:id/download', skillMarketplaceController.getSkillDownload);
router.post('/skills/create-request', skillMarketplaceController.createSkillRequest);
router.post('/skills/import-url', skillMarketplaceController.importSkillFromUrl);
router.post('/skills/upload', upload.single('file'), skillMarketplaceController.uploadSkillPackage);
router.put('/skills/:id', skillMarketplaceController.updateSkillMetadata);
router.delete('/skills/:id', skillMarketplaceController.removeSkill);
router.get('/my-installs', skillMarketplaceController.listMyInstalls);
router.get('/recommendations', skillMarketplaceController.getRecommendations);
router.post('/install/:id', skillMarketplaceController.installSkill);
router.delete('/uninstall/:id', skillMarketplaceController.uninstallSkill);

export default router;
