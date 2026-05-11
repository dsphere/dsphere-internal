import express from 'express';
import * as ticketRequirementController from './ticketRequirement.controller.js';

const router = express.Router();

router.get('/ticket/:ticketId', ticketRequirementController.getTicketRequirements);
router.post('/', ticketRequirementController.createTicketRequirement);
router.put('/:id', ticketRequirementController.updateTicketRequirement);
router.delete('/:id', ticketRequirementController.deleteTicketRequirement);

export default router;
