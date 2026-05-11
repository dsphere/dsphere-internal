
import { jest } from '@jest/globals';

const mockCustomerService = {
  getAllCustomers: jest.fn(),
  getCustomerList: jest.fn(),
  getCustomerById: jest.fn(),
  getCustomerInteractions: jest.fn(),
  getCustomerContacts: jest.fn(),
  createCustomer: jest.fn(),
  batchCreateCustomers: jest.fn(),
  updateCustomer: jest.fn(),
  addContact: jest.fn(),
  getCustomerFollowUps: jest.fn(),
  createCustomerFollowUp: jest.fn(),
  updateCustomerFollowUp: jest.fn(),
  deleteCustomerFollowUp: jest.fn(),
  deleteCustomer: jest.fn(),
};

const mockFormatter = {
  formatCustomer: jest.fn((c) => c),
  formatInteraction: jest.fn((i) => i),
  formatContact: jest.fn((c) => c),
};

const mockHasApiPermissionFromReq = jest.fn(() => true);
const mockHasPagePermissionFromReq = jest.fn(() => true);

jest.unstable_mockModule('./customer.service.js', () => mockCustomerService);
jest.unstable_mockModule('./customer.formatter.js', () => mockFormatter);
jest.unstable_mockModule('../../config/authz.js', () => ({
  hasApiPermissionFromReq: mockHasApiPermissionFromReq,
  hasPagePermissionFromReq: mockHasPagePermissionFromReq,
}));

const customerController = await import('./customer.controller.js');

describe('Customer Controller', () => {
  let req, res;

  beforeEach(() => {
    jest.clearAllMocks();
    mockHasApiPermissionFromReq.mockImplementation(() => true);
    mockHasPagePermissionFromReq.mockImplementation(() => true);
    req = {
      params: {},
      body: {},
      query: {},
      auth: { tenantId: 'tenant-1' },
      headers: {
        'x-user-role': 'admin',
        'x-user-name': 'TestUser',
      },
    };
    res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
    };
    // Silence console.error during tests
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  describe('getCustomers', () => {
    it('should return formatted customers', async () => {
      const mockCustomers = [{ id: 1 }, { id: 2 }];
      mockCustomerService.getAllCustomers.mockResolvedValue(mockCustomers);

      await customerController.getCustomers(req, res);

      expect(mockCustomerService.getAllCustomers).toHaveBeenCalledWith('TestUser', {
        restrictToOwnFollowingSales: false,
      }, 'tenant-1');
      expect(mockFormatter.formatCustomer).toHaveBeenCalledTimes(2);
      expect(res.json).toHaveBeenCalledWith([
        { id: 1, contacts: [] },
        { id: 2, contacts: [] },
      ]);
    });

    it('should handle errors', async () => {
      mockCustomerService.getAllCustomers.mockRejectedValue(new Error('DB Error'));

      await customerController.getCustomers(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal Server Error' });
    });

    it('non-list mode passes restrictToOwnFollowingSales when PAGE_CUSTOMERS_VIEW_ALL absent', async () => {
      mockHasPagePermissionFromReq.mockImplementation((req, key) => key !== 'PAGE_CUSTOMERS_VIEW_ALL');
      mockCustomerService.getAllCustomers.mockResolvedValue([]);

      await customerController.getCustomers(req, res);

      expect(mockCustomerService.getAllCustomers).toHaveBeenCalledWith('TestUser', {
        restrictToOwnFollowingSales: true,
      }, 'tenant-1');
      expect(mockCustomerService.getCustomerList).not.toHaveBeenCalled();
    });

    it('list mode passes restrictToOwnFollowingSales when PAGE_CUSTOMERS_VIEW_ALL absent', async () => {
      mockHasPagePermissionFromReq.mockImplementation((req, key) => key !== 'PAGE_CUSTOMERS_VIEW_ALL');
      req.query = { page: '1', limit: '10' };
      mockCustomerService.getCustomerList.mockResolvedValue({
        data: [{ id: 1, company_name: 'A' }],
        pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
      });

      await customerController.getCustomers(req, res);

      expect(mockCustomerService.getCustomerList).toHaveBeenCalledWith(
        expect.objectContaining({
          restrictToOwnFollowingSales: true,
          page: '1',
          limit: '10',
        })
      );
      expect(res.json).toHaveBeenCalled();
    });

    it('list mode does not restrict when PAGE_CUSTOMERS_VIEW_ALL present', async () => {
      mockHasPagePermissionFromReq.mockImplementation((req, key) => key === 'PAGE_CUSTOMERS_VIEW_ALL');
      req.query = { page: '1', limit: '10' };
      mockCustomerService.getCustomerList.mockResolvedValue({
        data: [],
        pagination: { total: 0, page: 1, limit: 10, totalPages: 1 },
      });

      await customerController.getCustomers(req, res);

      expect(mockCustomerService.getCustomerList).toHaveBeenCalledWith(
        expect.objectContaining({ restrictToOwnFollowingSales: false })
      );
    });
  });

  describe('getCustomerById', () => {
    it('should return customer if found', async () => {
      req.params.id = '1';
      const mockCustomer = { id: '1', name: 'Cust' };
      mockCustomerService.getCustomerById.mockResolvedValue(mockCustomer);

      await customerController.getCustomerById(req, res);

      expect(mockCustomerService.getCustomerById).toHaveBeenCalledWith('1', 'TestUser', 'tenant-1');
      expect(res.json).toHaveBeenCalledWith({ ...mockCustomer, contacts: [] });
    });

    it('should return 404 if not found', async () => {
      req.params.id = '999';
      mockCustomerService.getCustomerById.mockResolvedValue(null);

      await customerController.getCustomerById(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Customer not found or access denied' });
    });

    it('should handle errors', async () => {
      mockCustomerService.getCustomerById.mockRejectedValue(new Error('DB Error'));

      await customerController.getCustomerById(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch customer details' });
    });

    it('should mask contact phone and email for non-admin users', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => false);
      mockHasPagePermissionFromReq.mockImplementation((req, key) => key === 'PAGE_CUSTOMERS_VIEW_ALL');
      req.params.id = '1';
      req.headers['x-user-role'] = 'Sales';
      const mockCustomer = {
        id: '1',
        name: 'Cust',
        contacts: [{
          id: 10,
          email: 'alice@example.com',
          phone: '1234567890'
        }]
      };
      mockCustomerService.getCustomerById.mockResolvedValue(mockCustomer);

      await customerController.getCustomerById(req, res);

      expect(res.json).toHaveBeenCalledWith({
        ...mockCustomer,
        phoneNumber: undefined,
        contacts: [{
          id: 10,
          name: '',
          email: 'a****@e******.com',
          phone: '123*****90'
        }]
      });
    });

    it('should mask contact PII for assigned following sales owner without unmask or API edit', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => false);
      mockHasPagePermissionFromReq.mockImplementation(() => false);
      req.params.id = '1';
      req.headers['x-user-role'] = 'Sales';
      req.headers['x-user-name'] = 'Alice Sales';
      const mockCustomer = {
        id: '1',
        phoneNumber: '18888888888',
        following_sales_member: 'Alice Sales',
        followingSalesMember: 'Alice Sales',
        contacts: [{
          id: 10,
          name: 'Jane Q. Public',
          email: 'alice@example.com',
          phone: '1234567890'
        }]
      };
      mockCustomerService.getCustomerById.mockResolvedValue(mockCustomer);

      await customerController.getCustomerById(req, res);

      expect(res.json).toHaveBeenCalledWith({
        ...mockCustomer,
        contacts: [{
          id: 10,
          name: 'J*** Q* P*****',
          email: 'a****@e******.com',
          phone: '123*****90'
        }]
      });
    });

    it('should unmask contacts when PAGE_CUSTOMERS_CONTACT_UNMASK is granted without API edit', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => false);
      mockHasPagePermissionFromReq.mockImplementation(
        (req, key) => key === 'PAGE_CUSTOMERS_VIEW_ALL' || key === 'PAGE_CUSTOMERS_CONTACT_UNMASK'
      );
      req.params.id = '1';
      req.headers['x-user-role'] = 'Sales';
      const mockCustomer = {
        id: '1',
        name: 'Cust',
        following_sales_member: 'Other',
        contacts: [{ id: 10, name: 'Wei Chen', email: 'alice@example.com', phone: '1234567890' }],
      };
      mockCustomerService.getCustomerById.mockResolvedValue(mockCustomer);

      await customerController.getCustomerById(req, res);

      expect(res.json).toHaveBeenCalledWith(mockCustomer);
    });

    it('should mask contact PII when user has Customers API edit but not PAGE_CUSTOMERS_CONTACT_UNMASK', async () => {
      mockHasApiPermissionFromReq.mockImplementation((req, module, level) => module === 'CUSTOMERS' && level === 'EDIT');
      mockHasPagePermissionFromReq.mockImplementation((req, key) => key === 'PAGE_CUSTOMERS_VIEW_ALL');
      req.params.id = '1';
      req.headers['x-user-role'] = 'Staff';
      const mockCustomer = {
        id: '1',
        name: 'Cust',
        following_sales_member: 'Other',
        contacts: [{ id: 10, name: 'Wei Chen', email: 'alice@example.com', phone: '1234567890' }],
      };
      mockCustomerService.getCustomerById.mockResolvedValue(mockCustomer);

      await customerController.getCustomerById(req, res);

      expect(res.json).toHaveBeenCalledWith({
        ...mockCustomer,
        contacts: [
          {
            id: 10,
            name: 'W** C***',
            email: 'a****@e******.com',
            phone: '123*****90',
          },
        ],
      });
    });
  });

  describe('getCustomerInteractions', () => {
    it('should return formatted interactions', async () => {
      req.params.id = '1';
      const mockInteractions = [{ id: 1 }, { id: 2 }];
      mockCustomerService.getCustomerInteractions.mockResolvedValue(mockInteractions);

      await customerController.getCustomerInteractions(req, res);

      expect(mockCustomerService.getCustomerInteractions).toHaveBeenCalledWith('1', 'tenant-1');
      expect(mockFormatter.formatInteraction).toHaveBeenCalledTimes(2);
      expect(res.json).toHaveBeenCalledWith(mockInteractions);
    });

    it('should handle errors', async () => {
      mockCustomerService.getCustomerInteractions.mockRejectedValue(new Error('DB Error'));

      await customerController.getCustomerInteractions(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch interactions' });
    });
  });

  describe('getCustomerContacts', () => {
    it('should return formatted contacts', async () => {
      req.params.id = '1';
      const mockContacts = [{ id: 1 }, { id: 2 }];
      mockCustomerService.getCustomerById.mockResolvedValue({ id: '1', contacts: [] });
      mockCustomerService.getCustomerContacts.mockResolvedValue(mockContacts);

      await customerController.getCustomerContacts(req, res);

      expect(mockCustomerService.getCustomerById).toHaveBeenCalledWith('1', 'TestUser', 'tenant-1');
      expect(mockCustomerService.getCustomerContacts).toHaveBeenCalledWith('1', 'tenant-1');
      expect(mockFormatter.formatContact).toHaveBeenCalledTimes(2);
      expect(res.json).toHaveBeenCalledWith(mockContacts);
    });

    it('should handle errors', async () => {
      mockCustomerService.getCustomerById.mockResolvedValue({ id: '1', contacts: [] });
      mockCustomerService.getCustomerContacts.mockRejectedValue(new Error('DB Error'));

      await customerController.getCustomerContacts(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch contacts' });
    });

    it('should mask contact fields for non-admin users', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => false);
      mockHasPagePermissionFromReq.mockImplementation(() => false);
      req.params.id = '1';
      req.headers['x-user-role'] = 'member';
      mockCustomerService.getCustomerById.mockResolvedValue({ id: '1', contacts: [] });
      const mockContacts = [{
        id: 1,
        email: 'john.doe@company.org',
        phone: '5551234567'
      }];
      mockCustomerService.getCustomerContacts.mockResolvedValue(mockContacts);

      await customerController.getCustomerContacts(req, res);

      expect(res.json).toHaveBeenCalledWith([{
        id: 1,
        name: '',
        email: 'j*******@c******.org',
        phone: '555*****67'
      }]);
    });

    it('should return 404 when customer access is denied', async () => {
      req.params.id = '404';
      mockCustomerService.getCustomerById.mockResolvedValue(null);

      await customerController.getCustomerContacts(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Customer not found or access denied' });
      expect(mockCustomerService.getCustomerContacts).not.toHaveBeenCalled();
    });
  });

  describe('createCustomer', () => {
    it('should create customer and return 201', async () => {
      req.body = { name: 'New Customer' };
      const createdCustomer = { id: 1, name: 'New Customer' };
      mockCustomerService.createCustomer.mockResolvedValue(createdCustomer);

      await customerController.createCustomer(req, res);

      expect(mockCustomerService.createCustomer).toHaveBeenCalledWith(req.body, 'TestUser', 'tenant-1');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ ...createdCustomer, contacts: [] });
    });

    it('should use "System" if user name header missing', async () => {
      delete req.headers['x-user-name'];
      mockCustomerService.createCustomer.mockResolvedValue({});

      await customerController.createCustomer(req, res);

      expect(mockCustomerService.createCustomer).toHaveBeenCalledWith(req.body, 'System', 'tenant-1');
    });

    it('should handle errors', async () => {
      mockCustomerService.createCustomer.mockRejectedValue(new Error('DB Error'));

      await customerController.createCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create customer' });
    });

    it('should return 403 when non-admin tries to set followingSalesMember', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => false);
      req.headers['x-user-role'] = 'Sales';
      req.body = { name: 'New Customer', followingSalesMember: 'Alice Sales' };

      await customerController.createCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error:
          'Forbidden: Customers API edit and page action Edit Following Sales Field are required to set Following Sales',
      });
      expect(mockCustomerService.createCustomer).not.toHaveBeenCalled();
    });

    it('should return 403 when API edit is granted but Following Sales page action is missing', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => true);
      mockHasPagePermissionFromReq.mockImplementation((r, key) => key !== 'PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT');
      req.body = { name: 'New Customer', followingSalesMember: 'Alice Sales' };

      await customerController.createCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockCustomerService.createCustomer).not.toHaveBeenCalled();
    });
  });

  describe('batchCreateCustomers', () => {
    it('should batch create customers and return 201', async () => {
      req.body = [{ name: 'C1' }, { name: 'C2' }];
      const createdCustomers = [{ id: 1 }, { id: 2 }];
      mockCustomerService.batchCreateCustomers.mockResolvedValue(createdCustomers);

      await customerController.batchCreateCustomers(req, res);

      expect(mockCustomerService.batchCreateCustomers).toHaveBeenCalledWith(req.body, 'TestUser', 'tenant-1');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ count: 2, message: 'Batch creation successful' });
    });

    it('should use "System" if user name header missing', async () => {
      delete req.headers['x-user-name'];
      req.body = [{ name: 'C1' }];
      mockCustomerService.batchCreateCustomers.mockResolvedValue([]);

      await customerController.batchCreateCustomers(req, res);

      expect(mockCustomerService.batchCreateCustomers).toHaveBeenCalledWith(req.body, 'System', 'tenant-1');
    });

    it('should return 400 for invalid batch data (not array)', async () => {
      req.body = { not: 'array' };
      
      await customerController.batchCreateCustomers(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid batch data' });
    });

    it('should return 400 for empty batch data', async () => {
      req.body = [];
      
      await customerController.batchCreateCustomers(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid batch data' });
    });

    it('should handle errors', async () => {
      req.body = [{ name: 'C1' }];
      mockCustomerService.batchCreateCustomers.mockRejectedValue(new Error('DB Error'));

      await customerController.batchCreateCustomers(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create customers' });
    });

    it('should return 403 when batch includes followingSalesMember without Following Sales page action', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => true);
      mockHasPagePermissionFromReq.mockImplementation((r, key) => key !== 'PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT');
      req.body = [{ name: 'C1', followingSalesMember: 'Bob' }];

      await customerController.batchCreateCustomers(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockCustomerService.batchCreateCustomers).not.toHaveBeenCalled();
    });
  });

  describe('updateCustomer', () => {
    it('should update customer', async () => {
      req.params.id = '1';
      req.body = { name: 'Updated' };
      const updatedCustomer = { id: 1, name: 'Updated' };
      mockCustomerService.updateCustomer.mockResolvedValue(updatedCustomer);

      await customerController.updateCustomer(req, res);

      expect(mockCustomerService.updateCustomer).toHaveBeenCalledWith('1', req.body, 'TestUser', undefined, true, 'tenant-1');
      expect(res.json).toHaveBeenCalledWith({ ...updatedCustomer, contacts: [] });
    });

    it('should use "System" if user name header missing', async () => {
      req.params.id = '1';
      delete req.headers['x-user-name'];
      mockCustomerService.updateCustomer.mockResolvedValue({});

      await customerController.updateCustomer(req, res);

      expect(mockCustomerService.updateCustomer).toHaveBeenCalledWith('1', req.body, 'System', undefined, true, 'tenant-1');
    });

    it('should handle errors', async () => {
      mockCustomerService.updateCustomer.mockRejectedValue(new Error('DB Error'));

      await customerController.updateCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update customer' });
    });

    it('should return 403 for following sales ACL violations', async () => {
      const err = new Error('Forbidden: only admins can modify following sales');
      err.statusCode = 403;
      mockCustomerService.updateCustomer.mockRejectedValue(err);

      await customerController.updateCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Forbidden: only admins can modify following sales' });
    });

    it('should pass canEditFollowing false when Following Sales page action is missing', async () => {
      mockHasApiPermissionFromReq.mockImplementation(() => true);
      mockHasPagePermissionFromReq.mockImplementation((r, key) => key !== 'PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT');
      req.params.id = '1';
      req.body = { companyName: 'X' };
      mockCustomerService.updateCustomer.mockResolvedValue({ id: 1 });

      await customerController.updateCustomer(req, res);

      expect(mockCustomerService.updateCustomer).toHaveBeenCalledWith('1', req.body, 'TestUser', undefined, false, 'tenant-1');
    });
  });

  describe('addContact', () => {
    it('should add contact and return 201', async () => {
      req.params.id = '1';
      req.body = { name: 'Contact' };
      const newContact = { id: 1, name: 'Contact' };
      mockCustomerService.addContact.mockResolvedValue(newContact);

      await customerController.addContact(req, res);

      expect(mockCustomerService.addContact).toHaveBeenCalledWith('1', req.body, 'TestUser', undefined, true, 'tenant-1');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(newContact);
    });

    it('should use "System" if user name header missing', async () => {
      req.params.id = '1';
      delete req.headers['x-user-name'];
      mockCustomerService.addContact.mockResolvedValue({});

      await customerController.addContact(req, res);

      expect(mockCustomerService.addContact).toHaveBeenCalledWith('1', req.body, 'System', undefined, true, 'tenant-1');
    });

    it('should handle errors', async () => {
      mockCustomerService.addContact.mockRejectedValue(new Error('DB Error'));

      await customerController.addContact(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to add contact' });
    });

    it('should return 403 for following member ACL violations', async () => {
      const err = new Error('Forbidden: only admins can modify following member');
      err.statusCode = 403;
      mockCustomerService.addContact.mockRejectedValue(err);

      await customerController.addContact(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Forbidden: only admins can modify following member' });
    });
  });

  describe('customer follow-ups', () => {
    it('should list follow-ups', async () => {
      req.params.id = '1';
      mockCustomerService.getCustomerFollowUps.mockResolvedValue([{
        id: 1,
        customer_id: 1,
        type: 'Update',
        description: '<p>x</p>',
        created_by: 'TestUser',
        created_at: new Date(),
        updated_at: new Date()
      }]);

      await customerController.getCustomerFollowUps(req, res);

      expect(mockCustomerService.getCustomerFollowUps).toHaveBeenCalledWith('1', 'tenant-1');
      expect(res.json).toHaveBeenCalled();
    });

    it('should create follow-up with 201', async () => {
      req.params.id = '1';
      req.body = { type: 'Issue', description: '<p>desc</p>' };
      mockCustomerService.createCustomerFollowUp.mockResolvedValue({
        id: 2,
        customer_id: 1,
        type: 'Issue',
        description: '<p>desc</p>',
        created_by: 'TestUser',
        created_at: new Date(),
        updated_at: new Date()
      });

      await customerController.createCustomerFollowUp(req, res);

      expect(mockCustomerService.createCustomerFollowUp).toHaveBeenCalledWith('1', req.body, 'TestUser', 'tenant-1');
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('should reject create follow-up without description', async () => {
      req.params.id = '1';
      req.body = { type: 'Update' };

      await customerController.createCustomerFollowUp(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Description is required' });
    });

    it('should update follow-up', async () => {
      req.params.id = '1';
      req.params.followUpId = '2';
      req.body = { type: 'Milestone', description: '<p>new</p>' };
      mockCustomerService.updateCustomerFollowUp.mockResolvedValue({
        id: 2,
        customer_id: 1,
        type: 'Milestone',
        description: '<p>new</p>',
        created_by: 'TestUser',
        created_at: new Date(),
        updated_at: new Date()
      });

      await customerController.updateCustomerFollowUp(req, res);

      expect(mockCustomerService.updateCustomerFollowUp).toHaveBeenCalledWith('1', '2', req.body, 'TestUser', 'tenant-1');
      expect(res.json).toHaveBeenCalled();
    });

    it('should delete follow-up', async () => {
      req.params.id = '1';
      req.params.followUpId = '2';
      mockCustomerService.deleteCustomerFollowUp.mockResolvedValue({ message: 'Follow-up deleted successfully' });

      await customerController.deleteCustomerFollowUp(req, res);

      expect(mockCustomerService.deleteCustomerFollowUp).toHaveBeenCalledWith('1', '2', 'TestUser', 'tenant-1');
      expect(res.json).toHaveBeenCalledWith({ message: 'Follow-up deleted successfully' });
    });
  });

  describe('deleteCustomer', () => {
    it('should delete customer', async () => {
      req.params.id = '1';
      req.headers['x-user-role'] = 'Admin';
      const result = { success: true };
      mockCustomerService.deleteCustomer.mockResolvedValue(result);

      await customerController.deleteCustomer(req, res);

      expect(mockCustomerService.deleteCustomer).toHaveBeenCalledWith('1', 'TestUser', 'tenant-1');
      expect(res.json).toHaveBeenCalledWith(result);
    });

    it('should use "System" if user name header missing', async () => {
      req.params.id = '1';
      req.headers['x-user-role'] = 'Admin';
      mockCustomerService.deleteCustomer.mockResolvedValue({ success: true });
      delete req.headers['x-user-name'];

      await customerController.deleteCustomer(req, res);

      expect(mockCustomerService.deleteCustomer).toHaveBeenCalledWith('1', 'System', 'tenant-1');
    });

    it('should return 404 if customer not found', async () => {
      req.headers['x-user-role'] = 'Admin';
      mockCustomerService.deleteCustomer.mockRejectedValue(new Error('Customer not found'));

      await customerController.deleteCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Customer not found' });
    });

    it('should handle other errors', async () => {
      req.headers['x-user-role'] = 'Admin';
      mockCustomerService.deleteCustomer.mockRejectedValue(new Error('DB Error'));

      await customerController.deleteCustomer(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete customer' });
    });

    it('should return 403 when PAGE_CUSTOMERS_RECORD_DELETE absent', async () => {
      mockHasPagePermissionFromReq.mockImplementation((req, key) => key !== 'PAGE_CUSTOMERS_RECORD_DELETE');
      req.params.id = '1';
      req.headers['x-user-role'] = 'Admin';
      mockCustomerService.deleteCustomer.mockResolvedValue({ success: true });

      await customerController.deleteCustomer(req, res);

      expect(mockCustomerService.deleteCustomer).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Forbidden: page permission required to delete customer records',
      });
    });
  });
});
