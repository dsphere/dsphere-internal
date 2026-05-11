import express from 'express';
import * as auditController from './audit.controller.js';

const router = express.Router();

router.get('/', auditController.getAuditLogs);
router.get('/ai-calls', auditController.getAiCallAuditLogs);
router.get('/access-permission-denials', auditController.getAccessPermissionDenials);

export default router;
