import express from 'express';
import * as ticketController from './ticket.controller.js';

const router = express.Router();

router.get('/ticket/:ticketId', ticketController.getComments);
router.post('/', ticketController.createComment);
router.put('/:id', ticketController.updateComment);
router.delete('/:id', ticketController.deleteComment);

export default router;
