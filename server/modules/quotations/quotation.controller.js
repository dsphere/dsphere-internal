import * as quotationService from './quotation.service.js';
import * as quotationExportService from './quotationExport.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const listQuotations = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const filters = {
      customerId: req.query.customerId,
      deliveryModeId: req.query.deliveryModeId,
      status: req.query.status
    };
    const pagination = { page: req.query.page, pageSize: req.query.pageSize };
    const { items, total } = await quotationService.listQuotations(filters, pagination, tenantId);
    res.json({ items, total });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to list quotations' });
  }
};

export const createQuotation = async (req, res) => {
  try {
    const createdBy = req.headers['x-user-id'] ? parseInt(req.headers['x-user-id'], 10) : null;
    const tenantId = getTenantId(req);
    const result = await quotationService.createQuotation(req.body, createdBy, tenantId);
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    if (error.message === 'Customer not found' || error.message === 'Template not found') {
      return res.status(404).json({ error: error.message });
    }
    if (error.message === 'Template does not belong to this delivery mode') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to create quotation' });
  }
};

export const getQuotation = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = getTenantId(req);
    const result = await quotationService.getQuotationById(id, tenantId);
    if (!result) return res.status(404).json({ error: 'Quotation not found' });
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to get quotation' });
  }
};

export const updateQuotation = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = getTenantId(req);
    const result = await quotationService.updateQuotation(id, req.body, tenantId);
    if (!result) return res.status(404).json({ error: 'Quotation not found' });
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update quotation' });
  }
};

export const exportQuotation = async (req, res) => {
  const { id } = req.params;
  const format = (req.query.format || 'pdf').toLowerCase();
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      return res.status(403).json({ error: 'Tenant context is required' });
    }
    if (format === 'pdf') {
      const result = await quotationExportService.exportQuotationToPdf(id, tenantId);
      if (!result) return res.status(404).json({ error: 'Quotation not found' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.send(result.buffer);
    } else {
      res.status(400).json({ error: 'Unsupported format. Use format=pdf' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to export quotation' });
  }
};
