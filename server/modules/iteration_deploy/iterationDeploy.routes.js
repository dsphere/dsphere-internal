/**
 * iteration_deploy routes
 * Mount at /api/deploy
 */
import express from 'express';
import * as deployController from './iterationDeploy.controller.js';

const router = express.Router();

router.use(deployController.ensureDeployEnabled);

// Specific paths first to avoid :id capturing "iteration"
router.get('/environments', deployController.getEnvironments);
router.get('/applications', deployController.getApplications);
router.get('/approvers', deployController.getApprovers);
router.post('/trigger', deployController.triggerDeploy);
router.get('/iteration/:iterationId/latest', deployController.getLatestDeployment);
router.get('/iteration/:iterationId/deployments', deployController.getIterationDeployments);

// Parameterized routes
router.get('/:id/status', deployController.getDeployStatus);
router.post('/:id/confirm-complete', deployController.confirmComplete);

export default router;
