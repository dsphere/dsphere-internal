
import { jest } from '@jest/globals';

// Mock dependencies BEFORE importing the controller
jest.unstable_mockModule('./quote.service.js', () => ({
  getAllQuotes: jest.fn(),
  createQuote: jest.fn(),
  updateQuote: jest.fn(),
  deleteQuote: jest.fn(),
  getQuoteById: jest.fn(),
  getSystemSettings: jest.fn(),
  getOneTimeRules: jest.fn(),
}));

jest.unstable_mockModule('../sales_finance/salesFinance.acl.js', () => ({
  canAccessFinancialCustomer: jest.fn()
}));

jest.unstable_mockModule('pdfkit', () => {
  return {
    default: jest.fn().mockImplementation(() => ({
      pipe: jest.fn(),
      font: jest.fn().mockReturnThis(),
      fontSize: jest.fn().mockReturnThis(),
      text: jest.fn().mockReturnThis(),
      image: jest.fn().mockReturnThis(),
      rect: jest.fn().mockReturnThis(),
      fill: jest.fn().mockReturnThis(),
      fillColor: jest.fn().mockReturnThis(),
      moveTo: jest.fn().mockReturnThis(),
      lineTo: jest.fn().mockReturnThis(),
      strokeColor: jest.fn().mockReturnThis(),
      stroke: jest.fn().mockReturnThis(),
      end: jest.fn(),
    })),
  };
});

jest.unstable_mockModule('fs', () => ({
  default: {
    existsSync: jest.fn(),
  },
}));

// Mock global fetch
global.fetch = jest.fn();

// Dynamic imports
const quoteService = await import('./quote.service.js');
const salesFinanceAcl = await import('../sales_finance/salesFinance.acl.js');
const quoteController = await import('./quote.controller.js');

describe('Quote Controller', () => {
  let req, res;

  beforeEach(() => {
    req = {
      params: {},
      body: {},
      headers: {},
      auth: { pageAccess: [] },
    };
    res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn(),
      headersSent: false,
    };
    jest.clearAllMocks();
  });

  describe('getAllQuotes', () => {
    it('should return all quotes', async () => {
      const mockQuotes = [{ id: 1, title: 'Test Quote' }];
      quoteService.getAllQuotes.mockResolvedValue(mockQuotes);
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await quoteController.getAllQuotes(req, res);

      expect(quoteService.getAllQuotes).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockQuotes);
    });

    it('should handle errors', async () => {
      quoteService.getAllQuotes.mockRejectedValue(new Error('Test Error'));
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await quoteController.getAllQuotes(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch quotes' });
    });

    it('should return 403 for unauthorized customer scoped access', async () => {
      req.params.customerId = '123';
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(false);

      await quoteController.getAllQuotes(req, res);

      expect(quoteService.getAllQuotes).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });
  });

  describe('createQuote', () => {
    it('should create a quote', async () => {
      const mockQuote = { id: 1, title: 'New Quote' };
      quoteService.createQuote.mockResolvedValue(mockQuote);
      req.body = { title: 'New Quote', customerId: '10' };
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await quoteController.createQuote(req, res);

      expect(salesFinanceAcl.canAccessFinancialCustomer).toHaveBeenCalledWith({
        userRole: undefined,
        userName: 'System',
        customerId: '10',
        isFullAccess: false
      });
      expect(quoteService.createQuote).toHaveBeenCalledWith(req.body, 'System');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(mockQuote);
    });

    it('should return 403 when create customer access is denied', async () => {
      req.body = { title: 'New Quote', customerId: '10' };
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(false);

      await quoteController.createQuote(req, res);

      expect(quoteService.createQuote).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });

    it('should handle errors', async () => {
      quoteService.createQuote.mockRejectedValue(new Error('Test Error'));

      await quoteController.createQuote(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create quote' });
    });
  });

  describe('updateQuote', () => {
    it('should update a quote', async () => {
      const mockQuote = { id: 1, title: 'Updated Quote' };
      quoteService.updateQuote.mockResolvedValue(mockQuote);
      req.params.id = 1;
      req.body = { title: 'Updated Quote', customerId: '10' };
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await quoteController.updateQuote(req, res);

      expect(salesFinanceAcl.canAccessFinancialCustomer).toHaveBeenCalledWith({
        userRole: undefined,
        userName: 'System',
        customerId: '10',
        isFullAccess: false
      });
      expect(quoteService.updateQuote).toHaveBeenCalledWith(1, req.body, 'System', undefined, false);
      expect(res.json).toHaveBeenCalledWith(mockQuote);
    });

    it('should return 403 when update customer access is denied', async () => {
      req.params.id = 1;
      req.body = { customerId: '10' };
      salesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(false);

      await quoteController.updateQuote(req, res);

      expect(quoteService.updateQuote).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });

    it('should handle errors', async () => {
      quoteService.updateQuote.mockRejectedValue(new Error('Test Error'));

      await quoteController.updateQuote(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update quote' });
    });

    it('should map Unauthorized to 403', async () => {
      quoteService.updateQuote.mockRejectedValue(new Error('Unauthorized'));

      await quoteController.updateQuote(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });
  });

  describe('deleteQuote', () => {
    it('should delete a quote', async () => {
      quoteService.deleteQuote.mockResolvedValue();
      req.params.id = 1;

      await quoteController.deleteQuote(req, res);

      expect(quoteService.deleteQuote).toHaveBeenCalledWith(1, 'System', undefined, false);
      expect(res.json).toHaveBeenCalledWith({ message: 'Quote deleted successfully' });
    });

    it('should handle linked order error', async () => {
      quoteService.deleteQuote.mockRejectedValue(new Error('Cannot delete quote that is linked to an order'));

      await quoteController.deleteQuote(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Cannot delete quote that is linked to an order' });
    });

    it('should handle other errors', async () => {
      quoteService.deleteQuote.mockRejectedValue(new Error('Test Error'));

      await quoteController.deleteQuote(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete quote' });
    });

    it('should map Unauthorized to 403', async () => {
      quoteService.deleteQuote.mockRejectedValue(new Error('Unauthorized'));

      await quoteController.deleteQuote(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });
  });

  describe('generateQuotePdf', () => {
    const mockQuote = {
      id: 1,
      quoteNumber: 'Q123',
      customerName: 'Test Customer',
      payMode: 'OneTime',
      deploymentType: 'Cloud',
      unitCategory: 'License',
      totalAmount: 1000,
      items: [
        { description: 'Item 1', quantity: 1, unitPrice: 100, amount: 100 },
      ],
      upgradeUnitPrice: 50,
      issueDate: '2023-01-01',
      validUntil: '2023-02-01',
    };

    const mockSettings = {
      company_name: 'Test Company',
      company_address: '123 Test St',
      company_email: 'test@test.com',
      company_phone: '123-456-7890',
      company_logo: 'http://example.com/logo.png',
    };

    const mockRules = {
      firstYearMultiplier: 1,
      secondYearMaintenance: 20,
    };

    beforeEach(() => {
        quoteService.getQuoteById.mockResolvedValue(mockQuote);
        quoteService.getSystemSettings.mockResolvedValue(mockSettings);
        quoteService.getOneTimeRules.mockResolvedValue(mockRules);
    });

    it('should generate PDF successfully', async () => {
      req.params.id = 1;
      
      // Mock fetch response for logo
      global.fetch.mockResolvedValue({
        ok: true,
        arrayBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-image')),
      });

      await quoteController.generateQuotePdf(req, res);

      expect(quoteService.getQuoteById).toHaveBeenCalledWith(1, undefined, 'System', false);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    });

    it('should handle quote not found', async () => {
      quoteService.getQuoteById.mockResolvedValue(null);
      req.params.id = 999;

      await quoteController.generateQuotePdf(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Quote not found' });
    });

    it('should handle errors during generation', async () => {
        quoteService.getQuoteById.mockRejectedValue(new Error('Generation Error'));
        
        await quoteController.generateQuotePdf(req, res);
        
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Failed to generate PDF' }));
    });

    it('should map unauthorized pdf access to 403', async () => {
      quoteService.getQuoteById.mockRejectedValue(new Error('Unauthorized'));

      await quoteController.generateQuotePdf(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });
    
    it('should use custom font if exists', async () => {
      // Mock fs.existsSync to return true for font check
      const fs = await import('fs');
      fs.default.existsSync.mockReturnValue(true);

      await quoteController.generateQuotePdf(req, res);
      
      // Should verify it tries to load custom font, but since doc is mocked, we can check if fs.existsSync was called
      expect(fs.default.existsSync).toHaveBeenCalled();
    });

    it('should handle font loading error', async () => {
      // Mock fs.existsSync to throw
      const fs = await import('fs');
      fs.default.existsSync.mockImplementation(() => {
        throw new Error('Font access denied');
      });

      await quoteController.generateQuotePdf(req, res);
      
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    });

    it('should handle logo fetch failure', async () => {
         // Mock fetch failure
        global.fetch.mockRejectedValue(new Error('Network error'));
        
        await quoteController.generateQuotePdf(req, res);
        
        // Should still proceed to generate PDF (just without logo)
        expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    });

    it('should handle default settings and fallback values', async () => {
      // Mock settings with missing values to trigger defaults
      quoteService.getSystemSettings.mockResolvedValue({});
      
      // Mock quote with values that trigger fallbacks or alternate branches
      quoteService.getQuoteById.mockResolvedValue({
        ...mockQuote,
        payMode: 'Subscription', // Not OneTime
        quoteNumber: null, // Trigger sanitize fallback
        customerName: undefined, // Trigger sanitize fallback
        unitCategory: undefined, // Skip unit category branch
        upgradeUnitPrice: 0, // Skip upgrade unit price branch
      });

      await quoteController.generateQuotePdf(req, res);
      
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    });
    
    it('should include company website if present', async () => {
      quoteService.getSystemSettings.mockResolvedValue({
        ...mockSettings,
        company_website: 'www.example.com'
      });
      
      await quoteController.generateQuotePdf(req, res);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    });
  });
});
