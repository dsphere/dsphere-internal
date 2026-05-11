import express from 'express';
import * as productManualController from './productManual.controller.js';

const router = express.Router();

router.get('/feature-flags', productManualController.getProductManualFeatureFlags);

router.get('/manuals/latest', productManualController.getLatestApprovedProductManual);
router.get('/manuals', productManualController.listProductManualDocuments);
router.get('/manuals/:id', productManualController.getProductManualDocumentById);

router.get('/jobs', productManualController.listProductManualJobs);
router.post('/jobs', productManualController.createProductManualJob);
router.get('/jobs/:id', productManualController.getProductManualJobById);
router.put('/jobs/:id/status', productManualController.updateProductManualJobStatus);
router.post('/jobs/:id/complete', productManualController.completeProductManualJob);

export default router;
