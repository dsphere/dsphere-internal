import express from 'express';
import * as myworkController from './mywork.controller.js';

const router = express.Router();

router.get('/', myworkController.listWork);
router.get('/count', myworkController.countWork);
router.post('/:source/:id/actions/:actionKey', myworkController.performAction);

export default router;
