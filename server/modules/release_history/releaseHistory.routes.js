import express from 'express';
import * as releaseController from './releaseHistory.controller.js';
import * as releaseDocumentController from './releaseDocument.controller.js';

const router = express.Router();

// Get all releases
router.get('/', releaseController.getAllReleases);

// Search releases
router.get('/search', releaseController.searchReleases);

// Get release by ID
router.get('/:id', releaseController.getReleaseById);

// Release document routes
router.get('/:releaseId/documents', releaseDocumentController.getReleaseDocuments);
router.post('/:releaseId/documents/upload', releaseDocumentController.uploadSingle, releaseDocumentController.createUploadDocument);
router.post('/:releaseId/documents/url', releaseDocumentController.createUrlDocument);
router.get('/documents/:id', releaseDocumentController.getDocument);
router.put('/documents/:id', releaseDocumentController.updateDocument);
router.delete('/documents/:id', releaseDocumentController.deleteDocument);

// Send release notification email
router.post('/:id/send-notification', releaseController.sendReleaseNotification);

// Create new release
router.post('/', releaseController.createRelease);

// Update release
router.put('/:id', releaseController.updateRelease);

// Delete release
router.delete('/:id', releaseController.deleteRelease);

export default router;
