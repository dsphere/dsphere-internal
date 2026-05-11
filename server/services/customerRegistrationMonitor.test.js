import { jest } from '@jest/globals';

const mockPrisma = {
  roles: {
    findMany: jest.fn()
  },
  users: {
    findMany: jest.fn()
  },
  customers: {
    create: jest.fn(),
    findFirst: jest.fn()
  },
  contacts: {
    create: jest.fn()
  },
  customer_addresses: {
    create: jest.fn()
  },
  system_settings: {
    findMany: jest.fn()
  }
};

const mockSendEmail = jest.fn();
const mockCreateNotification = jest.fn();
const mockListEnabledRegistrationMailConfigsForMonitor = jest.fn();

jest.unstable_mockModule('imap', () => ({
  default: class MockImap {}
}));
jest.unstable_mockModule('mailparser', () => ({
  simpleParser: jest.fn()
}));
jest.unstable_mockModule('../utils/prisma.js', () => ({
  default: mockPrisma
}));
jest.unstable_mockModule('../encryption.js', () => ({
  decrypt: jest.fn()
}));
jest.unstable_mockModule('../utils/aiModelHelper.js', () => ({
  getActiveAiModel: jest.fn(),
  callAiModelForJson: jest.fn()
}));
jest.unstable_mockModule('../utils/aiPrompts.js', () => ({
  getCustomerExtractionPrompt: jest.fn()
}));
jest.unstable_mockModule('../emailService.js', () => ({
  sendEmail: mockSendEmail
}));
jest.unstable_mockModule('../modules/notifications/notification.service.js', () => ({
  createNotification: mockCreateNotification
}));
jest.unstable_mockModule('../modules/customers/customerRegistrationMailConfig.service.js', () => ({
  listEnabledRegistrationMailConfigsForMonitor: mockListEnabledRegistrationMailConfigsForMonitor
}));

const monitorService = await import('./customerRegistrationMonitor.js');

describe('customerRegistrationMonitor notifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves unique admin recipient emails', async () => {
    mockPrisma.roles.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    mockPrisma.users.findMany.mockResolvedValue([
      { id: 11, email: 'admin-1@company.com' },
      { id: 12, email: 'admin-2@company.com' },
      { id: 13, email: 'admin-1@company.com' },
      { id: 14, email: 'invalid-email' }
    ]);

    const recipients = await monitorService.getAdminNotificationRecipients('tenant-a');

    expect(mockPrisma.roles.findMany).toHaveBeenCalled();
    expect(mockPrisma.users.findMany).toHaveBeenCalled();
    expect(recipients).toEqual(['admin-1@company.com', 'admin-2@company.com']);
  });

  it('sends notification emails to all admin recipients', async () => {
    mockPrisma.roles.findMany.mockResolvedValue([{ id: 1 }]);
    mockPrisma.users.findMany.mockResolvedValue([
      { id: 21, email: 'admin-a@company.com' },
      { id: 22, email: 'admin-b@company.com' }
    ]);
    mockSendEmail.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(1001);

    await monitorService.notifyAdminsOfAutoCreatedCustomer(
      { id: 55, company_name: 'Acme Robotics', industry: 'AI', website: 'https://acme.example.com' },
      { contactPerson: 'Jane', email: 'jane@acme.example.com', phone: '+1-555-0100' },
      'tenant-a'
    );

    expect(mockSendEmail).toHaveBeenCalledTimes(2);
    expect(mockSendEmail).toHaveBeenCalledWith(
      'admin-a@company.com',
      expect.stringContaining('Acme Robotics'),
      expect.stringContaining('New Customer Auto-Created From Email')
    );
    expect(mockSendEmail).toHaveBeenCalledWith(
      'admin-b@company.com',
      expect.stringContaining('Acme Robotics'),
      expect.any(String)
    );
    expect(mockCreateNotification).toHaveBeenCalledTimes(2);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      21,
      'info',
      'New Customer Auto-Created',
      expect.stringContaining('Acme Robotics'),
      '/customers?customerId=55',
      expect.objectContaining({ customer_id: 55 })
    );
  });

  it('creates customer from email registration and notifies admins', async () => {
    mockPrisma.customers.create.mockResolvedValue({
      id: 77,
      company_name: 'NewCo',
      industry: 'Other',
      website: null
    });
    mockPrisma.contacts.create.mockResolvedValue({ id: 201 });
    mockPrisma.customer_addresses.create.mockResolvedValue({ id: 301 });
    mockPrisma.roles.findMany.mockResolvedValue([{ id: 1 }]);
    mockPrisma.users.findMany.mockResolvedValue([{ id: 31, email: 'admin@company.com' }]);
    mockSendEmail.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(1002);

    const result = await monitorService.createCustomerFromEmailRegistration(
      {
        companyName: 'NewCo',
        industry: 'Other',
        email: 'hello@newco.com',
        contactPerson: 'Owner',
        address: '1 Main Street'
      },
      { tenantId: 'tenant-a', productLineId: 'pl-1' }
    );

    expect(result.id).toBe(77);
    expect(mockPrisma.customers.create).toHaveBeenCalled();
    expect(mockPrisma.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenant_id: 'tenant-a',
          product_line_id: 'pl-1'
        })
      })
    );
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockSendEmail.mock.calls[0][1]).toContain('NewCo');
  });
});
