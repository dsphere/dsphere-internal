import { jest } from '@jest/globals';

const mockPrisma = {
  roles: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

const {
  getAllRoles,
  createRole,
  updateRole,
  deleteRole
} = await import('./role.service.js');

describe('Role Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getAllRoles', () => {
    test('should return roles with parsed permissions', async () => {
      mockPrisma.roles.findMany.mockResolvedValue([
        { id: 1, name: 'Admin', permissions: ['read', 'write'] }
      ]);

      const result = await getAllRoles();

      expect(result).toHaveLength(1);
      expect(result[0].permissions).toEqual(['read', 'write']);
      expect(result[0].page_access).toEqual(['read', 'write']);
    });

    test('should merge permissions and page_access when reading', async () => {
      mockPrisma.roles.findMany.mockResolvedValue([
        { id: 1, name: 'R', permissions: ['API_A_READ'], page_access: ['LIST'] },
      ]);
      const result = await getAllRoles();
      expect(result[0].permissions).toEqual(['API_A_READ', 'LIST']);
      expect(result[0].page_access).toEqual(['API_A_READ', 'LIST']);
    });

    test('should handle null permissions', async () => {
        mockPrisma.roles.findMany.mockResolvedValue([
          { id: 1, name: 'Admin', permissions: null }
        ]);
  
        const result = await getAllRoles();
  
        expect(result).toHaveLength(1);
        expect(result[0].permissions).toEqual([]);
        expect(result[0].page_access).toEqual([]);
      });
  });

  describe('createRole', () => {
    test('should create role', async () => {
      const data = { name: 'Editor', permissions: ['edit'] };
      mockPrisma.roles.create.mockResolvedValue({
        id: 2,
        name: 'Editor',
        permissions: ['edit']
      });

      const result = await createRole(data);

      expect(mockPrisma.roles.create).toHaveBeenCalledWith({
        data: {
          name: 'Editor',
          display_name: null,
          description: undefined,
          permissions: ['edit'],
          page_access: ['edit']
        }
      });
      expect(result.id).toBe(2);
    });

    test('should create role with null permissions and page_access', async () => {
      const data = { name: 'Editor', permissions: null, page_access: null };
      mockPrisma.roles.create.mockResolvedValue({
        id: 2,
        name: 'Editor',
        permissions: null,
        page_access: null
      });

      const result = await createRole(data);

      expect(mockPrisma.roles.create).toHaveBeenCalledWith({
        data: {
          name: 'Editor',
          display_name: null,
          description: undefined,
          permissions: [],
          page_access: []
        }
      });
      expect(result.permissions).toEqual([]);
      expect(result.page_access).toEqual([]);
    });

    test('should refuse reserved name LoggedInUser', async () => {
      await expect(createRole({ name: 'LoggedInUser', permissions: [] })).rejects.toMatchObject({
        code: 'RESERVED_ROLE_NAME',
      });
      expect(mockPrisma.roles.create).not.toHaveBeenCalled();
    });

    test('should allow creating custom Staff role name', async () => {
      mockPrisma.roles.create.mockResolvedValue({
        id: 9,
        name: 'Staff',
        permissions: [],
        page_access: [],
      });
      const result = await createRole({ name: 'Staff', permissions: [] });
      expect(result.name).toBe('Staff');
      expect(mockPrisma.roles.create).toHaveBeenCalled();
    });

    test('should reject invalid role name with INVALID_ROLE_NAME', async () => {
      await expect(createRole({ name: 'Bad@Name', permissions: [] })).rejects.toMatchObject({
        code: 'INVALID_ROLE_NAME',
      });
      expect(mockPrisma.roles.create).not.toHaveBeenCalled();
    });
  });

  describe('updateRole', () => {
    test('should update role', async () => {
      const data = { name: 'Editor Updated', permissions: ['edit', 'publish'] };
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 2, name: 'Editor' });
      mockPrisma.roles.update.mockResolvedValue({
        id: 2,
        name: 'Editor Updated',
        permissions: ['edit', 'publish']
      });

      const result = await updateRole(2, data);

      expect(mockPrisma.roles.findUnique).toHaveBeenCalledWith({ where: { id: 2 } });
      expect(mockPrisma.roles.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: {
          name: 'Editor Updated',
          description: undefined,
          permissions: ['edit', 'publish'],
          page_access: ['edit', 'publish']
        }
      });
      expect(result.name).toBe('Editor Updated');
    });

    test('should update role with null permissions and page_access', async () => {
      const data = { name: 'Editor Updated', permissions: null, page_access: null };
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 2, name: 'Editor' });
      mockPrisma.roles.update.mockResolvedValue({
        id: 2,
        name: 'Editor Updated',
        permissions: null,
        page_access: null
      });

      const result = await updateRole(2, data);

      expect(mockPrisma.roles.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: {
          name: 'Editor Updated',
          description: undefined,
          permissions: [],
          page_access: []
        }
      });
      expect(result.permissions).toEqual([]);
      expect(result.page_access).toEqual([]);
    });

    test('should refuse renaming LoggedInUser', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 1, name: 'LoggedInUser' });
      await expect(updateRole(1, { name: 'Foo', permissions: [] })).rejects.toMatchObject({
        code: 'LOGGED_IN_USER_RENAME_FORBIDDEN',
      });
      expect(mockPrisma.roles.update).not.toHaveBeenCalled();
    });

    test('should allow updating LoggedInUser display_name without renaming', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({
        id: 1,
        name: 'LoggedInUser',
        permissions: [],
        page_access: [],
      });
      mockPrisma.roles.update.mockResolvedValue({
        id: 1,
        name: 'LoggedInUser',
        display_name: 'All users',
        permissions: [],
        page_access: [],
      });
      await updateRole(1, { name: 'LoggedInUser', display_name: 'All users', permissions: [] });
      expect(mockPrisma.roles.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: expect.objectContaining({
          name: 'LoggedInUser',
          display_name: 'All users',
        }),
      });
    });

    test('should return not found for missing id', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue(null);
      await expect(updateRole(99, { name: 'X' })).rejects.toMatchObject({ code: 'ROLE_NOT_FOUND' });
      expect(mockPrisma.roles.update).not.toHaveBeenCalled();
    });

    test('should reject invalid name on update with INVALID_ROLE_NAME', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 2, name: 'Editor' });
      await expect(updateRole(2, { name: 'Bad@', permissions: [] })).rejects.toMatchObject({
        code: 'INVALID_ROLE_NAME',
      });
      expect(mockPrisma.roles.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteRole', () => {
    test('should delete role', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 2, name: 'Editor' });
      await deleteRole(2);
      expect(mockPrisma.roles.delete).toHaveBeenCalledWith({ where: { id: 2 } });
    });

    test('should refuse deleting LoggedInUser', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 1, name: 'LoggedInUser' });
      await expect(deleteRole(1)).rejects.toMatchObject({ code: 'PROTECTED_ROLE' });
      expect(mockPrisma.roles.delete).not.toHaveBeenCalled();
    });

    test('should allow deleting custom Staff role (only LoggedInUser is protected on server)', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 4, name: 'Staff' });
      await deleteRole(4);
      expect(mockPrisma.roles.delete).toHaveBeenCalledWith({ where: { id: 4 } });
    });

    test('should delete Admin role', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue({ id: 3, name: 'Admin' });
      await deleteRole(3);
      expect(mockPrisma.roles.delete).toHaveBeenCalledWith({ where: { id: 3 } });
    });

    test('should refuse missing role', async () => {
      mockPrisma.roles.findUnique.mockResolvedValue(null);
      await expect(deleteRole(99)).rejects.toMatchObject({ code: 'ROLE_NOT_FOUND' });
      expect(mockPrisma.roles.delete).not.toHaveBeenCalled();
    });
  });
});
