import { jest } from '@jest/globals';

// Mocks
const mockPrisma = {
  customers: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  interactions: {
    findMany: jest.fn(),
  },
  contacts: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  customer_follow_ups: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  industries: {
    upsert: jest.fn(),
  },
  $transaction: jest.fn((callback) => callback(mockPrisma)),
};

const mockEncrypt = jest.fn((val) => `encrypted_${val}`);
const mockDecrypt = jest.fn((val) => val ? val.replace('encrypted_', '') : val);
const mockLogAction = jest.fn();

// ESM Mocks
jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma
}));

jest.unstable_mockModule('../../encryption.js', () => ({
  encrypt: mockEncrypt,
  decrypt: mockDecrypt,
  decryptSync: mockDecrypt
}));

jest.unstable_mockModule('../../helpers.js', () => ({
  formatOrder: jest.fn(o => o)
}));

jest.unstable_mockModule('../../utils/tenantScope.js', () => ({
  requireTenantId: (tenantId) => tenantId || 'tenant-test',
  withTenantId: (payload, tenantId) => ({ ...payload, tenant_id: tenantId || 'tenant-test' }),
}));

jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: mockLogAction
}));

// Dynamic import
const customerService = await import('./customer.service.js');
const { formatCustomer, formatContact, formatInteraction } = await import('./customer.formatter.js');

describe('Customer Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getAllCustomers', () => {
    test('Sales 角色应按 following_sales_member 过滤', async () => {
      mockPrisma.customers.findMany.mockResolvedValue([]);
      await customerService.getAllCustomers('Sales', 'Alice');
      expect(mockPrisma.customers.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              OR: expect.any(Array)
            })
          ])
        }),
        include: expect.objectContaining({ contacts: true }),
        orderBy: { created_at: 'desc' }
      }));
    });

    test('Admin 角色应返回全部客户', async () => {
      mockPrisma.customers.findMany.mockResolvedValue([]);
      await customerService.getAllCustomers('Admin', 'Alice');
      expect(mockPrisma.customers.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: {},
        include: expect.objectContaining({ contacts: true }),
        orderBy: { created_at: 'desc' }
      }));
    });

    test('restrictToOwnFollowingSales 仅返回跟进的客户', async () => {
      mockPrisma.customers.findMany.mockResolvedValue([]);
      await customerService.getAllCustomers('Admin', 'Bob', { restrictToOwnFollowingSales: true });
      expect(mockPrisma.customers.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { following_sales_member: 'Bob' },
          include: expect.objectContaining({ contacts: true }),
          orderBy: { created_at: 'desc' },
        }),
      );
    });

    test('restrictToOwnFollowingSales 且无用户名时不查询数据库', async () => {
      const result = await customerService.getAllCustomers('Admin', '   ', {
        restrictToOwnFollowingSales: true,
      });
      expect(result).toEqual([]);
      expect(mockPrisma.customers.findMany).not.toHaveBeenCalled();
    });
  });

  describe('getCustomerById', () => {
    test('Sales 角色可访问客户详情（全局可见）', async () => {
      mockPrisma.customers.findFirst.mockResolvedValue({ id: 1, following_sales_member: 'Alice' });
      await customerService.getCustomerById(1, 'Sales', 'Alice');
      expect(mockPrisma.customers.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 1 }
      }));
    });

    test('Admin 角色可访问任意客户', async () => {
      mockPrisma.customers.findFirst.mockResolvedValue({ id: 2 });
      await customerService.getCustomerById(2, 'Admin', 'Alice');
      expect(mockPrisma.customers.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 2 }
      }));
    });
  });

  describe('getCustomerList', () => {
    test('should apply default exclude-churned status filter', async () => {
      mockPrisma.customers.count.mockResolvedValue(0);
      mockPrisma.customers.findMany.mockResolvedValue([]);

      await customerService.getCustomerList({
        userRole: 'Admin',
        userName: 'Alice',
        page: 1,
        limit: 10,
        search: '',
        status: '__exclude_churned__',
        sortBy: 'updated_at',
        sortDir: 'desc'
      });

      expect(mockPrisma.customers.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          status: { not: 'Churned' }
        })
      });
      expect(mockPrisma.customers.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          status: { not: 'Churned' }
        })
      }));
    });

    test('should apply multi-status filter via IN', async () => {
      mockPrisma.customers.count.mockResolvedValue(0);
      mockPrisma.customers.findMany.mockResolvedValue([]);

      await customerService.getCustomerList({
        userRole: 'Admin',
        userName: 'Alice',
        page: 1,
        limit: 10,
        search: '',
        status: 'Active,Prospect',
        sortBy: 'updated_at',
        sortDir: 'desc'
      });

      expect(mockPrisma.customers.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ['Active', 'Prospect'] }
        })
      }));
    });

    test('should add following_sales_member filter when restrictToOwnFollowingSales is true', async () => {
      mockPrisma.customers.count.mockResolvedValue(0);
      mockPrisma.customers.findMany.mockResolvedValue([]);

      await customerService.getCustomerList({
        userRole: 'Sales',
        userName: 'Bob',
        page: 1,
        limit: 10,
        search: '',
        status: '__exclude_churned__',
        sortBy: 'updated_at',
        sortDir: 'desc',
        restrictToOwnFollowingSales: true,
      });

      expect(mockPrisma.customers.count).toHaveBeenCalledWith({
        where: {
          AND: [{ status: { not: 'Churned' } }, { following_sales_member: 'Bob' }],
        },
      });
    });
  });

  describe('getCustomerInteractions', () => {
    test('应按客户ID查询并包含联系人，按日期倒序', async () => {
      mockPrisma.interactions.findMany.mockResolvedValue([]);
      await customerService.getCustomerInteractions(10);
      expect(mockPrisma.interactions.findMany).toHaveBeenCalledWith({
        where: { customer_id: 10 },
        include: { contacts: true },
        orderBy: [{ date: 'desc' }, { id: 'desc' }]
      });
    });
  });

  describe('getCustomerContacts', () => {
    test('应按客户ID查询联系人', async () => {
      mockPrisma.contacts.findMany.mockResolvedValue([]);
      await customerService.getCustomerContacts(10);
      expect(mockPrisma.contacts.findMany).toHaveBeenCalledWith({
        where: { customer_id: 10 }
      });
    });
  });

  describe('createCustomer', () => {
    const customerData = {
      companyName: 'Tech Corp',
      shortName: 'TC',
      industry: 'IT',
      region: 'APAC',
      country: 'CN',
      city: 'Beijing',
      status: 'New',
      salesChannel: 'Direct Selling',
      employeeCount: 100,
      phoneNumber: '1234567890',
      addresses: [{ type: 'HQ', address: '123 Tech St' }]
    };

    test('should create customer and encrypt phone', async () => {
      mockPrisma.customers.create.mockResolvedValue({ id: 1, company_name: 'Tech Corp' });
      
      await customerService.createCustomer(customerData, 'Alice');

      expect(mockPrisma.industries.upsert).toHaveBeenCalledWith({
        where: { name: 'IT' },
        update: {},
        create: { name: 'IT' }
      });

      expect(mockEncrypt).toHaveBeenCalledWith('1234567890');

      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          company_name: 'Tech Corp',
          phone_number: 'encrypted_1234567890',
          customer_addresses: {
            create: [{ type: 'HQ', address: '123 Tech St' }]
          }
        })
      }));

      expect(mockLogAction).toHaveBeenCalledWith('0', 'Alice', 'CREATE', 'Customer', '1', expect.stringContaining('Created customer'));
    });

    test('should handle missing addresses and industry', async () => {
      mockPrisma.customers.create.mockResolvedValue({ id: 2 });
      await customerService.createCustomer({ ...customerData, industry: null, addresses: null }, 'Alice');
      
      expect(mockPrisma.industries.upsert).not.toHaveBeenCalled();
      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          customer_addresses: undefined
        })
      }));
    });

    test('should map sales channel correctly', async () => {
      mockPrisma.customers.create.mockResolvedValue({ id: 3 });
      await customerService.createCustomer({ ...customerData, salesChannel: 'Agency Factor', agencyId: '10', addresses: [{ type: 'Branch', address: 'B1' }] }, 'Alice');
      
      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          sales_channel: 'Agency_Factor',
          agency_id: 10,
          customer_addresses: {
            create: [{ type: 'Branch', address: 'B1' }]
          }
        })
      }));

      await customerService.createCustomer({ ...customerData, salesChannel: 'Other', agencyId: null }, 'Alice');
      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          sales_channel: 'Other',
          agency_id: null
        })
      }));

      // Test default salesChannel
      await customerService.createCustomer({ ...customerData, salesChannel: undefined }, 'Alice');
      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          sales_channel: 'Direct_Selling'
        })
      }));
      // Test address default type
      await customerService.createCustomer({ ...customerData, addresses: [{ address: 'A1' }] }, 'Alice');
      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          customer_addresses: {
            create: [{ type: 'HQ', address: 'A1' }]
          }
        })
      }));
    });

    test('should handle ensureIndustry error gracefully', async () => {
      mockPrisma.industries.upsert.mockRejectedValueOnce(new Error('DB Error'));
      mockPrisma.customers.create.mockResolvedValue({ id: 4 });
      
      // Should not throw
      await customerService.createCustomer(customerData, 'Alice');
      
      expect(mockPrisma.customers.create).toHaveBeenCalled();
    });

    test('should persist following sales member field', async () => {
      mockPrisma.customers.create.mockResolvedValue({ id: 6, company_name: 'Tech Corp' });

      await customerService.createCustomer({ ...customerData, followingSalesMember: 'Alice Sales' }, 'AdminUser');

      expect(mockPrisma.customers.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          following_sales_member: 'Alice Sales'
        })
      }));
    });
  });

  describe('batchCreateCustomers', () => {
    test('should batch create customers in transaction', async () => {
      const customers = [
        { 
          companyName: 'C1', 
          industry: 'Ind1', 
          phoneNumber: '111', 
          addresses: [{ address: 'A1' }, { address: '' }], // Test filtering of empty address
          agencyId: '5'
        },
        { companyName: 'C2', industry: 'Ind2', phoneNumber: '222', agencyId: null }
      ];

      mockPrisma.customers.create
        .mockResolvedValueOnce({ id: 1, company_name: 'C1' })
        .mockResolvedValueOnce({ id: 2, company_name: 'C2' });

      const result = await customerService.batchCreateCustomers(customers, 'Alice');

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.industries.upsert).toHaveBeenCalledTimes(2);
      expect(mockPrisma.customers.create).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(2);
      
      // Verify address handling in batch
      const call1 = mockPrisma.customers.create.mock.calls[0][0];
      expect(call1.data.customer_addresses).toBeDefined();
      expect(call1.data.customer_addresses.create).toHaveLength(1); // Should filter out empty address
      expect(call1.data.customer_addresses.create[0].address).toBe('A1');
      expect(call1.data.agency_id).toBe(5);

      const call2 = mockPrisma.customers.create.mock.calls[1][0];
      expect(call2.data.agency_id).toBeNull();
    });

    test('should skip customers without companyName', async () => {
      const customers = [
        { companyName: '', industry: 'Ind1' },
        { companyName: 'C2', industry: 'Ind2', phoneNumber: '222' }
      ];

      mockPrisma.customers.create.mockResolvedValue({ id: 2, company_name: 'C2' });

      const result = await customerService.batchCreateCustomers(customers, 'Alice');

      expect(mockPrisma.customers.create).toHaveBeenCalledTimes(1);
      expect(result).toHaveLength(1);
    });
  });

  describe('updateCustomer', () => {
    test('should update all optional fields', async () => {
      mockPrisma.customers.update.mockResolvedValue({ id: 1 });
      
      const updateData = {
        shortName: 'TC',
        region: 'APAC',
        country: 'CN',
        city: 'BJ',
        status: 'Active',
        salesChannel: 'Direct Selling',
        agencyId: '10',
        employeeCount: 500,
        taxId: 'TAX123',
        website: 'example.com',
        supplierPlatform: 'SP',
        tags: ['tag1'],
        importBackground: 'bg',
        logo: 'logo.png'
      };

      await customerService.updateCustomer(1, updateData, 'Alice', 'Admin');

      expect(mockPrisma.customers.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          short_name: 'TC',
          region: 'APAC',
          country: 'CN',
          city: 'BJ',
          status: 'Active',
          sales_channel: 'Direct_Selling',
          agency_id: 10,
          employee_count: 500,
          tax_id: 'TAX123',
          website: 'example.com',
          supplier_platform: 'SP',
          tags: ['tag1'],
          import_background: 'bg',
          logo: 'logo.png'
        })
      }));
    });

    test('should update customer specific fields', async () => {
      mockPrisma.customers.update.mockResolvedValue({ id: 1, company_name: 'Updated' });

      await customerService.updateCustomer(1, { companyName: 'Updated', industry: 'New Ind' }, 'Alice');

      expect(mockPrisma.industries.upsert).toHaveBeenCalledWith({
        where: { name: 'New Ind' },
        update: {},
        create: { name: 'New Ind' }
      });

      expect(mockPrisma.customers.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          company_name: 'Updated',
          industry: 'New Ind',
          updated_at: expect.any(Date)
        })
      }));
      
      expect(mockLogAction).toHaveBeenCalledWith('0', 'Alice', 'UPDATE', 'Customer', '1', expect.stringContaining('Updated customer'));
    });

    test('should allow admin to update following sales member', async () => {
      mockPrisma.customers.update.mockResolvedValue({ id: 1 });

      await customerService.updateCustomer(1, { followingSalesMember: 'Alice Sales' }, 'AdminUser', 'Admin', true);

      expect(mockPrisma.customers.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          following_sales_member: 'Alice Sales'
        })
      }));
    });

    test('should encrypt phone number if updated', async () => {
      mockPrisma.customers.update.mockResolvedValue({ id: 1 });
      await customerService.updateCustomer(1, { phoneNumber: '999' }, 'Alice');
      expect(mockEncrypt).toHaveBeenCalledWith('999');
      expect(mockPrisma.customers.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          phone_number: 'encrypted_999'
        })
      }));
    });

    test('should handle optional agencyId correctly', async () => {
      mockPrisma.customers.update.mockResolvedValue({ id: 1 });
      await customerService.updateCustomer(1, { agencyId: '5' }, 'Alice');
      expect(mockPrisma.customers.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          agency_id: 5
        })
      }));

      // Test null agencyId
      await customerService.updateCustomer(1, { agencyId: null }, 'Alice');
      expect(mockPrisma.customers.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          agency_id: null
        })
      }));
    });
  });

  describe('addContact', () => {
    test('should add contact to customer', async () => {
      mockPrisma.contacts.create.mockResolvedValue({ id: 10, name: 'Bob' });
      
      const contactData = {
        name: 'Bob',
        email: 'bob@example.com',
        phone: '555',
        role: 'Admin'
      };

      await customerService.addContact(1, contactData, 'Alice');

      expect(mockEncrypt).toHaveBeenCalledWith('bob@example.com');
      expect(mockEncrypt).toHaveBeenCalledWith('555');
      
      expect(mockPrisma.contacts.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          customer_id: 1,
          name: 'Bob',
          email: 'encrypted_bob@example.com',
          phone: 'encrypted_555'
        })
      }));

      expect(mockLogAction).toHaveBeenCalledWith('0', 'Alice', 'CREATE', 'Contact', '10', expect.stringContaining('Added contact'));
    });

    test('should reject followingMember for non-admin', async () => {
      await expect(customerService.addContact(1, {
        name: 'Bob',
        email: 'bob@example.com',
        phone: '555',
        followingMember: 'Alice'
      }, 'User1', 'Sales')).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mockPrisma.contacts.create).not.toHaveBeenCalled();
    });

    test('should allow followingMember for admin', async () => {
      mockPrisma.contacts.create.mockResolvedValue({ id: 12, name: 'Bob' });

      await customerService.addContact(1, {
        name: 'Bob',
        email: 'bob@example.com',
        phone: '555',
        followingMember: 'Alice'
      }, 'Admin1', 'Admin', true);

      expect(mockPrisma.contacts.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          following_member: 'Alice'
        })
      }));
    });
  });

  describe('updateCustomer ACL for following sales', () => {
    test('should reject legacy accountManager update for non-admin', async () => {
      await expect(
        customerService.updateCustomer(1, { accountManager: 'Alice' }, 'User1', 'Sales')
      ).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mockPrisma.customers.update).not.toHaveBeenCalled();
    });

    test('should reject followingSalesMember update for non-admin', async () => {
      await expect(
        customerService.updateCustomer(1, { followingSalesMember: 'Alice Sales' }, 'User1', 'Sales')
      ).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mockPrisma.customers.update).not.toHaveBeenCalled();
    });
  });

  describe('customer follow-ups', () => {
    test('getCustomerFollowUps should return follow-ups ordered by latest', async () => {
      mockPrisma.customers.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.customer_follow_ups.findMany.mockResolvedValue([{ id: 10 }]);

      const result = await customerService.getCustomerFollowUps(1);

      expect(mockPrisma.customer_follow_ups.findMany).toHaveBeenCalledWith({
        where: { customer_id: 1 },
        orderBy: { created_at: 'desc' }
      });
      expect(result).toEqual([{ id: 10 }]);
    });

    test('createCustomerFollowUp should create follow-up with creator', async () => {
      mockPrisma.customers.findUnique.mockResolvedValue({ id: 1 });
      mockPrisma.customer_follow_ups.create.mockResolvedValue({ id: 11, customer_id: 1 });

      const result = await customerService.createCustomerFollowUp(1, {
        type: 'Milestone',
        description: '<p>updated</p>'
      }, 'Alice');

      expect(mockPrisma.customer_follow_ups.create).toHaveBeenCalledWith({
        data: {
          customer_id: 1,
          type: 'Milestone',
          description: '<p>updated</p>',
          created_by: 'Alice'
        }
      });
      expect(result).toMatchObject({ id: 11 });
    });

    test('updateCustomerFollowUp should reject mismatched customer', async () => {
      mockPrisma.customer_follow_ups.findUnique.mockResolvedValue({ id: 9, customer_id: 2 });

      await expect(customerService.updateCustomerFollowUp(1, 9, {
        type: 'Issue',
        description: 'x'
      }, 'Alice')).rejects.toMatchObject({
        statusCode: 404
      });
      expect(mockPrisma.customer_follow_ups.update).not.toHaveBeenCalled();
    });

    test('deleteCustomerFollowUp should delete existing follow-up', async () => {
      mockPrisma.customer_follow_ups.findUnique.mockResolvedValue({ id: 9, customer_id: 1 });
      mockPrisma.customer_follow_ups.delete.mockResolvedValue({ id: 9 });

      const result = await customerService.deleteCustomerFollowUp(1, 9, 'Alice');

      expect(mockPrisma.customer_follow_ups.delete).toHaveBeenCalledWith({
        where: { id: 9 }
      });
      expect(result).toEqual({ message: 'Follow-up deleted successfully' });
    });
  });

  describe('deleteCustomer', () => {
    test('should delete customer if found', async () => {
      mockPrisma.customers.findUnique.mockResolvedValue({ id: 1, company_name: 'Del' });
      mockPrisma.customers.delete.mockResolvedValue({ id: 1 });

      await customerService.deleteCustomer(1, 'Alice');

      expect(mockPrisma.customers.delete).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(mockLogAction).toHaveBeenCalledWith('0', 'Alice', 'DELETE', 'Customer', '1', expect.stringContaining('Deleted customer'));

      // Test fallback to ID if company_name missing
      mockPrisma.customers.findUnique.mockResolvedValue({ id: 2, company_name: null });
      await customerService.deleteCustomer(2, 'Alice');
      expect(mockLogAction).toHaveBeenCalledWith('0', 'Alice', 'DELETE', 'Customer', '2', expect.stringContaining('Deleted customer'));
    });

    test('should throw error if customer not found', async () => {
      mockPrisma.customers.findUnique.mockResolvedValue(null);

      await expect(customerService.deleteCustomer(99, 'Alice'))
        .rejects.toThrow('Customer not found');
      
      expect(mockPrisma.customers.delete).not.toHaveBeenCalled();
    });
  });

  describe('formatter', () => {
    test('formatContact should format contact correctly', () => {
        const contact = {
            id: 1,
            name: 'Bob',
            gender: 'Male',
            role: 'Admin',
            email: 'encrypted_bob@example.com',
            phone: 'encrypted_555',
            following_member: 'Alice',
            communication_channel: 'Email'
        };
        const formatted = formatContact(contact);
        expect(formatted).toEqual({
            id: '1',
            name: 'Bob',
            gender: 'Male',
            role: 'Admin',
            email: 'bob@example.com',
            phone: '555',
            followingMember: 'Alice',
            communicationChannel: 'Email'
        });
    });

    test('formatInteraction should format interaction correctly', () => {
        const interaction = {
            id: 1,
            type: 'Call',
            date: new Date('2023-01-01'),
            summary: 'Sum',
            details: 'Det',
            sentiment: 'Positive',
            created_by: 'Alice',
            contact_id: 10,
            contacts: { name: 'Bob' }
        };
        const formatted = formatInteraction(interaction);
        expect(formatted).toEqual({
            id: '1',
            type: 'Call',
            date: '2023-01-01',
            summary: 'Sum',
            details: 'Det',
            sentiment: 'Positive',
            createdBy: 'Alice',
            contactId: '10',
            contactName: 'Bob'
        });
    });

    test('formatInteraction should handle missing contact', () => {
        const interaction = {
            id: 1,
            type: 'Call',
            date: new Date('2023-01-01'),
            summary: 'Sum',
            details: 'Det',
            sentiment: 'Positive',
            created_by: 'Alice',
            contact_name: 'External Bob'
        };
        const formatted = formatInteraction(interaction);
        expect(formatted.contactId).toBeUndefined();
        expect(formatted.contactName).toBe('External Bob');
    });

    test('formatCustomer should format customer correctly', () => {
        const customer = {
            id: 1,
            company_name: 'C1',
            short_name: 'S1',
            industry: 'Ind',
            region: 'Reg',
            country: 'Co',
            city: 'Ci',
            status: 'Active',
            sales_channel: 'Direct_Selling',
            agency_id: 5,
            agencies: { agency_name: 'Ag1' },
            employee_count: 100,
            phone_number: 'encrypted_111',
            tax_id: 'T1',
            customer_addresses: [{ id: 1, type: 'HQ', address: 'Addr1' }],
            website: 'web',
            supplier_platform: 'sp',
            logo: 'logo',
            following_sales_member: 'Alice Sales',
            tags: '["t1"]',
            import_background: 'ib',
            created_at: new Date('2023-01-01'),
            updated_at: new Date('2023-01-02'),
            contacts: [],
            interactions: [{ id: 100, date: new Date('2023-02-01'), summary: 'Latest' }],
            bank_accounts: [{ id: 1, bank_name: 'B1', account_name: 'A1', account_number: 'N1', routing_number: 'R1', swift_code: 'S1', currency: 'USD' }],
            orders: []
        };
        
        const formatted = formatCustomer(customer);
        expect(formatted.id).toBe('1');
        expect(formatted.phoneNumber).toBe('111');
        expect(formatted.agencyId).toBe('5');
        expect(formatted.agencyName).toBe('Ag1');
        expect(formatted.tags).toEqual(['t1']);
        expect(formatted.location).toBe('Addr1');
        expect(formatted.followingSalesMember).toBe('Alice Sales');
        expect(formatted.lastInteractionDate).toBe('2023-02-01');
        expect(formatted.lastInteractionSummary).toBe('Latest');
        expect(formatted.bankAccounts[0].bankName).toBe('B1');
    });
    
    test('formatCustomer should handle missing optional fields', () => {
        const customer = {
            id: 1,
            company_name: 'C1',
            city: 'Ci',
            country: 'Co',
            customer_addresses: [],
            interactions: [],
            tags: ['t1'] // already parsed
        };
        
        const formatted = formatCustomer(customer);
        expect(formatted.location).toBe('Ci, Co');
        expect(formatted.lastInteractionDate).toBeNull();
        expect(formatted.agencyId).toBeUndefined();
        expect(formatted.tags).toEqual(['t1']);
    });

    test('formatCustomer should handle null relations and default location', () => {
        const customer = {
            id: 1,
            company_name: 'C1',
            // relations null/undefined
            interactions: null,
            customer_addresses: null,
            contacts: undefined,
            bank_accounts: undefined,
            orders: undefined,
            // no city/country
        };
        const formatted = formatCustomer(customer);
        expect(formatted.interactions).toEqual([]);
        expect(formatted.addresses).toEqual([]);
        expect(formatted.location).toBe('');
    });

    test('formatCustomer should prioritize address for location', () => {
        const customer = {
            id: 1,
            company_name: 'C1',
            city: 'NYC',
            country: 'USA',
            customer_addresses: [{ id: 10, type: 'HQ', address: '123 Wall St' }]
        };
        const formatted = formatCustomer(customer);
        expect(formatted.location).toBe('123 Wall St');
    });
  });
});
