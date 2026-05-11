import { Router } from 'express';
import * as crewDutyController from './crewDuty.controller.js';

const router = Router();

router.get('/', crewDutyController.getCrewDuty);
router.post('/', crewDutyController.createCrewDuty);
router.post('/batch', crewDutyController.batchCreateCrewDuty);
router.delete('/:id', crewDutyController.deleteCrewDuty);

export default router;
