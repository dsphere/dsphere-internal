import express from 'express';
import * as quotationController from './quotation.controller.js';

const router = express.Router();

router.get('/', quotationController.listQuotations);
router.post('/', quotationController.createQuotation);
router.get('/:id/export', quotationController.exportQuotation);
router.get('/:id', quotationController.getQuotation);
router.put('/:id', quotationController.updateQuotation);

export default router;
