import { jest } from '@jest/globals';

const mockInvoiceService = {
  getInvoices: jest.fn(),
  getInvoiceById: jest.fn(),
  getInvoiceByIdForPreview: jest.fn(),
  createInvoice: jest.fn(),
  updateInvoice: jest.fn(),
  deleteInvoice: jest.fn(),
  getInvoiceStats: jest.fn(),
  batchDeleteInvoices: jest.fn(),
};

const mockOSSClient = {
  getOSSClientForTenant: jest.fn()
};

jest.unstable_mockModule('./invoice.service.js', () => mockInvoiceService);
jest.unstable_mockModule('../../utils/ossClient.js', () => mockOSSClient);

const invoiceController = await import('./invoice.controller.js');

describe('Invoice Controller', () => {
  let req, res;

  beforeEach(() => {
    req = {
      headers: { 'x-user-id': '1' },
      query: {},
      params: {},
      body: {}
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      send: jest.fn()
    };
    jest.clearAllMocks();
  });

  describe('getInvoices', () => {
    it('should return invoices', async () => {
      const mockInvoices = [{ id: 1 }];
      mockInvoiceService.getInvoices.mockResolvedValue(mockInvoices);

      await invoiceController.getInvoices(req, res);

      expect(mockInvoiceService.getInvoices).toHaveBeenCalledWith(1, expect.any(Object), null);
      expect(res.json).toHaveBeenCalledWith(mockInvoices);
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.getInvoices(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should handle errors', async () => {
      mockInvoiceService.getInvoices.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.getInvoices(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch invoices' });
      consoleSpy.mockRestore();
    });

    it('should parse boolean query params', async () => {
      req.query.is_used = 'true';
      await invoiceController.getInvoices(req, res);
      expect(mockInvoiceService.getInvoices).toHaveBeenCalledWith(1, expect.objectContaining({ is_used: true }), null);
    });
  });

  describe('getInvoiceById', () => {
    it('should return invoice', async () => {
      req.params.id = '1';
      const mockInvoice = { id: 1 };
      mockInvoiceService.getInvoiceById.mockResolvedValue(mockInvoice);

      await invoiceController.getInvoiceById(req, res);

      expect(mockInvoiceService.getInvoiceById).toHaveBeenCalledWith(1, 1, null);
      expect(res.json).toHaveBeenCalledWith(mockInvoice);
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.getInvoiceById(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should return 404 if not found', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceById.mockResolvedValue(null);

      await invoiceController.getInvoiceById(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should handle errors', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceById.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.getInvoiceById(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('createInvoice', () => {
    it('should create invoice', async () => {
      req.body = { file_name: 'test.pdf' };
      const mockInvoice = { id: 1, file_name: 'test.pdf' };
      mockInvoiceService.createInvoice.mockResolvedValue(mockInvoice);

      await invoiceController.createInvoice(req, res);

      expect(mockInvoiceService.createInvoice).toHaveBeenCalledWith(expect.objectContaining({ user_id: 1, file_name: 'test.pdf' }), null);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(mockInvoice);
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.createInvoice(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should handle errors', async () => {
      mockInvoiceService.createInvoice.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.createInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('updateInvoice', () => {
    it('should update invoice', async () => {
      req.params.id = '1';
      req.body = { notes: 'updated' };
      const mockInvoice = { id: 1, notes: 'updated' };
      mockInvoiceService.updateInvoice.mockResolvedValue(mockInvoice);

      await invoiceController.updateInvoice(req, res);

      expect(mockInvoiceService.updateInvoice).toHaveBeenCalledWith(1, 1, { notes: 'updated' }, null);
      expect(res.json).toHaveBeenCalledWith(mockInvoice);
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.updateInvoice(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should return 404 if not found', async () => {
      req.params.id = '1';
      mockInvoiceService.updateInvoice.mockResolvedValue(null);

      await invoiceController.updateInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should handle errors', async () => {
      req.params.id = '1';
      mockInvoiceService.updateInvoice.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.updateInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('deleteInvoice', () => {
    it('should delete invoice', async () => {
      req.params.id = '1';
      mockInvoiceService.deleteInvoice.mockResolvedValue(true);

      await invoiceController.deleteInvoice(req, res);

      expect(mockInvoiceService.deleteInvoice).toHaveBeenCalledWith(1, 1, null);
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.deleteInvoice(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should return 404 if not found', async () => {
      req.params.id = '1';
      mockInvoiceService.deleteInvoice.mockResolvedValue(false);

      await invoiceController.deleteInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should handle used invoice error', async () => {
      req.params.id = '1';
      mockInvoiceService.deleteInvoice.mockRejectedValue(new Error('Cannot delete invoice'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.deleteInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      consoleSpy.mockRestore();
    });

    it('should handle generic errors', async () => {
      req.params.id = '1';
      mockInvoiceService.deleteInvoice.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.deleteInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('getInvoiceStats', () => {
    it('should return stats', async () => {
      const mockStats = { total: 10 };
      mockInvoiceService.getInvoiceStats.mockResolvedValue(mockStats);

      await invoiceController.getInvoiceStats(req, res);

      expect(mockInvoiceService.getInvoiceStats).toHaveBeenCalledWith(1, null);
      expect(res.json).toHaveBeenCalledWith(mockStats);
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.getInvoiceStats(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should handle errors', async () => {
      mockInvoiceService.getInvoiceStats.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.getInvoiceStats(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('batchDeleteInvoices', () => {
    it('should delete invoices', async () => {
      req.body = { ids: [1, 2] };
      mockInvoiceService.batchDeleteInvoices.mockResolvedValue({ count: 2 });

      await invoiceController.batchDeleteInvoices(req, res);

      expect(mockInvoiceService.batchDeleteInvoices).toHaveBeenCalledWith([1, 2], 1, null);
      expect(res.json).toHaveBeenCalledWith({ count: 2 });
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.batchDeleteInvoices(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should return 400 if ids not array', async () => {
      req.body = { ids: 'invalid' };
      await invoiceController.batchDeleteInvoices(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should handle errors', async () => {
      req.body = { ids: [1] };
      mockInvoiceService.batchDeleteInvoices.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.batchDeleteInvoices(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('previewInvoice', () => {
    let mockClient;

    beforeEach(() => {
      mockClient = {
        get: jest.fn()
      };
      mockOSSClient.getOSSClientForTenant.mockResolvedValue(mockClient);
      res.set = jest.fn();
    });

    it('should preview invoice from OSS', async () => {
      req.params.id = '1';
      const mockInvoice = { id: 1, file_path: 'invoices/test.pdf', file_name: 'test.pdf' };
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue(mockInvoice);
      mockClient.get.mockResolvedValue({ content: Buffer.from('pdf content') });

      await invoiceController.previewInvoice(req, res);

      expect(mockInvoiceService.getInvoiceByIdForPreview).toHaveBeenCalledWith(1, 1, null);
      expect(mockOSSClient.getOSSClientForTenant).toHaveBeenCalled();
      expect(mockClient.get).toHaveBeenCalledWith('invoices/test.pdf');
      expect(res.set).toHaveBeenCalledWith('Content-Type', 'application/pdf');
      expect(res.send).toHaveBeenCalledWith(Buffer.from('pdf content'));
    });

    it('should support auth via query param', async () => {
      req.headers['x-user-id'] = '';
      req.query.auth_user_id = '2';
      req.params.id = '1';
      const mockInvoice = { id: 1, file_path: 'invoices/test.jpg', file_name: 'test.jpg' };
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue(mockInvoice);
      mockClient.get.mockResolvedValue({ content: 'image content' });

      await invoiceController.previewInvoice(req, res);

      expect(mockInvoiceService.getInvoiceByIdForPreview).toHaveBeenCalledWith(1, 2, null);
      expect(res.set).toHaveBeenCalledWith('Content-Type', 'image/jpeg');
    });

    it('should return 401 if no userId', async () => {
      req.headers['x-user-id'] = '';
      await invoiceController.previewInvoice(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.send).toHaveBeenCalledWith('Unauthorized');
    });

    it('should return 404 if invoice not found', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue(null);

      await invoiceController.previewInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.send).toHaveBeenCalledWith('Invoice not found');
    });

    it('should return 404 if file path missing', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue({ id: 1, file_path: null });

      await invoiceController.previewInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.send).toHaveBeenCalledWith('File path missing');
    });

    it('should return 500 if OSS client fails', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue({ id: 1, file_path: 'test.pdf' });
      mockOSSClient.getOSSClientForTenant.mockResolvedValue(null);

      await invoiceController.previewInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.send).toHaveBeenCalledWith('Storage configuration error');
    });

    it('should return 404 if OSS fetch fails', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue({ id: 1, file_path: 'test.pdf' });
      mockClient.get.mockRejectedValue(new Error('OSS Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.previewInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.send).toHaveBeenCalledWith('File not found in storage');
      consoleSpy.mockRestore();
    });

    it('should handle generic errors', async () => {
      req.params.id = '1';
      mockInvoiceService.getInvoiceByIdForPreview.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await invoiceController.previewInvoice(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.send).toHaveBeenCalledWith('Failed to preview invoice');
      consoleSpy.mockRestore();
    });

    it('should handle various mime types', async () => {
        req.params.id = '1';
        mockClient.get.mockResolvedValue({ content: 'content' });

        const testMime = async (ext, mime) => {
            mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue({ id: 1, file_path: `test.${ext}`, file_name: `test.${ext}` });
            await invoiceController.previewInvoice(req, res);
            expect(res.set).toHaveBeenCalledWith('Content-Type', mime);
        };

        await testMime('png', 'image/png');
        await testMime('gif', 'image/gif');
        await testMime('webp', 'image/webp');
        await testMime('txt', 'application/octet-stream');
    });
    it('should handle missing file_name', async () => {
      req.params.id = '1';
      const mockInvoice = { id: 1, file_path: 'invoices/test.jpg', file_name: null };
      mockInvoiceService.getInvoiceByIdForPreview.mockResolvedValue(mockInvoice);
      mockClient.get.mockResolvedValue({ content: 'content' });

      await invoiceController.previewInvoice(req, res);

      expect(res.set).toHaveBeenCalledWith('Content-Type', 'image/jpeg');
      expect(res.set).toHaveBeenCalledWith('Content-Disposition', 'inline; filename="invoice.jpg"');
    });
  });
});
