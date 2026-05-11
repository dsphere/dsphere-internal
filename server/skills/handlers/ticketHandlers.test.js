import { jest } from '@jest/globals';

const mockTicketService = {
  getTicketsV2: jest.fn(),
  getTicketById: jest.fn(),
  updateTicket: jest.fn(),
};

const mockPrisma = {
  ticket_watchers: {
    findMany: jest.fn(),
  },
  tickets: {
    findMany: jest.fn(),
  },
  customers: {
    findMany: jest.fn(),
  },
};

jest.unstable_mockModule('../../modules/tickets/ticket.service.js', () => mockTicketService);
jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));

const ticketHandlers = await import('./ticketHandlers.js');

describe('ticketHandlers', () => {
  const baseCtx = {
    tenantId: 'tenant-a',
    userId: '7',
    userName: 'Tester',
    pageAccess: ['API_TICKETS_READ', 'API_TICKETS_EDIT'],
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('list_my_tickets supports ownership=all without assignee/creator restriction', async () => {
    mockTicketService.getTicketsV2.mockResolvedValueOnce({
      data: [{ id: '1001', title: 'Test ticket' }],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });

    const result = await ticketHandlers.list_my_tickets({ ownership: 'all' }, baseCtx);

    expect(mockTicketService.getTicketsV2).toHaveBeenCalledWith(
      expect.objectContaining({
        assigneeIds: [],
        createdByIds: [],
      }),
      'tenant-a'
    );
    expect(result.data.tickets).toHaveLength(1);
  });

  test('update_ticket allows editing non-involved ticket when user has edit permission', async () => {
    mockTicketService.getTicketById.mockResolvedValueOnce({
      id: '1002',
      customerId: '10',
      title: 'Non-involved ticket',
      description: '',
      status: 'Open',
      priority: 'Medium',
      category: null,
      affectRange: null,
      assignedTo: '2',
      createdBy: '3',
      watcherIds: [],
    });
    mockTicketService.updateTicket.mockResolvedValueOnce({
      id: '1002',
      assignedTo: '7',
    });

    const result = await ticketHandlers.update_ticket(
      { ticketId: '1002', assignedTo: '7', customerId: '10' },
      baseCtx
    );

    expect(mockTicketService.updateTicket).toHaveBeenCalled();
    expect(result.data.ticket).toBeTruthy();
  });
});
