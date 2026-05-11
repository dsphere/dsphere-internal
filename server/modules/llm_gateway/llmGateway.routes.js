import express from 'express';
import llmGatewayController from './llmGateway.controller.js';
import { dlpPolicyController } from './dlp/dlpPolicy.controller.js';
import { securityController } from './security/index.js';
import modelCapabilitiesAdminController from './modelCapabilities.admin.controller.js';

const router = express.Router();

router.get('/status', llmGatewayController.getStatus);
router.get('/config', llmGatewayController.getConfig);
router.put('/config', llmGatewayController.updateConfig);

router.post('/invoke', llmGatewayController.invoke);

router.post('/stream', llmGatewayController.invokeStream);

router.get('/dlp-policies', dlpPolicyController.list);
router.get('/dlp-policies/:id', dlpPolicyController.getById);
router.post('/dlp-policies', dlpPolicyController.create);
router.put('/dlp-policies/:id', dlpPolicyController.update);
router.delete('/dlp-policies/:id', dlpPolicyController.delete);
router.patch('/dlp-policies/:id/toggle', dlpPolicyController.toggle);

router.post('/dlp-test', dlpPolicyController.test);

router.get('/dlp-logs', dlpPolicyController.getLogs);

router.get('/security-dashboard', securityController.getDashboardStats);
router.get('/security-events', securityController.listSecurityEvents);
router.get('/security-events/:id', securityController.getSecurityEvent);

router.get('/compliance/standards', securityController.getComplianceStandards);
router.get('/compliance/report', securityController.generateComplianceReport);

router.get('/security-status', securityController.getSecurityStatus);

// Model capabilities management (tenant-admin level)
router.get('/model-capabilities', modelCapabilitiesAdminController.listAll);
router.get('/model-capabilities/:provider', modelCapabilitiesAdminController.listByProvider);
router.get('/model-capabilities/effective/:provider/:modelName', modelCapabilitiesAdminController.checkEffective);
router.post('/model-capabilities', modelCapabilitiesAdminController.upsert);
router.delete('/model-capabilities/:provider/:modelName', modelCapabilitiesAdminController.remove);
router.post('/model-capabilities/invalidate-cache', modelCapabilitiesAdminController.invalidateCacheHandler);

export default router;
