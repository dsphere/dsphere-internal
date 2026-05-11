import express from 'express';
import multer from 'multer';
import * as productRoadmapController from './productRoadmap.controller.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// --- Roadmaps ---
router.get('/', productRoadmapController.getRoadmaps);
router.get('/member-directory', productRoadmapController.getRoadmapMemberDirectory);
router.get('/:id', productRoadmapController.getRoadmapById);
router.post('/', productRoadmapController.createRoadmap);
router.put('/:id', productRoadmapController.updateRoadmap);
router.delete('/:id', productRoadmapController.deleteRoadmap);

// --- Features ---
router.get('/:id/features', productRoadmapController.getFeatures);
router.post('/:id/features', productRoadmapController.createFeature);
router.post('/:id/features/bulk-link', productRoadmapController.bulkLinkFeatures);
router.post('/:id/features/bulk-unlink', productRoadmapController.bulkUnlinkFeatures);
router.put('/features/:featureId', productRoadmapController.updateFeature);
router.delete('/features/:featureId', productRoadmapController.deleteFeature);

// --- Meetings ---
router.get('/:id/meetings', productRoadmapController.getMeetings);
router.post('/:id/meetings', productRoadmapController.createMeeting);
router.put('/meetings/:meetingId', productRoadmapController.updateMeeting);
router.delete('/meetings/:meetingId', productRoadmapController.deleteMeeting);

// --- Iterations Tree ---
router.get('/:id/iterations-tree', productRoadmapController.getRoadmapIterationsTree);

// --- Knowledge ---
router.post('/:id/knowledge', productRoadmapController.createKnowledge);
router.delete('/knowledge/:knowledgeId', productRoadmapController.deleteKnowledge);

// --- Attachments ---
router.post('/:id/attachments', upload.single('file'), productRoadmapController.uploadAttachment);
router.delete('/attachments/:attachmentId', productRoadmapController.deleteAttachment);

export default router;
