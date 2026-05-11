import express from 'express';
import * as recentItemsController from './recentItems.controller.js';

const router = express.Router();

router.get('/', recentItemsController.getRecent);
router.post('/', recentItemsController.trackRecent);

export default router;
