import { jest } from '@jest/globals';

// Mock Prisma
const txInvoicesUpdateMany = jest.fn().mockResolvedValue({});
const txExpenseDelete = jest.fn().mockResolvedValue({});

const mockPrisma = {
  expense_claims: {
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findUnique: jest.fn()
  },
  $transaction: jest.fn(async (fn) => {
    // Provide tx object with needed models
    const tx = {
      invoices: {
        updateMany: txInvoicesUpdateMany
      },
      expense_claims: {
        delete: txExpenseDelete
      }
    };
    return fn(tx);
  }),
  $queryRaw: jest.fn(),
  $queryRawUnsafe: jest.fn(),
  $executeRawUnsafe: jest.fn().mockResolvedValue({}),
  expense_categories: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    delete: jest.fn()
  },
  expense_limits: {
    findMany: jest.fn(),
    upsert: jest.fn()
  }
};

// Mock audit service
const mockAuditService = {
  logAction: jest.fn()
};
const mockAiModelHelper = {
  getInvoiceParsingModel: jest.fn(),
  callAiModelForJson: jest.fn()
};
const mockWalletBilling = {
  settlePlatformAiUsageIfNeeded: jest.fn(),
};

// Mock modules
jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma
}));

jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: mockAuditService.logAction
}));
jest.unstable_mockModule('../../utils/aiModelHelper.js', () => mockAiModelHelper);
jest.unstable_mockModule('../wallet/walletBilling.service.js', () => mockWalletBilling);

// Import service after mocking
const expenseService = await import('./expense.service.js');

describe('Expense Service', () => {
  const tenantId = 'tenant-1';
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Claims', () => {
    describe('getClaims', () => {
      it('should return mapped claims', async () => {
        const mockClaims = [
          {
            id: 1,
            user_id: 10,
            users: { name: 'User 1' },
            amount: '100.00',
            currency: 'USD',
            category: 'Food',
            status: 'Pending',
            created_at: new Date()
          }
        ];

        mockPrisma.expense_claims.findMany.mockResolvedValue(mockClaims);
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
        mockPrisma.expense_claims.count.mockResolvedValue(1);

        const result = await expenseService.getClaims('10', 'LoggedInUser', undefined, {}, tenantId);

        expect(mockPrisma.expense_claims.findMany).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ user_id: 10, report_id: null, id: { in: [1] } })
        }));
        expect(result.data[0]).toMatchObject({
          id: 1,
          userId: 10,
          userName: 'User 1',
          amount: '100.00'
        });
        expect(result.pagination).toMatchObject({ page: 1, limit: 20 });
      });

      it('should return mapped claims with report status', async () => {
        const mockClaims = [
          {
            id: 2,
            user_id: 10,
            amount: '200.00',
            expense_reports: { status: 'Approved' }
          }
        ];
        mockPrisma.expense_claims.findMany.mockResolvedValue(mockClaims);
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 2 }]);
        mockPrisma.expense_claims.count.mockResolvedValue(1);
        const result = await expenseService.getClaims('10', 'LoggedInUser', undefined, {}, tenantId);
        expect(result.data[0].reportStatus).toBe('Approved');
      });

      it('should return all claims for Admin', async () => {
        mockPrisma.expense_claims.findMany.mockResolvedValue([]);
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }, { id: 2 }]);
        mockPrisma.expense_claims.count.mockResolvedValue(0);

        await expenseService.getClaims('10', 'Admin', undefined, {}, tenantId);

        expect(mockPrisma.expense_claims.findMany).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ report_id: null, user_id: 10, id: { in: [1, 2] } })
        }));
      });

      it('should filter by status', async () => {
        mockPrisma.expense_claims.findMany.mockResolvedValue([]);
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
        mockPrisma.expense_claims.count.mockResolvedValue(0);

        await expenseService.getClaims('10', 'LoggedInUser', 'Approved', {}, tenantId);

        expect(mockPrisma.expense_claims.findMany).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ user_id: 10, status: 'Approved', report_id: null })
        }));
      });
    });

    describe('createClaim', () => {
      it('should create a claim', async () => {
        const mockData = {
          userId: '10',
          amount: '50.00',
          currency: 'USD',
          date: '2023-01-01',
          category: 'Transport'
        };
        const mockCreatedClaim = {
          id: 1,
          ...mockData,
          user_id: 10,
          status: 'Pending'
        };

        mockPrisma.expense_claims.create.mockResolvedValue(mockCreatedClaim);

        const result = await expenseService.createClaim(mockData, 'tenant-1');

        expect(mockPrisma.expense_claims.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            user_id: 10,
            amount: '50.00',
            status: 'Pending'
          })
        });
        expect(mockAuditService.logAction).toHaveBeenCalled();
        expect(result).toMatchObject({
          id: 1,
          status: 'Pending'
        });
      });

      it('should throw if duplicate MD5 found', async () => {
        const mockData = {
          userId: '10',
          amount: '50.00',
          date: '2023-01-01',
          category: 'Food',
          attachments: [{ name: 'dup.pdf', md5: 'abc123md5' }]
        };
        
        // Mock queryRaw to return a candidate with same MD5
        mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
          { id: 99, attachments: JSON.stringify([{ md5: 'abc123md5' }]) }
        ]);

        await expect(expenseService.createClaim(mockData, 'tenant-1'))
          .rejects.toThrow('Invoice file "dup.pdf" has already been used in another claim');
      });

      it('should throw if duplicate invoice number found', async () => {
        const mockData = {
          userId: '10',
          amount: '50.00',
          date: '2023-01-01',
          category: 'Food',
          attachments: [{ name: 'inv.pdf', invoiceNumber: 'INV-100' }]
        };
        
        // Only one queryRaw call expected (Invoice Number check) because md5 is missing
        mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
          { id: 99, attachments: [{ invoiceNumber: 'INV-100' }] }
        ]);

        await expect(expenseService.createClaim(mockData, 'tenant-1'))
          .rejects.toThrow('Invoice INV-100 has already been used in another claim');
      });

      it('should throw if duplicate MD5 found (object attachments)', async () => {
        const mockData = {
          userId: '10',
          amount: '50.00',
          date: '2023-01-01',
          category: 'Food',
          attachments: [{ name: 'dup.pdf', md5: 'abc123md5' }]
        };
        
        // Mock queryRaw to return a candidate with same MD5 as OBJECT
        mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
          { id: 99, attachments: [{ md5: 'abc123md5' }] }
        ]);

        await expect(expenseService.createClaim(mockData, 'tenant-1'))
          .rejects.toThrow('Invoice file "dup.pdf" has already been used in another claim');
      });

      it('should throw if duplicate invoice number found (string attachments)', async () => {
        const mockData = {
          userId: '10',
          amount: '50.00',
          date: '2023-01-01',
          category: 'Food',
          attachments: [{ name: 'inv.pdf', invoiceNumber: 'INV-100' }]
        };
        
        // Mock queryRaw to return a candidate with same Invoice Number as STRING
        mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
          { id: 99, attachments: JSON.stringify([{ invoiceNumber: 'INV-100' }]) }
        ]);

        await expect(expenseService.createClaim(mockData, 'tenant-1'))
          .rejects.toThrow('Invoice INV-100 has already been used in another claim');
      });

      it('should create claim with attachments and no duplicates', async () => {
        const mockData = {
          userId: '10',
          amount: '50.00',
          date: '2023-01-01',
          category: 'Food',
          attachments: [
            { name: 'file1.pdf', md5: 'hash1', invoiceNumber: 'INV-1' }
          ]
        };
        const mockCreatedClaim = {
          id: 1,
          ...mockData,
          user_id: 10,
          status: 'Pending'
        };

        // Mock queries to return no duplicates
        // First call for MD5 check
        // Second call for Invoice Number check
        mockPrisma.$queryRawUnsafe
          .mockResolvedValueOnce([]) 
          .mockResolvedValueOnce([]);

        mockPrisma.expense_claims.create.mockResolvedValue(mockCreatedClaim);

        const result = await expenseService.createClaim(mockData, 'tenant-1');

        expect(result.id).toBe(1);
        expect(mockPrisma.expense_claims.create).toHaveBeenCalledWith(expect.objectContaining({
          data: expect.objectContaining({
            attachments: mockData.attachments
          })
        }));
      });
    });

    describe('updateClaim', () => {
      it('should update a claim', async () => {
        mockPrisma.expense_claims.findUnique.mockResolvedValue({ id: 1, user_id: 10 });
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.update.mockResolvedValue({ id: 1 });

        const mockData = { amount: '60.00' };
        await expenseService.updateClaim('1', mockData, '10', 'tenant-1');

        expect(mockPrisma.expense_claims.update).toHaveBeenCalledWith({
          where: { id: 1 },
          data: { amount: '60.00' }
        });
      });

      it('should update a claim with all fields', async () => {
        mockPrisma.expense_claims.findUnique.mockResolvedValue({ id: 1, user_id: 10 });
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.update.mockResolvedValue({ id: 1 });

        const mockData = { 
          status: 'Approved',
          amount: '60.00',
          currency: 'EUR',
          category: 'Transport',
          city: 'London',
          date: '2023-02-01',
          description: 'Taxi',
          attachments: []
        };
        await expenseService.updateClaim('1', mockData, '10', 'tenant-1');

        expect(mockPrisma.expense_claims.update).toHaveBeenCalledWith({
          where: { id: 1 },
          data: expect.objectContaining({
            status: 'Approved',
            amount: '60.00',
            currency: 'EUR',
            category: 'Transport',
            city: 'London',
            description: 'Taxi',
            attachments: []
          })
        });
      });

      it('should throw error if unauthorized', async () => {
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.findUnique.mockResolvedValue({ id: 1, user_id: 99 }); // Different user

        await expect(expenseService.updateClaim('1', {}, '10', 'tenant-1')).rejects.toThrow('Not authorized');
      });

      it('should throw error if claim not found', async () => {
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.findUnique.mockResolvedValue(null);

        await expect(expenseService.updateClaim('1', {}, '10', 'tenant-1')).rejects.toThrow('Claim not found');
      });
    });

    describe('deleteClaim', () => {
      it('should delete a claim', async () => {
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.findUnique.mockResolvedValue({ id: 1, user_id: 10 });

        await expenseService.deleteClaim('1', '10', 'tenant-1');

        expect(txInvoicesUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ expense_claim_id: 1, user_id: 10, tenant_id: 'tenant-1' })
        }));
        expect(txExpenseDelete).toHaveBeenCalledWith({ where: { id: 1 } });
      });

      it('should throw error if claim not found', async () => {
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.findUnique.mockResolvedValue(null);
        await expect(expenseService.deleteClaim('1', '10', 'tenant-1')).rejects.toThrow('Claim not found');
      });

      it('should throw error if unauthorized', async () => {
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
        mockPrisma.expense_claims.findUnique.mockResolvedValue({ id: 1, user_id: 99 });
        await expect(expenseService.deleteClaim('1', '10', 'tenant-1')).rejects.toThrow('Not authorized');
      });
    });
  });

  describe('Categories', () => {
    it('should get categories', async () => {
      mockPrisma.expense_categories.findMany.mockResolvedValue([{ id: 1, name: 'Food' }]);
      const result = await expenseService.getCategories();
      expect(result).toHaveLength(1);
    });

    it('should create category', async () => {
      mockPrisma.expense_categories.create.mockResolvedValue({ id: 1, name: 'Food' });
      await expenseService.createCategory('Food');
      expect(mockPrisma.expense_categories.create).toHaveBeenCalled();
    });

    it('should update category', async () => {
      mockPrisma.expense_categories.update.mockResolvedValue({ id: 1, name: 'Travel' });
      const result = await expenseService.updateCategory('1', { name: 'Travel', subcategory: 'Flight' });
      expect(mockPrisma.expense_categories.update).toHaveBeenCalled();
      expect(result).toMatchObject({ id: 1, name: 'Travel' });
    });

    it('should generate category icons manually', async () => {
      mockPrisma.expense_categories.findUnique.mockResolvedValue({ id: 1, name: 'Travel', subcategory: 'Flight' });
      mockAiModelHelper.getInvoiceParsingModel.mockResolvedValue({ provider: 'deepseek', modelName: 'deepseek-chat' });
      mockAiModelHelper.callAiModelForJson.mockResolvedValue({
        data: {
          categorySvg: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="#3B82F6"/></svg>',
          subcategorySvg: '<svg viewBox="0 0 64 64"><rect x="16" y="16" width="32" height="32" fill="#10B981"/></svg>'
        },
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        modelSource: 'platform',
      });
      mockPrisma.expense_categories.update.mockResolvedValue({ id: 1, icon_svg: '<svg />', subcategory_icon_svg: '<svg />' });
      const result = await expenseService.generateCategoryIcons('1');
      expect(mockPrisma.expense_categories.findUnique).toHaveBeenCalled();
      expect(mockAiModelHelper.getInvoiceParsingModel).toHaveBeenCalled();
      expect(mockAiModelHelper.callAiModelForJson).toHaveBeenCalled();
      expect(mockWalletBilling.settlePlatformAiUsageIfNeeded).toHaveBeenCalled();
      expect(mockPrisma.expense_categories.update).toHaveBeenCalled();
      expect(result).toMatchObject({ id: 1 });
    });

    it('should delete category', async () => {
      mockPrisma.expense_categories.delete.mockResolvedValue({ id: 1 });
      await expenseService.deleteCategory('1');
      expect(mockPrisma.expense_categories.delete).toHaveBeenCalled();
    });
  });

  describe('Limits', () => {
    it('should get limits', async () => {
      mockPrisma.expense_limits.findMany.mockResolvedValue([
        { id: 1, role: 'Admin', category_id: 1, expense_categories: { name: 'Food' } }
      ]);
      const result = await expenseService.getLimits();
      expect(result[0]).toMatchObject({ role: 'Admin', categoryName: 'Food' });
    });

    it('should save limit', async () => {
      const mockData = { role: 'Admin', categoryId: '1', amount: '100', currency: 'USD' };
      mockPrisma.expense_limits.upsert.mockResolvedValue({});
      
      await expenseService.saveLimit(mockData);
      
      expect(mockPrisma.expense_limits.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: {
          role_category_id: { role: 'Admin', category_id: 1 }
        }
      }));
    });
    it('should save limit with default currency', async () => {
      const mockData = { role: 'Admin', categoryId: '1', amount: '100' };
      mockPrisma.expense_limits.upsert.mockResolvedValue({});
      
      await expenseService.saveLimit(mockData);
      
      expect(mockPrisma.expense_limits.upsert).toHaveBeenCalledWith(expect.objectContaining({
        create: expect.objectContaining({
          currency: 'USD'
        })
      }));
    });
  });
});
