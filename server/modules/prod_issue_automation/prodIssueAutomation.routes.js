import express from 'express';
import * as controller from './prodIssueAutomation.controller.js';

const router = express.Router();

router.get('/settings', controller.getSettings);
router.put('/settings', controller.putSettings);

router.get('/skills', controller.getSkills);
router.post('/skills', controller.createSkill);
router.put('/skills/:id', controller.updateSkill);
router.delete('/skills/:id', controller.deleteSkill);

router.post('/reports', controller.postReport);
router.get('/reports', controller.getReports);
router.get('/reports/:id', controller.getReportDetail);
router.post('/reports/:id/retry', controller.retryReport);

export default router;
