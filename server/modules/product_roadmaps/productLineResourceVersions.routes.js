import express from 'express';
import * as ctrl from './productLineResourceVersions.controller.js';

const router = express.Router({ mergeParams: true });

router.get('/', ctrl.listResourceVersions);
router.post('/import', ctrl.importResourceVersion);
router.put('/:versionId/activate', ctrl.activateResourceVersion);

export default router;
