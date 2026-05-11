import express from 'express';
import * as traceabilityController from './traceability.controller.js';

const router = express.Router();

router.get('/:entityType/:entityId', traceabilityController.getTrace);

export default router;
