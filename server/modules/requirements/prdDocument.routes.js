import express from 'express';
import * as prdDocumentController from './prdDocument.controller.js';

const router = express.Router();

// Get all PRD documents
router.get('/', prdDocumentController.getAllPRDDocuments);

// Get PRD document by ID
router.get('/:id', prdDocumentController.getPRDDocumentById);

// Create PRD document
router.post('/', prdDocumentController.createPRDDocument);

// Update PRD document
router.put('/:id', prdDocumentController.updatePRDDocument);

// Delete PRD document
router.delete('/:id', prdDocumentController.deletePRDDocument);

// Trigger AI risk evaluation
router.post('/:id/evaluate', prdDocumentController.evaluatePRDRisk);
router.post('/:id/evaluate-async', prdDocumentController.evaluatePRDRiskAsync);
router.get('/jobs/:jobId', prdDocumentController.getAsyncJobStatus);
router.post('/:id/evaluation-feedback', prdDocumentController.submitPRDEvaluationFeedback);

export default router;
