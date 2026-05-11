import express from 'express';
import * as ticketController from './ticket.controller.js';

const router = express.Router();

router.get('/ticket/:ticketId', ticketController.getAttachments);
router.post('/', ticketController.createAttachment);
router.delete('/:id', ticketController.deleteAttachment);

export default router;
