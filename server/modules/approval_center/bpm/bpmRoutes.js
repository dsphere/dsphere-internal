/**
 * BPM API Routes
 * 
 * Routes for BPM definition management, validation, deployment, and simulation.
 * Mount under /api/approval-center/bpm
 */

import { Router } from 'express';
import * as bpmController from './bpmController.js';
import { bpmSecurityMiddleware } from './bpmSecurity.js';

const router = Router();

// Apply BPM security middleware to all routes
router.use(bpmSecurityMiddleware());

// ============================================================
// Definition Management
// ============================================================

// List definitions
router.get('/definitions', bpmController.listDefinitions);

// Get definition by ID
router.get('/definitions/:id', bpmController.getDefinition);

// Get definition by flow key
router.get('/definitions/by-flow-key/:flowKey', bpmController.getDefinitionByFlowKey);

// Create definition
router.post('/definitions', bpmController.createDefinition);

// Update definition
router.put('/definitions/:id', bpmController.updateDefinition);

// Delete definition
router.delete('/definitions/:id', bpmController.deleteDefinition);

// ============================================================
// Version Management
// ============================================================

// List versions for a definition
router.get('/definitions/:id/versions', bpmController.listVersions);

// Create new version
router.post('/definitions/:id/versions', bpmController.createVersion);

// Publish (deploy) a version
router.post('/versions/:versionId/publish', bpmController.publishVersion);

// Get active version for flow key
router.get('/active/:flowKey', bpmController.getActiveVersion);

// Compare two versions
router.get('/versions/compare', bpmController.compareVersions);

// ============================================================
// Validation and Simulation
// ============================================================

// Validate graph without saving
router.post('/validate', bpmController.validateGraph);

// Simulate execution path
router.post('/simulate', bpmController.simulate);

// ============================================================
// Instance Execution Status
// ============================================================

// Get execution status for an instance
router.get('/instances/:instanceId/execution-status', bpmController.getExecutionStatus);

// Get pending timers for an instance
router.get('/instances/:instanceId/timers', bpmController.getInstanceTimers);

export default router;
