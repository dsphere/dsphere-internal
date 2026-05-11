import express from 'express';
import * as pushController from './push.controller.js';

const router = express.Router();

/**
 * POST /api/push/register
 * Register a device push token for the current user
 * Body: { deviceId, pushToken, platform, appVersion? }
 */
router.post('/register', pushController.registerToken);

/**
 * DELETE /api/push/register
 * Unregister a device push token
 * Body: { deviceId }
 */
router.delete('/register', pushController.unregisterToken);

/**
 * GET /api/push/tokens
 * Get all registered tokens for the current user (for debugging)
 */
router.get('/tokens', pushController.getTokens);

export default router;
