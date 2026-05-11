import { jest } from '@jest/globals';

// Mock dependencies
jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: jest.fn()
}));

const mockFindMany = jest.fn();
const mockFindUnique = jest.fn();
const mockFindFirst = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockDeleteMany = jest.fn();
const mockCreateMany = jest.fn();
const mockSystemSettingsFindUnique = jest.fn();
const mockPriceRulesFindMany = jest.fn();

const mockTransaction = jest.fn((callback) => callback({
  quotes: { 
    update: mockUpdate,
    findUnique: mockFindUnique
  },
  quote_items: { 
    deleteMany: mockDeleteMany,
    createMany: mockCreateMany
  }
}));

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    quotes: {
      findMany: mockFindMany,
      findUnique: mockFindUnique,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete
    },
    orders: {
        findFirst: mockFindFirst
    },
    system_settings: {
        findUnique: mockSystemSettingsFindUnique
    },
    price_rules: {
        findMany: mockPriceRulesFindMany
    },
    $transaction: mockTransaction
  }
}));

// Dynamic imports
const { 
    getAllQuotes, 
    getQuoteById, 
    createQuote, 
    updateQuote, 
    deleteQuote, 
    getSystemSettings, 
    getOneTimeRules 
} = await import('./quote.service.js');
const { formatQuote } = await import('./quote.formatter.js');

describe('Quote Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('formatter', () => {
    test('should format quote correctly with all relations present', () => {
      const input = {
        id: 1,
        customer_id: 10,
        customers: { company_name: 'Test Corp', short_name: 'TC' },
        project_id: 101,
        projects: { name: 'Project X' },
        quote_number: 'Q123',
        title: 'Title',
        status: 'Draft',
        recipient: 'Partner',
        agency_id: 5,
        agent_level: 'L1',
        issue_date: new Date('2023-01-01'),
        valid_until: new Date('2023-02-01'),
        total_amount: 1000,
        notes: 'Notes',
        description: 'Desc',
        created_by: 'User',
        deployment_type: 'OnPrem',
        quote_type: 'Custom',
        pay_mode: 'Monthly',
        unit_category: 'C1',
        user_count: 10,
        upgrade_unit_price: 50,
        customerAddress: 'Addr',
        customerContact: 'Contact',
        customerEmail: 'Email'
      };
      const items = [{ id: 1, description: 'Item', quantity: 1, unit_price: 100, amount: 100 }];

      const output = formatQuote(input, items);
      expect(output.id).toBe('1');
      expect(output.customerName).toBe('Test Corp');
      expect(output.projectName).toBe('Project X');
      expect(output.issueDate).toBe('2023-01-01');
      expect(output.items).toHaveLength(1);
    });

    test('should format quote correctly with missing relations and nulls', () => {
      const input = {
        id: 1,
        customer_id: 10,
        company_name: 'Fallback Corp', // fallback
        short_name: 'FC', // fallback
        project_name: 'Fallback Proj', // fallback
        quote_number: 'Q123',
        // missing dates
        // missing optional fields
      };

      const output = formatQuote(input);
      expect(output.customerName).toBe('Fallback Corp');
      expect(output.projectName).toBe('Fallback Proj');
      expect(output.issueDate).toBe('');
      expect(output.validUntil).toBe('');
      expect(output.deploymentType).toBe('SaaS'); // default
      expect(output.quoteType).toBe('Standard'); // default
      expect(output.recipient).toBe('Customer'); // default
      expect(output.items).toEqual([]);
    });
  });

  describe('service', () => {
    test('getAllQuotes should enforce following-sales ACL for Sales', async () => {
      mockFindMany.mockResolvedValue([]);
      
      await getAllQuotes('Sales', 'Alice');
      
      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          customers: { following_sales_member: 'Alice' }
        })
      }));
    });

    test('getAllQuotes should not filter by creator for Admin', async () => {
      mockFindMany.mockResolvedValue([]);
      
      await getAllQuotes('Admin', 'AdminUser');
      
      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        where: {}
      }));
    });

    test('getQuoteById should return formatted quote if found', async () => {
      mockFindUnique.mockResolvedValue({
        id: 1,
        customer_id: 10,
        customers: {
          company_name: 'C1',
          customer_addresses: [{ address: 'Addr1' }],
          contacts: [{ name: 'Contact1', email: 'mail@test.com' }]
        },
        quote_items: []
      });

      const result = await getQuoteById(1);
      expect(result).not.toBeNull();
      expect(result.customerName).toBe('C1');
      expect(result.customerAddress).toBe('Addr1');
      expect(result.customerContact).toBe('Contact1');
      expect(result.customerEmail).toBe('mail@test.com');
    });

    test('getQuoteById should return null if not found', async () => {
      mockFindUnique.mockResolvedValue(null);
      const result = await getQuoteById(999);
      expect(result).toBeNull();
    });

    test('getQuoteById should handle missing customer relations gracefully', async () => {
        mockFindUnique.mockResolvedValue({
          id: 1,
          customer_id: 10,
          customers: {}, // empty customer object, no arrays
          quote_items: []
        });
  
        const result = await getQuoteById(1);
        expect(result).not.toBeNull();
        expect(result.customerAddress).toBeNull();
    });

    test('createQuote should create new quote with items using defaults', async () => {
      const input = {
        customerId: 10,
        quoteNumber: 'Q-DEF',
        items: [{ description: 'Item 1' }] // Missing quantity, unitPrice, amount
      };
      
      mockCreate.mockResolvedValue({ 
        id: 1, 
        customer_id: 10, 
        quote_number: 'Q-DEF',
        quote_items: [{ id: 101, description: 'Item 1', quantity: 1, unit_price: 0, amount: 0 }],
        customers: { company_name: 'C1' } 
      });
      
      await createQuote(input, 'User1');
      
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          quote_items: {
            create: expect.arrayContaining([
              expect.objectContaining({ 
                  description: 'Item 1',
                  quantity: 1,
                  unit_price: 0,
                  amount: 0
              })
            ])
          }
        })
      }));
    });

    test('updateQuote should handle null optional fields', async () => {
        const input = {
            customerId: 10,
            quoteNumber: 'Q-UPD-NULL',
            projectId: null,
            agencyId: null,
            issueDate: null,
            validUntil: null,
            items: []
        };

        mockUpdate.mockResolvedValue({});
        mockFindUnique.mockResolvedValue({
            id: 1, 
            customer_id: 10, 
            quote_number: 'Q-UPD-NULL',
            quote_items: [],
            customers: { company_name: 'C1' }
        });

        await updateQuote(1, input, 'User1');

        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                project_id: null,
                agency_id: null,
                issue_date: null,
                valid_until: null
            })
        }));
    });


    test('createQuote should create new quote with items', async () => {
      const input = {
        customerId: 10,
        quoteNumber: 'Q-NEW',
        items: [{ description: 'Item 1', quantity: 1, unitPrice: 100, amount: 100 }]
      };
      
      mockCreate.mockResolvedValue({ 
        id: 1, 
        customer_id: 10, 
        quote_number: 'Q-NEW',
        quote_items: [{ id: 101, description: 'Item 1' }],
        customers: { company_name: 'C1' } 
      });
      
      await createQuote(input, 'User1');
      
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          quote_number: 'Q-NEW',
          quote_items: {
            create: expect.arrayContaining([
              expect.objectContaining({ description: 'Item 1' })
            ])
          }
        })
      }));
    });

    test('createQuote should handle optional fields and defaults', async () => {
        const input = {
            customerId: 10,
            quoteNumber: 'Q-OPT',
            projectId: '5',
            agencyId: '2',
            issueDate: '2023-01-01',
            validUntil: '2023-02-01',
            items: null // no items
        };

        mockCreate.mockResolvedValue({
            id: 2,
            customer_id: 10,
            quote_number: 'Q-OPT',
            quote_items: [],
            customers: {}
        });

        await createQuote(input, 'User1');

        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                project_id: 5,
                agency_id: 2,
                status: 'Draft', // default
                quote_items: { create: [] }
            })
        }));
    });

    test('updateQuote should update all fields', async () => {
        const input = {
            customerId: 10,
            quoteNumber: 'Q-FULL',
            projectId: '5',
            agencyId: '2',
            issueDate: '2023-01-01',
            validUntil: '2023-02-01',
            items: []
        };

        mockUpdate.mockResolvedValue({});
        mockFindUnique.mockResolvedValue({
            id: 1, 
            customer_id: 10, 
            quote_number: 'Q-FULL',
            quote_items: [],
            customers: { company_name: 'C1' }
        });

        await updateQuote(1, input, 'User1');

        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                project_id: 5,
                agency_id: 2,
                issue_date: new Date('2023-01-01'),
                valid_until: new Date('2023-02-01')
            })
        }));
    });

    test('updateQuote should update and replace items in transaction', async () => {
        const input = {
            customerId: 10,
            quoteNumber: 'Q-UPD',
            items: [{ description: 'New Item' }]
        };

        mockUpdate.mockResolvedValue({});
        mockFindUnique.mockResolvedValue({
            id: 1, 
            customer_id: 10, 
            quote_number: 'Q-UPD',
            quote_items: [{ id: 202, description: 'New Item' }],
            customers: { company_name: 'C1' }
        });

        await updateQuote(1, input, 'User1');

        expect(mockTransaction).toHaveBeenCalled();
        expect(mockUpdate).toHaveBeenCalled();
        expect(mockDeleteMany).toHaveBeenCalledWith({ where: { quote_id: 1 } });
        expect(mockCreateMany).toHaveBeenCalled();
    });

    test('deleteQuote should prevent deletion if linked to order', async () => {
        mockFindFirst.mockResolvedValue({ id: 100 }); // Order exists
        
        await expect(deleteQuote(1, 'User1')).rejects.toThrow('Cannot delete quote that is linked to an order');
    });

    test('deleteQuote should delete if no linked order', async () => {
        mockFindFirst.mockResolvedValue(null); // No order
        
        await deleteQuote(1, 'User1');
        
        expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    test('getSystemSettings should reduce wide row to key map', async () => {
        mockSystemSettingsFindUnique.mockResolvedValue({
            company_name: 'Acme Ltd',
            site_name: 'Portal',
        });

        const settings = await getSystemSettings('00000000-0000-0000-0000-000000000001');
        expect(settings).toEqual({
            company_name: 'Acme Ltd',
            site_name: 'Portal'
        });
    });

    test('getOneTimeRules should parse rules correctly', async () => {
        mockPriceRulesFindMany.mockResolvedValue([
            { level_name: 'FirstYearMultiplier', discount: 2.5 },
            { level_name: 'SecondYearMaintenance', discount: 15 }
        ]);

        const rules = await getOneTimeRules('00000000-0000-0000-0000-000000000001');
        expect(rules.firstYearMultiplier).toBe(2.5);
        expect(rules.secondYearMaintenance).toBe(15);
    });

    test('getOneTimeRules should return defaults if no matching rules', async () => {
        mockPriceRulesFindMany.mockResolvedValue([]);

        const rules = await getOneTimeRules('00000000-0000-0000-0000-000000000001');
        expect(rules.firstYearMultiplier).toBe(3); // default
        expect(rules.secondYearMaintenance).toBe(20); // default
    });
  });
});
