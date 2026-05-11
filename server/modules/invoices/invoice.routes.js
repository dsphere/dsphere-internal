// Invoice Routes
// Defines API endpoints for invoice management

import express from 'express';
import * as invoiceController from './invoice.controller.js';

const router = express.Router();

// Get all invoices for current user (with optional filters)
router.get('/', invoiceController.getInvoices);

// Get invoice statistics
router.get('/stats', invoiceController.getInvoiceStats);

// Get invoice preview (proxy)
router.get('/:id/preview', invoiceController.previewInvoice);

// Get a single invoice by ID
router.get('/:id', invoiceController.getInvoiceById);

// Create a new invoice
router.post('/', invoiceController.createInvoice);

// Update an invoice
router.put('/:id', invoiceController.updateInvoice);

// Batch delete invoices
router.post('/batch-delete', invoiceController.batchDeleteInvoices);

// Delete an invoice
router.delete('/:id', invoiceController.deleteInvoice);

export default router;
