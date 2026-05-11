import { jest } from '@jest/globals';

const mockPrisma = {
  customers: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
  },
  users: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
  },
};

const mockTicketService = {
  createTicket: jest.fn(),
};

jest.unstable_mockModule('../../../utils/prisma.js', () => ({ default: mockPrisma }));
jest.unstable_mockModule('../../../modules/tickets/ticket.service.js', () => mockTicketService);
jest.unstable_mockModule('../../../utils/aiModelHelper.js', () => ({
  getActiveAiModel: jest.fn(),
  callAiModel: jest.fn(),
}));

const { executeTool } = await import('../../../utils/aiTools.js');

describe('aiTools executeTool person mention normalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('create_ticket strips assignee/watchers prefixes and suffixes', async () => {
    mockPrisma.customers.findFirst.mockResolvedValue({ id: 1, company_name: 'Acme' });
    mockPrisma.customers.findMany.mockResolvedValue([]);

    mockPrisma.users.findFirst.mockImplementation(async (arg) => {
      const v = arg?.where?.name?.equals;
      if (v === '张三') return { id: 9, name: '张三' };
      if (v === '李四') return { id: 10, name: '李四' };
      return null;
    });
    mockPrisma.users.findMany.mockResolvedValue([]);

    mockTicketService.createTicket.mockResolvedValue({ id: 100, title: 'T' });

    const result = await executeTool(
      'create_ticket',
      {
        title: 'T',
        description: 'D',
        customer_name: 'Acme',
        assigned_to_name: '分配给张三处理',
        watcher_names: ['抄送李四'],
      },
      { userId: '5', userName: 'Tester' }
    );

    expect(mockPrisma.users.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: { equals: '张三' } } })
    );
    expect(mockPrisma.users.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: { equals: '李四' } } })
    );
    expect(mockTicketService.createTicket).toHaveBeenCalledWith(
      '5',
      'Tester',
      'ai_assistant',
      expect.objectContaining({
        customerId: 1,
        assignedTo: 9,
        watcherIds: [10],
      })
    );
    expect(String(result)).toContain('已创建工单');
  });

  test('create_ticket handles @mentions in assignee', async () => {
    mockPrisma.customers.findFirst.mockResolvedValue({ id: 1, company_name: 'Acme' });
    mockPrisma.customers.findMany.mockResolvedValue([]);

    mockPrisma.users.findFirst.mockImplementation(async (arg) => {
      const v = arg?.where?.name?.equals;
      if (v === '张三') return { id: 9, name: '张三' };
      return null;
    });
    mockPrisma.users.findMany.mockResolvedValue([]);

    mockTicketService.createTicket.mockResolvedValue({ id: 101, title: 'T' });

    await executeTool(
      'create_ticket',
      {
        title: 'T',
        description: 'D',
        customer_name: 'Acme',
        assigned_to_name: '负责人：@张三',
      },
      { userId: '5', userName: 'Tester' }
    );

    expect(mockPrisma.users.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: { equals: '张三' } } })
    );
  });

  test('handles missing customer gracefully', async () => {
    mockPrisma.customers.findFirst.mockResolvedValue(null);
    mockPrisma.customers.findMany.mockResolvedValue([]);
    mockPrisma.users.findMany.mockResolvedValue([]);

    const result = await executeTool(
      'create_ticket',
      { title: 'T', customer_name: 'NonExistent' },
      { userId: '5', userName: 'Tester' }
    );
    expect(result).toBeDefined();
  });

  test('handles empty tool arguments', async () => {
    mockPrisma.customers.findMany.mockResolvedValue([]);
    mockPrisma.users.findMany.mockResolvedValue([]);

    const result = await executeTool('create_ticket', {}, { userId: '5', userName: 'Tester' });
    expect(result).toBeDefined();
  });
});

