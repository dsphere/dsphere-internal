import express from 'express';
import * as usageController from './usage.controller.js';

const router = express.Router();

router.post('/events', usageController.postEvents);
router.get('/daily-by-module', usageController.getDailyByModule);
router.get('/daily-by-user', usageController.getDailyByUser);
router.post('/aggregate', usageController.postAggregate);

export default router;
