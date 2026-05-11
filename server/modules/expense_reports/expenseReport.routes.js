import express from 'express';
import * as expenseReportController from './expenseReport.controller.js';

const router = express.Router();

router.get('/', expenseReportController.getReports);
router.get('/:id/pdf', expenseReportController.generateReportPdf);
router.get('/:id/invoices', expenseReportController.getReportInvoices);
router.get('/:id/approval-actors', expenseReportController.getReportApprovalActors);
router.get('/:id/bank-account', expenseReportController.getReportBankAccount);
router.post('/', expenseReportController.createReport);
router.put('/:id', expenseReportController.updateReport);
router.post('/:id/withdraw', expenseReportController.withdrawReport);
router.post('/:id/submit', expenseReportController.submitReport);
router.post('/:id/approve', expenseReportController.approveReport);
router.post('/:id/reject', expenseReportController.rejectReport);
router.delete('/:id', expenseReportController.deleteReport);

export default router;
