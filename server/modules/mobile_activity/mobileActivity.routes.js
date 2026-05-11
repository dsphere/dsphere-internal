/**
 * Mobile Activity Feed Routes
 */
import express from 'express';
import { getActivityFeedHandler } from './mobileActivity.controller.js';

const router = express.Router();

router.get('/activity-feed', getActivityFeedHandler);

export default router;
