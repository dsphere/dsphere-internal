import express from 'express';
import * as qaController from './qa.controller.js';
import qaModuleRoutes from './qaModule.routes.js';
import { getTenantIdFromRequest, resolveTenantIdFromUserId } from '../../utils/tenantScope.js';

const router = express.Router();

router.use(async (req, res, next) => {
    try {
        const existingTenantId = getTenantIdFromRequest(req);
        if (existingTenantId) return next();

        const actorUserId = req.auth?.userId
            || req.headers['x-user-id']
            || req.query?.userId
            || req.body?.userId
            || null;
        const derivedTenantId = await resolveTenantIdFromUserId(actorUserId);
        if (!derivedTenantId) {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        req.resolvedTenant = {
            ...(req.resolvedTenant || {}),
            id: derivedTenantId
        };
        return next();
    } catch (error) {
        console.error('QA tenant resolution failed:', error);
        return res.status(500).json({ error: 'Failed to resolve tenant context' });
    }
});

router.use('/modules', qaModuleRoutes);

router.get('/test-cases', qaController.getTestCases);
router.post('/test-cases/batch-status', qaController.batchUpdateCaseStatus);
router.post('/test-cases/batch-delete', qaController.batchDeleteTestCases);
router.get('/test-cases/:id', qaController.getTestCaseById);
router.post('/test-cases', qaController.createTestCase);
router.put('/test-cases/:id', qaController.updateTestCase);
router.delete('/test-cases/:id', qaController.deleteTestCase);
router.get('/inventories', qaController.getInventories);
router.get('/inventories/:id', qaController.getInventoryById);
router.post('/inventories', qaController.createInventory);
router.put('/inventories/:id', qaController.updateInventory);
router.delete('/inventories/:id', qaController.deleteInventory);
router.get('/environments', qaController.getEnvironments);
router.get('/environments/:id', qaController.getEnvironmentById);
router.post('/environments', qaController.createEnvironment);
router.put('/environments/:id', qaController.updateEnvironment);
router.delete('/environments/:id', qaController.deleteEnvironment);
router.get('/environment-accounts', qaController.getEnvironmentAccounts);
router.get('/environment-accounts/:id', qaController.getEnvironmentAccountById);
router.post('/environment-accounts', qaController.createEnvironmentAccount);
router.put('/environment-accounts/:id', qaController.updateEnvironmentAccount);
router.delete('/environment-accounts/:id', qaController.deleteEnvironmentAccount);
router.post('/test-steps/workflow/record-start', qaController.dispatchTestStepWorkflowRecordStart);
router.post('/test-steps/workflow/replay', qaController.dispatchTestStepWorkflowReplay);
router.get('/test-steps/workflow/relay-status', qaController.getTestStepWorkflowRelayStatus);
router.get('/dashboard', qaController.getDashboard);

router.get('/test-case-archives', qaController.getTestCaseArchives);
router.get('/test-case-archives/:id', qaController.getTestCaseArchiveDetail);
router.post('/test-case-archives', qaController.createTestCaseArchive);

export default router;
