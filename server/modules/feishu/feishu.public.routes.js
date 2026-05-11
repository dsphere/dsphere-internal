/**
 * Feishu endpoints that must stay unauthenticated (external callbacks / Feishu app context).
 * All other /api/feishu/* routes live in feishu.routes.js behind requireAuthenticatedActor + FEISHU.
 */

import express from 'express';
import * as feishuController from './feishu.controller.js';

const router = express.Router();

router.post('/callback', express.text({ type: '*/*' }), feishuController.feishuCallback);

/** Feishu mini-app calls via APP_URL — no logged-in user session */
router.get('/group-binding', feishuController.getGroupBinding);

export default router;
