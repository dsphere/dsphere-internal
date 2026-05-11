import express from 'express';
import * as teamController from './team.controller.js';

const router = express.Router();

router.get('/', teamController.getTeams);
router.post('/', teamController.createTeam);
router.put('/:id', teamController.updateTeam);
router.delete('/:id', teamController.deleteTeam);

export default router;
