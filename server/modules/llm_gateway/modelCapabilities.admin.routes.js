/**
 * Model Capabilities Admin Routes
 *
 * Admin API routes for managing model capability configurations.
 * These are global (system-wide) settings.
 */

import express from 'express';
import modelCapabilitiesAdminController from './modelCapabilities.admin.controller.js';

const router = express.Router();

// List all model capabilities
router.get('/', modelCapabilitiesAdminController.listAll);

// List by provider
router.get('/:provider', modelCapabilitiesAdminController.listByProvider);

// Check effective capabilities (DB + hardcoded fallback)
router.get('/check/:provider/:modelName', modelCapabilitiesAdminController.checkEffective);

// Create or update model capabilities
router.post('/', modelCapabilitiesAdminController.upsert);

// Delete model capabilities (reverts to hardcoded defaults)
router.delete('/:provider/:modelName', modelCapabilitiesAdminController.remove);

// Invalidate cache (admin debugging)
router.post('/invalidate-cache', modelCapabilitiesAdminController.invalidateCacheHandler);

export default router;
