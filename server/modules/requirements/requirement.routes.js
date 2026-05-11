import express from 'express';
import requirementController from './requirement.controller.js';

const router = express.Router();

// Get all requirements (with optional filters)
router.get('/', (req, res) => requirementController.getRequirements(req, res));
router.get('/customer/:customerId', (req, res) => requirementController.getRequirements(req, res));

// Get a single requirement by ID
router.get('/:id', (req, res) => requirementController.getRequirementById(req, res));

// Create a new requirement
router.post('/', (req, res) => requirementController.createRequirement(req, res));

// Update an existing requirement
router.put('/:id', (req, res) => requirementController.updateRequirement(req, res));

// Delete a requirement
router.delete('/:id', (req, res) => requirementController.deleteRequirement(req, res));

export default router;
