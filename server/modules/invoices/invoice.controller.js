/**
 * Invoice Controller
 * Handles HTTP requests for invoice management
 *
 * REST API routes:
 *   router.get('/invoices', getInvoices)
 *   router.get('/invoices/stats', getInvoiceStats)
 *   router.get('/invoices/:id', getInvoiceById)
 *   router.post('/invoices', createInvoice)
 *   router.put('/invoices/:id', updateInvoice)
 *   router.delete('/invoices/:id', deleteInvoice)
 *   router.post('/invoices/batch-delete', batchDeleteInvoices)
 *   router.get('/invoices/:id/preview', previewInvoice)
 */
import * as invoiceService from './invoice.service.js';
import { getOSSClientForTenant } from '../../utils/ossClient.js';

const reqTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Get all invoices for the current user
 */
export async function getInvoices(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const filters = {
            is_used: req.query.is_used !== undefined ? req.query.is_used === 'true' : undefined,
            category: req.query.category,
            date_from: req.query.date_from,
            date_to: req.query.date_to
        };

        const invoices = await invoiceService.getInvoices(userId, filters, tenantId);
        res.json(invoices);
    } catch (error) {
        console.error('[Invoice Controller] Error fetching invoices:', error);
        res.status(500).json({ error: 'Failed to fetch invoices' });
    }
}

/**
 * Get a single invoice by ID
 */
export async function getInvoiceById(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const id = parseInt(req.params.id);
        const invoice = await invoiceService.getInvoiceById(id, userId, tenantId);

        if (!invoice) {
            return res.status(404).json({ error: 'Invoice not found' });
        }

        res.json(invoice);
    } catch (error) {
        console.error('[Invoice Controller] Error fetching invoice:', error);
        res.status(500).json({ error: 'Failed to fetch invoice' });
    }
}

/**
 * Create a new invoice
 */
export async function createInvoice(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const invoiceData = {
            user_id: userId,
            file_name: req.body.file_name,
            file_path: req.body.file_path,
            file_url: req.body.file_url,
            file_type: req.body.file_type,
            file_size: req.body.file_size,
            md5: req.body.md5,
            amount: req.body.amount,
            invoice_date: req.body.invoice_date,
            invoice_number: req.body.invoice_number,
            seller: req.body.seller,
            invoice_type: req.body.invoice_type,
            city: req.body.city,
            category: req.body.category,
            subcategory: req.body.subcategory,
            parse_failed: req.body.parse_failed || false,
            notes: req.body.notes
        };

        const invoice = await invoiceService.createInvoice(invoiceData, tenantId);
        res.status(201).json(invoice);
    } catch (error) {
        const errorMessage = String(error?.message || '');
        if (errorMessage.toLowerCase().includes('duplicate invoice')) {
            return res.status(400).json({ error: error.message });
        }
        console.error('[Invoice Controller] Error creating invoice:', error);
        res.status(500).json({ error: 'Failed to create invoice' });
    }
}

/**
 * Update an invoice
 */
export async function updateInvoice(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const id = parseInt(req.params.id);
        const updates = {
            notes: req.body.notes,
            category: req.body.category,
            amount: req.body.amount,
            invoice_date: req.body.invoice_date,
            invoice_number: req.body.invoice_number,
            seller: req.body.seller,
            invoice_type: req.body.invoice_type,
            city: req.body.city,
            parse_failed: req.body.parse_failed,
            subcategory: req.body.subcategory,
            is_used: req.body.is_used,
            expense_claim_id: req.body.expense_claim_id
        };

        Object.keys(updates).forEach(key => updates[key] === undefined && delete updates[key]);

        const invoice = await invoiceService.updateInvoice(id, userId, updates, tenantId);

        if (!invoice) {
            return res.status(404).json({ error: 'Invoice not found' });
        }

        res.json(invoice);
    } catch (error) {
        const errorMessage = String(error?.message || '');
        if (errorMessage.toLowerCase().includes('duplicate invoice')) {
            return res.status(400).json({ error: error.message });
        }
        console.error('[Invoice Controller] Error updating invoice:', error);
        res.status(500).json({ error: 'Failed to update invoice' });
    }
}

/**
 * Delete an invoice
 */
export async function deleteInvoice(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const id = parseInt(req.params.id);
        const deleted = await invoiceService.deleteInvoice(id, userId, tenantId);

        if (!deleted) {
            return res.status(404).json({ error: 'Invoice not found' });
        }

        res.status(204).send();
    } catch (error) {
        console.error('[Invoice Controller] Error deleting invoice:', error);
        if (error.message.includes('Cannot delete invoice')) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to delete invoice' });
    }
}

/**
 * Get invoice statistics
 */
export async function getInvoiceStats(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const stats = await invoiceService.getInvoiceStats(userId, tenantId);
        res.json(stats);
    } catch (error) {
        console.error('[Invoice Controller] Error fetching invoice stats:', error);
        res.status(500).json({ error: 'Failed to fetch invoice statistics' });
    }
}

/**
 * Batch delete invoices
 */
export async function batchDeleteInvoices(req, res) {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!tenantId) {
            return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        }

        const { ids } = req.body;
        if (!Array.isArray(ids)) {
            return res.status(400).json({ error: 'Invalid input: ids must be an array' });
        }

        const result = await invoiceService.batchDeleteInvoices(ids, userId, tenantId);
        res.json(result);
    } catch (error) {
        console.error('[Invoice Controller] Error batch deleting invoices:', error);
        res.status(500).json({ error: 'Failed to delete invoices' });
    }
}

/**
 * Preview invoice file proxying from OSS
 */
export async function previewInvoice(req, res) {
    try {
        let userId = parseInt(req.headers['x-user-id']);
        const tenantId = reqTenantId(req);

        if (!userId && req.query.auth_user_id) {
            userId = parseInt(req.query.auth_user_id);
        }

        if (!userId) return res.status(401).send('Unauthorized');
        if (!tenantId) return res.status(401).send('Unauthorized: tenant_id required');

        const id = parseInt(req.params.id);
        const invoice = await invoiceService.getInvoiceByIdForPreview(id, userId, tenantId);

        if (!invoice) return res.status(404).send('Invoice not found');
        if (!invoice.file_path) return res.status(404).send('File path missing');

        const client = await getOSSClientForTenant(tenantId);
        if (!client) return res.status(500).send('Storage configuration error');

        console.log(`[InvoicePreview] Fetching from OSS: ${invoice.file_path}`);

        try {
            const ext = (invoice.file_name || invoice.file_path || '').split('.').pop()?.toLowerCase();
            let mimeType = 'application/octet-stream';
            if (ext === 'pdf') mimeType = 'application/pdf';
            else if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
            else if (ext === 'png') mimeType = 'image/png';
            else if (ext === 'gif') mimeType = 'image/gif';
            else if (ext === 'webp') mimeType = 'image/webp';

            const result = await client.get(invoice.file_path);
            res.set('Content-Type', mimeType);
            res.set('Content-Disposition', `inline; filename="${encodeURIComponent(invoice.file_name || `invoice.${ext || 'bin'}`)}"`);
            res.send(result.content);
        } catch (ossError) {
            console.error('[InvoicePreview] OSS fetch failed:', ossError);
            res.status(404).send('File not found in storage');
        }
    } catch (error) {
        console.error('[InvoicePreview] Error:', error);
        res.status(500).send('Failed to preview invoice');
    }
}
