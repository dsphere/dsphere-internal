/**
 * OKR API routes — mounted at `/api/hr/okr` with `requireAuthenticatedActor`; level-scoped API checks in `hr.service.js` / `hr.acl.js`.
 */
import express from 'express';
import * as controller from './hr.controller.js';

const router = express.Router();

router.put('/objectives/reorder', controller.reorderOkrObjectivesHandler);
router.get('/objectives/member-link-targets', controller.listOkrMemberLinkTargetObjectivesHandler);
router.get('/objectives', controller.listOkrObjective);
router.post('/objectives', controller.createOkrObjective);
router.patch('/objectives/:id', controller.updateOkrObjective);
router.post('/objectives/:id/archive', controller.archiveOkrObjective);
router.delete('/objectives/:id', controller.deleteOkrObjective);
router.put('/objectives/:id/key-results/reorder', controller.reorderOkrKeyResultsHandler);
router.get('/objectives/:id/key-results', controller.getOkrKeyResultsByObjective);
router.post('/objectives/:id/key-results', controller.createOkrKeyResult);
router.patch('/key-results/:id', controller.updateOkrKeyResult);
router.delete('/key-results/:id', controller.deleteOkrKeyResult);
router.get('/key-results/:id/progress-followups', controller.getOkrKeyResultProgressFollowUps);
router.post('/key-results/:id/progress-followups', controller.createOkrKeyResultProgressFollowUp);
router.delete('/key-results/:id/progress-followups/:followUpId', controller.deleteOkrKeyResultProgressFollowUp);

export default router;
