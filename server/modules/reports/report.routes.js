import express from 'express';
import * as reportController from './report.controller.js';

const router = express.Router();

// Generate individual member report
router.post('/generate', reportController.generateReport);

// Export member report as PDF
router.post('/export/pdf', reportController.exportReportPdf);


// Generate team report
router.post('/team', reportController.generateTeamReport);

// Get current user's quick stats
router.get('/my-stats', reportController.getMyStats);

export default router;

