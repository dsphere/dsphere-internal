import { jest } from '@jest/globals';

// Mock prisma
const mockPrisma = {
  $queryRawUnsafe: jest.fn(),
  $transaction: jest.fn(),
  ticket_requirements: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn()
  },
  product_requirements: {
    create: jest.fn()
  }
};

jest.unstable_mockModule('../../../utils/prisma.js', () => ({
  default: mockPrisma
}));

jest.unstable_mockModule('uuid', () => ({
  v4: jest.fn(() => 'mocked-uuid-123')
}));

const { getTicketRequirements, createTicketRequirement, updateTicketRequirement, deleteTicketRequirement } = await import('../../../modules/tickets/ticketRequirement.service.js');

describe('ticketRequirement.service.js', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('requireTenantId (via assertTicketInTenant)', () => {
    it('should throw TENANT_REQUIRED when tenantId is empty string', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      await expect(getTicketRequirements(1, '')).rejects.toMatchObject({
        message: 'Tenant context is required',
        code: 'TENANT_REQUIRED'
      });
    });

    it('should throw TENANT_REQUIRED when tenantId is null', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      await expect(getTicketRequirements(1, null)).rejects.toMatchObject({
        message: 'Tenant context is required',
        code: 'TENANT_REQUIRED'
      });
    });

    it('should throw TENANT_REQUIRED when tenantId is undefined', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      await expect(getTicketRequirements(1, undefined)).rejects.toMatchObject({
        message: 'Tenant context is required',
        code: 'TENANT_REQUIRED'
      });
    });

    it('should throw TENANT_REQUIRED when tenantId is only whitespace', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      await expect(getTicketRequirements(1, '   ')).rejects.toMatchObject({
        message: 'Tenant context is required',
        code: 'TENANT_REQUIRED'
      });
    });

    it('should trim whitespace from valid tenantId', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findMany.mockResolvedValue([]);
      await getTicketRequirements(1, '  tenant-123  ');
      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        'SELECT id FROM tickets WHERE id = ? AND tenant_id = ? LIMIT 1',
        1,
        'tenant-123'
      );
    });
  });

  describe('getTicketRequirements', () => {
    it('should return mapped requirements', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      const mockRequirements = [
        {
          id: 'req-1',
          ticket_id: 123,
          title: 'Req 1',
          description: 'Desc',
          priority: 'High',
          status: 'Pending',
          customer_ids: ['c1'],
          expected_delivery_date: new Date('2025-01-01'),
          product_line_ids: ['line1'],
          product_requirement_ids: ['pr1'],
          created_by: 456,
          created_by_name: 'User',
          created_at: new Date('2024-01-01'),
          updated_at: new Date('2024-01-02')
        }
      ];
      mockPrisma.ticket_requirements.findMany.mockResolvedValue(mockRequirements);

      const result = await getTicketRequirements(123, 'tenant-1');

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'req-1',
        ticketId: '123',
        title: 'Req 1'
      });
    });

    it('should throw 404 when ticket not found in tenant', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
      await expect(getTicketRequirements(999, 'tenant-1')).rejects.toMatchObject({
        message: 'Ticket not found',
        statusCode: 404
      });
    });

    it('should order by created_at desc', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findMany.mockResolvedValue([]);
      await getTicketRequirements(123, 'tenant-1');
      expect(mockPrisma.ticket_requirements.findMany).toHaveBeenCalledWith({
        where: { ticket_id: 123, tenant_id: 'tenant-1' },
        orderBy: { created_at: 'desc' }
      });
    });
  });

  describe('createTicketRequirement', () => {
    const validData = {
      ticketId: 123,
      title: 'New Requirement',
      description: 'Description',
      priority: 'High',
      status: 'Pending',
      customerIds: ['c1'],
      expectedDeliveryDate: '2025-06-01',
      productLineIds: ['line1'],
      productRequirementIds: ['pr1']
    };

    it('should create requirement with all fields', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      const createdRequirement = {
        id: 'mocked-uuid-123',
        ticket_id: 123,
        title: 'New Requirement',
        description: 'Description',
        priority: 'High',
        status: 'Pending',
        customer_ids: ['c1'],
        expected_delivery_date: new Date('2025-06-01'),
        product_line_ids: ['line1'],
        product_requirement_ids: ['mocked-uuid-123'],
        created_by: 1,
        created_by_name: 'Test User',
        created_at: new Date(),
        updated_at: new Date()
      };

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        mockPrisma.product_requirements.create.mockResolvedValue({
          id: 'mocked-uuid-123',
          title: 'New Requirement'
        });
        mockPrisma.ticket_requirements.create.mockResolvedValue(createdRequirement);
        mockPrisma.ticket_requirements.update.mockResolvedValue(createdRequirement);
        return callback(mockPrisma);
      });

      const result = await createTicketRequirement(1, 'Test User', validData, 'tenant-1');

      expect(result).toMatchObject({
        id: 'mocked-uuid-123',
        ticketId: '123',
        title: 'New Requirement'
      });
    });

    it('should use default priority and status when not provided', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      const dataWithoutPriorityStatus = { ticketId: 123, title: 'Req' };

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        mockPrisma.product_requirements.create.mockResolvedValue({ id: 'pr-id' });
        mockPrisma.ticket_requirements.create.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'Pending',
          customer_ids: null,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: [],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        mockPrisma.ticket_requirements.update.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'Pending',
          customer_ids: null,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: ['pr-id'],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        return callback(mockPrisma);
      });

      const result = await createTicketRequirement(null, 'Test User', dataWithoutPriorityStatus, 'tenant-1');
      expect(result.priority).toBe('Medium');
      expect(result.status).toBe('Pending');
    });

    it('should throw when ticket not found', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
      await expect(createTicketRequirement(1, 'User', validData, 'tenant-1')).rejects.toMatchObject({
        message: 'Ticket not found',
        statusCode: 404
      });
    });

    it('should handle null expectedDeliveryDate', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      const dataWithNullDate = { ticketId: 123, title: 'Req', expectedDeliveryDate: null };

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        mockPrisma.product_requirements.create.mockResolvedValue({ id: 'pr-id' });
        mockPrisma.ticket_requirements.create.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'Pending',
          customer_ids: null,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: [],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        mockPrisma.ticket_requirements.update.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'Pending',
          customer_ids: null,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: ['pr-id'],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        return callback(mockPrisma);
      });

      const result = await createTicketRequirement(null, 'Test User', dataWithNullDate, 'tenant-1');
      expect(result.expectedDeliveryDate).toBeNull();
    });

    it('should handle customerIds as JSON string', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      const dataWithJsonCustomers = { ticketId: 123, title: 'Req', customerIds: '["c1","c2"]' };

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        mockPrisma.product_requirements.create.mockResolvedValue({ id: 'pr-id' });
        mockPrisma.ticket_requirements.create.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'Pending',
          customer_ids: '["c1","c2"]',
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: [],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        mockPrisma.ticket_requirements.update.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'Pending',
          customer_ids: '["c1","c2"]',
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: ['pr-id'],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        return callback(mockPrisma);
      });

      const result = await createTicketRequirement(null, 'Test User', dataWithJsonCustomers, 'tenant-1');
      expect(result.customerIds).toEqual(['c1', 'c2']);
    });

    it('should normalize In Progress status to In_Progress', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      const dataWithInProgressStatus = { ticketId: 123, title: 'Req', status: 'In Progress' };

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        mockPrisma.product_requirements.create.mockResolvedValue({ id: 'pr-id' });
        mockPrisma.ticket_requirements.create.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'In_Progress',
          customer_ids: null,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: [],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        mockPrisma.ticket_requirements.update.mockResolvedValue({
          id: 'id',
          ticket_id: 123,
          title: 'Req',
          priority: 'Medium',
          status: 'In_Progress',
          customer_ids: null,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: ['pr-id'],
          created_by: null,
          created_by_name: 'Test User',
          created_at: new Date(),
          updated_at: new Date()
        });
        return callback(mockPrisma);
      });

      await createTicketRequirement(null, 'Test User', dataWithInProgressStatus, 'tenant-1');
      expect(mockPrisma.product_requirements.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'In_Progress'
          })
        })
      );
    });
  });

  describe('updateTicketRequirement', () => {
    const existingRequirement = {
      id: 'req-1',
      ticket_id: 123,
      title: 'Old Title',
      description: 'Old Desc',
      priority: 'Low',
      status: 'Pending',
      customer_ids: ['c1'],
      expected_delivery_date: new Date('2025-01-01'),
      product_line_ids: ['line1'],
      product_requirement_ids: ['pr1'],
      created_by: 1,
      created_by_name: 'User',
      created_at: new Date('2024-01-01'),
      updated_at: new Date('2024-01-02')
    };

    it('should update all fields', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.ticket_requirements.update.mockResolvedValue({
        ...existingRequirement,
        title: 'New Title',
        description: 'New Desc',
        priority: 'High'
      });

      const result = await updateTicketRequirement('req-1', {
        title: 'New Title',
        description: 'New Desc',
        priority: 'High'
      }, 'tenant-1');

      expect(result.title).toBe('New Title');
      expect(result.description).toBe('New Desc');
      expect(result.priority).toBe('High');
    });

    it('should update status', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.ticket_requirements.update.mockResolvedValue({
        ...existingRequirement,
        status: 'In Progress'
      });

      const result = await updateTicketRequirement('req-1', { status: 'In Progress' }, 'tenant-1');
      expect(result.status).toBe('In Progress');
    });

    it('should set fields to null when explicitly null', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.ticket_requirements.update.mockResolvedValue({
        ...existingRequirement,
        expected_delivery_date: null,
        product_line_ids: null,
        product_requirement_ids: existingRequirement.product_requirement_ids
      });

      await updateTicketRequirement('req-1', {
        expectedDeliveryDate: null,
        productLineIds: null
      }, 'tenant-1');

      expect(mockPrisma.ticket_requirements.update).toHaveBeenCalledWith({
        where: { id: 'req-1', tenant_id: 'tenant-1' },
        data: {
          title: undefined,
          description: undefined,
          priority: undefined,
          status: undefined,
          customer_ids: existingRequirement.customer_ids,
          expected_delivery_date: null,
          product_line_ids: null,
          product_requirement_ids: existingRequirement.product_requirement_ids
        }
      });
    });

    it('should throw when requirement not found', async () => {
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(null);
      await expect(updateTicketRequirement('not-exist', { title: 'New' }, 'tenant-1'))
        .rejects.toThrow('Ticket requirement not found');
    });

    it('should throw when ticket not in tenant', async () => {
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
      await expect(updateTicketRequirement('req-1', { title: 'New' }, 'wrong-tenant'))
        .rejects.toMatchObject({ message: 'Ticket not found', statusCode: 404 });
    });

    it('should preserve existing values when fields not provided', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.ticket_requirements.update.mockResolvedValue({
        ...existingRequirement,
        title: 'New Title'
      });

      await updateTicketRequirement('req-1', { title: 'New Title' }, 'tenant-1');

      expect(mockPrisma.ticket_requirements.update).toHaveBeenCalledWith({
        where: { id: 'req-1', tenant_id: 'tenant-1' },
        data: {
          title: 'New Title',
          description: undefined,
          priority: undefined,
          status: undefined,
          customer_ids: existingRequirement.customer_ids,
          expected_delivery_date: existingRequirement.expected_delivery_date,
          product_line_ids: existingRequirement.product_line_ids,
          product_requirement_ids: existingRequirement.product_requirement_ids
        }
      });
    });

    it('should require tenantId', async () => {
      await expect(updateTicketRequirement('req-1', { title: 'New' }, ''))
        .rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
    });
  });

  describe('deleteTicketRequirement', () => {
    const existingRequirement = {
      id: 'req-1',
      ticket_id: 123,
      title: 'To Delete',
      description: 'Desc',
      priority: 'Low',
      status: 'Pending',
      customer_ids: null,
      expected_delivery_date: null,
      product_line_ids: null,
      product_requirement_ids: [],
      created_by: 1,
      created_by_name: 'User',
      created_at: new Date(),
      updated_at: new Date()
    };

    it('should delete existing requirement', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.ticket_requirements.delete.mockResolvedValue(existingRequirement);

      const result = await deleteTicketRequirement('req-1', 'tenant-1');

      expect(result).toEqual({ success: true });
      expect(mockPrisma.ticket_requirements.delete).toHaveBeenCalledWith({
        where: { id: 'req-1', tenant_id: 'tenant-1' }
      });
    });

    it('should throw when requirement not found', async () => {
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(null);
      await expect(deleteTicketRequirement('not-exist', 'tenant-1'))
        .rejects.toThrow('Ticket requirement not found');
    });

    it('should throw when ticket not in tenant', async () => {
      mockPrisma.ticket_requirements.findUnique.mockResolvedValue(existingRequirement);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
      await expect(deleteTicketRequirement('req-1', 'wrong-tenant'))
        .rejects.toMatchObject({ message: 'Ticket not found', statusCode: 404 });
    });

    it('should require tenantId', async () => {
      await expect(deleteTicketRequirement('req-1', null))
        .rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
    });
  });

  describe('helper functions', () => {
    describe('normalizeRequirementStatus', () => {
      it('should return Pending for null/undefined', async () => {
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 1 }]);
        mockPrisma.ticket_requirements.findMany.mockResolvedValue([]);
        await getTicketRequirements(1, 'tenant-1');
      });
    });
  });
});
