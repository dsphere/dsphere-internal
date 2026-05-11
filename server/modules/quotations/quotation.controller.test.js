import { jest } from '@jest/globals';

const mockQuotationService = {
  listQuotations: jest.fn(),
  createQuotation: jest.fn(),
  getQuotationById: jest.fn(),
  updateQuotation: jest.fn()
};
const mockExportService = {
  exportQuotationToPdf: jest.fn()
};

jest.unstable_mockModule('./quotation.service.js', () => mockQuotationService);
jest.unstable_mockModule('./quotationExport.service.js', () => mockExportService);

const ctrl = await import('./quotation.controller.js');

describe('quotation.controller', () => {
  let req, res;
  beforeEach(() => {
    jest.clearAllMocks();
    req = { params: {}, query: {}, body: {}, headers: {} };
    res = { json: jest.fn(), status: jest.fn().mockReturnThis(), send: jest.fn(), setHeader: jest.fn() };
  });

  it('listQuotations returns items and total', async () => {
    mockQuotationService.listQuotations.mockResolvedValue({ items: [], total: 0 });
    await ctrl.listQuotations(req, res);
    expect(res.json).toHaveBeenCalledWith({ items: [], total: 0 });
  });
  it('createQuotation returns 201', async () => {
    mockQuotationService.createQuotation.mockResolvedValue({ id: 1 });
    await ctrl.createQuotation(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: 1 });
  });
  it('createQuotation returns 404 when customer not found', async () => {
    mockQuotationService.createQuotation.mockRejectedValue(new Error('Customer not found'));
    await ctrl.createQuotation(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('getQuotation returns 404 when not found', async () => {
    mockQuotationService.getQuotationById.mockResolvedValue(null);
    req.params.id = '999';
    await ctrl.getQuotation(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('updateQuotation returns 404 when not found', async () => {
    mockQuotationService.updateQuotation.mockResolvedValue(null);
    req.params.id = '999';
    await ctrl.updateQuotation(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('exportQuotation returns 404 when not found', async () => {
    mockExportService.exportQuotationToPdf.mockResolvedValue(null);
    req.params.id = '999';
    req.query.format = 'pdf';
    await ctrl.exportQuotation(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('exportQuotation returns 400 for unsupported format', async () => {
    req.params.id = '1';
    req.query.format = 'excel';
    await ctrl.exportQuotation(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
