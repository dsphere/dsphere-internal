import express from 'express';
import * as brainstormController from './brainstorm.controller.js';

const router = express.Router();

router.get('/', brainstormController.getIdeas);
router.post('/', brainstormController.createIdea);
router.put('/:id', brainstormController.updateIdea);
router.post('/:id/vote', brainstormController.voteIdea);
router.delete('/:id', brainstormController.deleteIdea);

export default router;
