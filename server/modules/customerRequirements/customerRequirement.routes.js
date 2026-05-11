import express from 'express';
import * as customerRequirementController from './customerRequirement.controller.js';

const router = express.Router();

router.get('/', customerRequirementController.getAllRequirements);
router.get('/:id', customerRequirementController.getRequirementById);
router.post('/', customerRequirementController.createRequirement);
router.put('/:id', customerRequirementController.updateRequirement);
router.delete('/:id', customerRequirementController.deleteRequirement);

export default router;
