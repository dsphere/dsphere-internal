import express from 'express';
import * as productRoadmapController from './productRoadmap.controller.js';
import productLineResourceVersionsRoutes from './productLineResourceVersions.routes.js';

const router = express.Router();

router.use('/:productLineId/resource-versions', productLineResourceVersionsRoutes);
// Static paths before `/:id` so `directory` is not captured as an id.
router.get('/directory', productRoadmapController.getProductLinesDirectory);
router.get('/', productRoadmapController.getProductLines);
router.get('/:id/database-meta', productRoadmapController.getProductLineDatabaseMeta);
router.get('/:id/api-list', productRoadmapController.getProductLineApiList);
router.get('/:id/api-list/record-status', productRoadmapController.getProductLineApiRecordStatus);
router.get('/:id', productRoadmapController.getProductLineById);
router.post('/', productRoadmapController.createProductLine);
router.put('/:id/ai-coding-property', productRoadmapController.updateProductLineAiCodingProperty);
router.put('/:id/database-meta', productRoadmapController.updateProductLineDatabaseMeta);
router.post('/:id/database-meta/config', productRoadmapController.upsertProductLineDatabaseConfig);
router.post('/:id/database-meta/refresh', productRoadmapController.refreshProductLineDatabaseMeta);
router.post('/:id/api-list/record-start', productRoadmapController.dispatchProductLineApiRecordStart);
router.post('/:id/api-list/merge-captured', productRoadmapController.mergeProductLineCapturedApiRequests);
router.put('/:id/api-list', productRoadmapController.updateProductLineApiList);
router.put('/:id', productRoadmapController.updateProductLine);
router.delete('/:id', productRoadmapController.deleteProductLine);

export default router;
