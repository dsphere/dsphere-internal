import { jest } from '@jest/globals';

const mockPrisma = {
  users: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  customers: {
    count: jest.fn(),
    findMany: jest.fn(),
  },
  orders: {
    aggregate: jest.fn(),
  },
  roles: {
    findUnique: jest.fn().mockImplementation(({ where }) => {
      if (where.name === 'Admin') return Promise.resolve({ id: 1, name: 'Admin', permissions: ['dashboard'] });
      if (where.name === 'LoggedInUser') return Promise.resolve({ id: 5, name: 'LoggedInUser', permissions: [] });
      if (where.name === 'Sales') return Promise.resolve({ id: 2, name: 'Sales', permissions: [] });
      return Promise.resolve(null);
    }),
    findMany: jest.fn(),
  },
  login_codes: {
    findFirst: jest.fn(),
    deleteMany: jest.fn()
  },
  $queryRawUnsafe: jest.fn(),
  $executeRawUnsafe: jest.fn(),

  $transaction: jest.fn((callback) => callback(mockPrisma)),
};

const mockNotifyNewMember = jest.fn();
const mockLogAction = jest.fn();
const mockPool = {
  query: jest.fn(),
  execute: jest.fn(),
};

const mockCheckMemberLimit = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

jest.unstable_mockModule('../billing/billing.service.js', () => ({
  checkMemberLimit: (...args) => mockCheckMemberLimit(...args),
}));

jest.unstable_mockModule('./member.notifications.js', () => ({
  notifyNewMember: mockNotifyNewMember,
}));

jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: mockLogAction,
}));

jest.unstable_mockModule('../../db.js', () => ({
  default: mockPool,
}));

const {
  getAllMembers,
  createMember,
  updateMember,
  deleteMember
} = await import('./member.service.js');

/** createMember / withTenantId requires a tenant in this codebase */
const TEST_TENANT_ID = 'test-tenant-id';

describe('Member Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCheckMemberLimit.mockResolvedValue({ allowed: true, current: 0, max: 10 });
    mockPool.query.mockResolvedValue([[]]);
    mockPool.execute.mockResolvedValue([[{ id: 1, name: 'Admin', permissions: JSON.stringify(['dashboard']) }]]);
    mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
    mockPrisma.$executeRawUnsafe.mockResolvedValue(0);
    mockPrisma.users.findUnique.mockResolvedValue({ id: 99, email: 'admin@example.com', role_ids: '[1]' });
    mockPrisma.roles.findMany.mockResolvedValue([{ id: 1, name: 'Admin', permissions: JSON.stringify(['dashboard']) }]);
    mockPrisma.login_codes.findFirst.mockResolvedValue({ id: 1, email: 'admin@example.com', code: '123456' });
    mockPrisma.login_codes.deleteMany.mockResolvedValue({ count: 1 });
    mockPrisma.users.findFirst.mockImplementation((opts) => mockPrisma.users.findUnique(opts));
  });

  describe('getAllMembers', () => {
    test('should return formatted members with stats', async () => {
      mockPrisma.users.findMany.mockResolvedValue([
        {
          id: 1,
          name: 'Test User',
          email: 'test@example.com',
          role_ids: '[1]',
          title: 'Manager',
          teams_users_team_idToteams: { name: 'Engineering' }
        },
        {
          id: 2,
          name: 'Bad Role User',
          role_ids: 123, // Invalid role_ids type (number)
        },
        {
          id: 3,
          name: 'String Perm User',
          role_ids: '[1]',
        }
      ]);
      mockPrisma.roles.findMany.mockResolvedValue([
        { id: 1, name: 'Admin', permissions: JSON.stringify(['dashboard']) } // Permissions as string
      ]);
      mockPrisma.customers.count.mockResolvedValue(5);
      mockPrisma.customers.findMany.mockResolvedValue([{ id: 101 }]);
      mockPrisma.orders.aggregate.mockResolvedValue({ _sum: { total_price: 1000 } });

      const result = await getAllMembers(TEST_TENANT_ID);

      expect(result).toHaveLength(3);
      expect(result[0]).toMatchObject({
        name: 'Test User',
        activeClients: 5,
        totalRevenue: 1000,
        teamName: 'Engineering',
        roles: ['Admin']
      });
      // Check invalid role_ids handling
      expect(result[1].roles).toEqual([]);
      // Check string permissions parsing
      expect(result[2].pageAccess).toContain('dashboard');
    });

    test('should handle edge cases in data mapping', async () => {
      mockPrisma.users.findMany.mockResolvedValue([
        {
          id: 1,
          name: 'Manager User',
          email: 'm@e.com',
          role_ids: 'invalid-json', // Triggers catch block
          manager_id: 99,
          team_id: 88,
          users: { name: 'Big Boss' }, // Manager relation
          teams_users_team_idToteams: { name: 'Core Team' } // Team relation
        },
        {
          id: 2,
          name: 'Bool Role User',
          role_ids: true, // Triggers !Array -> typeof != number -> []
        },
        {
            id: 3,
            name: 'Null Revenue User',
            role_ids: '[1]'
        },
        {
            id: 4,
            name: 'Array Perm User',
            role_ids: '[2]'
        }
      ]);
      mockPrisma.roles.findMany.mockResolvedValue([
          { id: 1, name: 'Admin', permissions: null }, // Permissions null
          { id: 2, name: 'Editor', permissions: ['edit'] } // Permissions array (not string)
      ]);
      mockPool.execute
        .mockResolvedValueOnce([[
          { id: 1, name: 'Admin', permissions: null },
          { id: 2, name: 'Editor', permissions: JSON.stringify(['edit']) }
        ]]);
      
      // Revenue setup
      mockPrisma.customers.findMany.mockResolvedValue([{ id: 101 }]);
      // First call for user 1 (returns normal revenue), Second for user 2 (returns null sum)
      mockPrisma.orders.aggregate
        .mockResolvedValueOnce({ _sum: { total_price: 500 } })
        .mockResolvedValueOnce({ _sum: { total_price: 0 } })
        .mockResolvedValueOnce({ _sum: { total_price: null } }) // For user 3
        .mockResolvedValueOnce({ _sum: { total_price: 100 } }); // For user 4

      const result = await getAllMembers(TEST_TENANT_ID);

      expect(result).toHaveLength(4);
      
      // User 1: Invalid JSON roles -> [], Manager/Team populated
      expect(result[0].roles).toEqual([]);
      expect(result[0].managerName).toBe('Big Boss');
      expect(result[0].teamName).toBe('Core Team');
      expect(result[0].managerId).toBe('99');
      expect(result[0].teamId).toBe('88');

      // User 2: Bool roles -> []
      expect(result[1].roles).toEqual([]);
      
      // User 3: Null revenue -> 0
      expect(result[2].totalRevenue).toBe(0);

      // User 4: Array permissions
      expect(result[3].pageAccess).toContain('edit');
    });
  });

  describe('createMember', () => {
    test('should create member and log', async () => {
      const data = { name: 'New User', email: 'new@example.com', roles: ['LoggedInUser'] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      mockPool.execute.mockResolvedValue([[{ id: 5, name: 'LoggedInUser', permissions: '[]' }]]);
      mockPrisma.users.create.mockResolvedValue({
        id: 2,
        name: 'New User',
        email: 'new@example.com',
        role_ids: '[5]',
      });
      mockNotifyNewMember.mockResolvedValue();

      const result = await createMember(data, 'Admin', TEST_TENANT_ID);

      expect(mockCheckMemberLimit).toHaveBeenCalledWith(TEST_TENANT_ID);
      expect(mockPrisma.users.create).toHaveBeenCalled();
      expect(mockLogAction).toHaveBeenCalled();
      expect(mockNotifyNewMember).toHaveBeenCalled();
      expect(result.id).toBe('2');
    });

    test('should reject when tenant is at purchased seat limit', async () => {
      const data = { name: 'Over Limit', email: 'over@example.com', roles: ['LoggedInUser'] };
      mockCheckMemberLimit.mockResolvedValue({ allowed: false, current: 5, max: 5 });
      mockPrisma.users.findUnique.mockResolvedValue(null);

      await expect(createMember(data, 'Admin', 'tenant-a')).rejects.toMatchObject({
        code: 'MEMBER_LIMIT',
        current: 5,
        max: 5,
      });
      expect(mockCheckMemberLimit).toHaveBeenCalledWith('tenant-a');
      expect(mockPrisma.users.create).not.toHaveBeenCalled();
    });

    test('should create member with manager, team, and single role field', async () => {
        const data = { 
            name: 'mt User', 
            email: 'mt@e.com', 
            role: 'Sales', // Single role field
            managerId: '99',
            teamId: '88'
        };
        mockPrisma.users.findUnique.mockResolvedValue(null);
        mockPrisma.roles.findMany.mockResolvedValue([{ id: 2, name: 'Sales', permissions: [] }]);
        mockPool.execute.mockResolvedValue([[{ id: 2, permissions: '[]' }]]);
        mockPrisma.users.create.mockResolvedValue({
            id: 5, 
            name: 'mt User', 
            email: 'mt@e.com', 
            role_ids: '[2]',
            manager_id: 99,
            team_id: 88
        });

        const result = await createMember(data, 'Admin', TEST_TENANT_ID);

        expect(result.role).toBe('Sales');
        expect(result.managerId).toBe('99');
        expect(result.teamId).toBe('88');
        expect(mockPrisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                manager_id: 99,
                team_id: 88
            })
        }));
    });

    test('should throw error if email already exists', async () => {
      const data = { name: 'Duplicate User', email: 'dup@example.com' };
      mockPrisma.users.findUnique.mockResolvedValue({ id: 1 }); // Exists

      await expect(createMember(data, 'Admin', TEST_TENANT_ID)).rejects.toThrow('Email already exists');
    });

    test('should validate role length', async () => {
      const longRole = 'a'.repeat(51);
      const data = { name: 'User', email: 'u@e.com', roles: [longRole] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      await expect(createMember(data, 'Admin', TEST_TENANT_ID)).rejects.toThrow('Role name cannot exceed 50 characters');
    });

    test('should validate role characters', async () => {
      const data = { name: 'User', email: 'u@e.com', roles: ['Invalid@Role'] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      await expect(createMember(data, 'Admin', TEST_TENANT_ID)).rejects.toThrow(/Role name can only contain/);
    });

    test('should accept Unicode role names aligned with roles.name', async () => {
      const data = { name: 'User', email: 'u@e.com', roles: ['管理员'] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      mockPrisma.roles.findMany.mockResolvedValue([{ id: 9, name: '管理员', permissions: [] }]);
      mockPool.execute.mockResolvedValue([[{ id: 9, permissions: '[]' }]]);
      mockPrisma.users.create.mockResolvedValue({
        id: 7,
        name: 'User',
        email: 'u@e.com',
        role_ids: '[9]'
      });
      const result = await createMember(data, 'Admin', TEST_TENANT_ID);
      expect(result.roles).toEqual(['管理员']);
    });

    test('should accept Chinese role names with fullwidth punctuation', async () => {
      const data = { name: 'User', email: 'u2@e.com', roles: ['销售（临时）'] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      mockPrisma.roles.findMany.mockResolvedValue([{ id: 11, name: '销售（临时）', permissions: [] }]);
      mockPool.execute.mockResolvedValue([[{ id: 11, permissions: '[]' }]]);
      mockPrisma.users.create.mockResolvedValue({
        id: 8,
        name: 'User',
        email: 'u2@e.com',
        role_ids: '[11]'
      });
      const result = await createMember(data, 'Admin', TEST_TENANT_ID);
      expect(result.roles).toEqual(['销售（临时）']);
    });

    test('should validate empty role', async () => {
      const data = { name: 'User', email: 'u@e.com', roles: [''] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      await expect(createMember(data, 'Admin', TEST_TENANT_ID)).rejects.toThrow('Role must be a non-empty string');
    });

    test('should validate whitespace role', async () => {
        const data = { name: 'User', email: 'u@e.com', roles: ['   '] };
        mockPrisma.users.findUnique.mockResolvedValue(null);
        await expect(createMember(data, 'Admin', TEST_TENANT_ID)).rejects.toThrow('Role cannot be empty');
    });

    test('should validate non-string role', async () => {
      const data = { name: 'User', email: 'u@e.com', roles: [123] };
      mockPrisma.users.findUnique.mockResolvedValue(null);
      await expect(createMember(data, 'Admin', TEST_TENANT_ID)).rejects.toThrow('Role must be a non-empty string');
    });

    test('should use fallback role if not provided', async () => {
        const data = { name: 'No Role User', email: 'norole@example.com' };
        mockPrisma.users.findUnique.mockResolvedValue(null);
        mockPool.execute.mockResolvedValue([[{ id: 5, name: 'LoggedInUser', permissions: '[]' }]]);
        mockPrisma.users.create.mockResolvedValue({
            id: 3, name: 'No Role User', email: 'norole@example.com', role_ids: '[5]'
        });

        const result = await createMember(data, 'Admin', TEST_TENANT_ID);
        expect(result.roles).toEqual(['LoggedInUser']);
    });

    test('should aggregate permissions correctly', async () => {
        const data = { name: 'Perm User', email: 'perm@example.com', roles: ['Admin', 'Sales'] };
        mockPrisma.users.findUnique.mockResolvedValue(null);
        mockPrisma.roles.findMany.mockResolvedValue([
            { id: 1, name: 'Admin', permissions: JSON.stringify(['read']) },
            { id: 2, name: 'Sales', permissions: ['write'] }
        ]);
        mockPool.execute.mockResolvedValue([
            [
                { id: 1, permissions: JSON.stringify(['read']) },
                { id: 2, permissions: JSON.stringify(['write']) },
            ],
        ]);
        mockPrisma.users.create.mockResolvedValue({
            id: 4, name: 'Perm User', email: 'perm@example.com', role_ids: '[1, 2]'
        });

        const result = await createMember(data, 'Admin', TEST_TENANT_ID);
        expect(result.pageAccess).toEqual(expect.arrayContaining(['read', 'write']));
    });
  });

  describe('updateMember', () => {
    test('should update member and roles', async () => {
      const data = { name: 'Updated User', roles: ['Sales'] };
      mockPrisma.roles.findMany.mockResolvedValue([{ id: 2, name: 'Sales', permissions: [] }]);
      mockPrisma.users.update.mockResolvedValue({
        id: 1,
        name: 'Updated User',
        role_ids: '[2]'
      });

      await updateMember(1, data, 'Admin', TEST_TENANT_ID);

      expect(mockPrisma.users.update).toHaveBeenCalled();
    });

    test('should update member details without changing roles', async () => {
        const data = { name: 'Just Name' }; // No roles provided
        mockPrisma.users.update.mockResolvedValue({
            id: 1, name: 'Just Name'
        });

        await updateMember(1, data, 'Admin', TEST_TENANT_ID);
        
        // Verify role_ids is NOT present in the update payload
        const updateCall = mockPrisma.users.update.mock.calls[0][0];
        expect(updateCall.data).not.toHaveProperty('role_ids');
        expect(updateCall.data.name).toBe('Just Name');
    });

    test('should update member with manager, team and single role field', async () => {
        const data = { 
            name: 'Upd MT', 
            role: 'LoggedInUser', // Single role field
            managerId: '100',
            teamId: '200'
        };
        mockPrisma.roles.findMany.mockResolvedValue([{ id: 5, name: 'LoggedInUser', permissions: [] }]);
        mockPrisma.users.update.mockResolvedValue({
            id: 1, 
            name: 'Upd MT', 
            role_ids: '[5]',
            manager_id: 100,
            team_id: 200
        });

        const result = await updateMember(1, data, 'Admin', TEST_TENANT_ID);

        expect(result.role).toBe('LoggedInUser');
        expect(result.managerId).toBe('100');
        expect(result.teamId).toBe('200');
        expect(mockPrisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                manager_id: 100,
                team_id: 200
            })
        }));
    });

    test('should clear roles if empty list passed', async () => {
        const data = { name: 'User No Role', roles: [] };
        // roles empty -> lines 248-250
        mockPrisma.users.update.mockResolvedValue({
            id: 1, name: 'User No Role', role_ids: '[]'
        });

        await updateMember(1, data, 'Admin', TEST_TENANT_ID);
        expect(mockPrisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ role_ids: '[]' })
        }));
    });

    test('should handle permission aggregation on update', async () => {
        const data = { name: 'Upd User', roles: ['Admin'] };
        mockPrisma.roles.findMany.mockResolvedValue([{ id: 1, name: 'Admin', permissions: JSON.stringify(['all']) }]);
        mockPool.execute
          .mockResolvedValueOnce([[
            { id: 1, name: 'Admin', permissions: JSON.stringify(['all']) }
          ]]);
        mockPrisma.users.update.mockResolvedValue({
            id: 1, name: 'Upd User', role_ids: '[1]'
        });

        const result = await updateMember(1, data, 'Admin', TEST_TENANT_ID);
        expect(result.pageAccess).toEqual(['all']);
    });

    test('should coerce invalid date placeholders to null on update', async () => {
        const data = {
            name: 'Date User',
            joinDate: '-',
            birthDate: '',
            probationEndDate: 'not-a-date'
        };
        mockPrisma.users.update.mockResolvedValue({
            id: 1,
            name: 'Date User'
        });

        await updateMember(1, data, 'Admin', TEST_TENANT_ID);
        const updateCall = mockPrisma.users.update.mock.calls[0][0];
        expect(updateCall.data.join_date).toBeNull();
        expect(updateCall.data.birth_date).toBeNull();
        expect(updateCall.data.probation_end_date).toBeNull();
    });
  });

  describe('deleteMember', () => {
    beforeEach(() => {
      mockPool.query.mockImplementation((sql, params) => {
        const q = String(sql || '');
        if (q.includes('WHERE name = ?') && params && params[0] === 'LoggedInUser') {
          return Promise.resolve([[{ permissions: JSON.stringify(['API_MEMBERS_DELETE']) }]]);
        }
        if (q.includes('WHERE id IN')) {
          return Promise.resolve([[{ name: 'Admin', permissions: JSON.stringify([]) }]]);
        }
        return Promise.resolve([[]]);
      });
    });

    test('should delete member', async () => {
      await deleteMember(1, {
        actorUserId: 99,
        userName: 'Admin',
        verificationCode: '123456',
        tenantId: TEST_TENANT_ID
      });
      expect(mockPrisma.users.delete).toHaveBeenCalledWith({
        where: { id: 1, tenant_id: TEST_TENANT_ID }
      });
      expect(mockPrisma.login_codes.findFirst).toHaveBeenCalled();
      expect(mockPrisma.login_codes.deleteMany).toHaveBeenCalledWith({
        where: { email: 'admin@example.com' }
      });
    });

    test('should fail when verification code is invalid', async () => {
      mockPrisma.login_codes.findFirst.mockResolvedValue(null);
      await expect(deleteMember(1, {
        actorUserId: 99,
        userName: 'Admin',
        verificationCode: '000000',
        tenantId: TEST_TENANT_ID
      })).rejects.toThrow('Invalid or expired verification code.');
      expect(mockPrisma.users.delete).not.toHaveBeenCalled();
    });
  });
});
