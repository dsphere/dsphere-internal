import express from 'express';
import * as savedViewsController from './savedViews.controller.js';

const router = express.Router();

router.get('/', savedViewsController.getViews);
router.put('/', savedViewsController.updateViews);

export default router;
