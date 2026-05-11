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
const mockTransaction = jest.fn((callback) => callback({
  project_events: {
    create: mockCreate
  },
  projects: {
    update: mockUpdate
  }
}));

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    $queryRaw: jest.fn(),
    projects: {
      findMany: mockFindMany,
      findUnique: mockFindUnique,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete
    },
    project_events: {
      findMany: mockFindMany,
      create: mockCreate
    },
    quotes: {
      findFirst: mockFindFirst
    },
    $transaction: mockTransaction
  }
}));

// Dynamic imports
const { getProjects, createProject, updateProject, deleteProject, createProjectEvent, getProjectEvents } = await import('./project.service.js');

const fullScopeCtx = { fullScope: true, userId: null };

describe('Project Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('service', () => {
    test('getProjects should return formatted projects', async () => {
      mockFindMany.mockResolvedValue([{
        id: 1,
        customer_id: 10,
        name: 'P1',
        customers: { company_name: 'C1', short_name: 'S1' },
        _count: { todos: 5 },
        members: [],
        start_date: null,
        end_date: null,
        status: 'Planning'
      }]);

      const result = await getProjects(fullScopeCtx);

      expect(result[0].id).toBe('1');
      expect(result[0].customerName).toBe('C1');
      expect(result[0].unfinishedTaskCount).toBe(5);
      expect(result[0].startDate).toBe('');
      expect(result[0].endDate).toBe('');
    });

    test('getProjects should handle unknown status and null members', async () => {
      mockFindMany.mockResolvedValue([{
        id: 1,
        customer_id: 10,
        name: 'P1',
        customers: { company_name: 'C1', short_name: 'S1' },
        _count: { todos: 5 },
        members: null,
        status: 'UnknownStatus'
      }]);

      const result = await getProjects(fullScopeCtx);

      expect(result[0].status).toBe('UnknownStatus');
      expect(result[0].members).toEqual([]);
    });

    test('getProjectEvents should return formatted events', async () => {
      mockFindMany.mockResolvedValue([{
        id: 1,
        project_id: 10,
        type: 'Update',
        description: 'Desc',
        created_by: 'User1',
        created_at: new Date()
      }]);

      const result = await getProjectEvents(10);

      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { project_id: 10 },
        orderBy: { created_at: 'desc' }
      }));
      expect(result[0].id).toBe('1');
      expect(result[0].type).toBe('Update');
    });

    test('createProject should create and return formatted project', async () => {
      const input = {
        customerId: 10,
        name: 'New Project',
        description: 'Desc',
        startDate: '2023-01-01',
        endDate: '2023-12-31'
      };

      mockCreate.mockResolvedValue({
        id: 1,
        customer_id: 10,
        name: 'New Project',
        description: 'Desc',
        start_date: new Date('2023-01-01'),
        end_date: new Date('2023-12-31'),
        status: 'Planning',
        customers: { company_name: 'C1' },
        _count: { todos: 0 },
        members: []
      });

      const result = await createProject(input, 'User1');

      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          name: 'New Project',
          customer_id: 10,
          start_date: expect.any(Date),
          end_date: expect.any(Date)
        })
      }));
      expect(result.id).toBe('1');
      expect(result.name).toBe('New Project');
      expect(result.startDate).toBe('2023-01-01');
      expect(result.endDate).toBe('2023-12-31');
    });

    test('createProject should handle optional fields defaults', async () => {
      const input = {
        customerId: 10,
        name: 'New Project'
      };

      mockCreate.mockResolvedValue({
        id: 1,
        customer_id: 10,
        name: 'New Project',
        start_date: null,
        end_date: null,
        status: 'Planning',
        customers: { company_name: 'C1' },
        _count: { todos: 0 },
        members: []
      });

      const result = await createProject(input, 'User1');

      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          start_date: null,
          end_date: null,
          status: 'Planning'
        })
      }));
      expect(result.startDate).toBe('');
    });

    test('updateProject should update and return formatted project', async () => {
      const input = {
        customerId: 10,
        name: 'Updated Project',
        startDate: '2023-01-01',
        endDate: '2023-12-31'
      };

      mockUpdate.mockResolvedValue({
        id: 1,
        customer_id: 10,
        name: 'Updated Project',
        start_date: new Date('2023-01-01'),
        end_date: new Date('2023-12-31'),
        status: 'Planning',
        customers: { company_name: 'C1' },
        _count: { todos: 0 },
        members: []
      });

      const result = await updateProject(1, input, 'User1');

      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          name: 'Updated Project',
          start_date: expect.any(Date),
          end_date: expect.any(Date)
        })
      }));
      expect(result.name).toBe('Updated Project');
      expect(result.startDate).toBe('2023-01-01');
      expect(result.endDate).toBe('2023-12-31');
    });

    test('updateProject should handle optional fields defaults', async () => {
      const input = {
        customerId: 10,
        name: 'Updated Project'
      };

      mockUpdate.mockResolvedValue({
        id: 1,
        customer_id: 10,
        name: 'Updated Project',
        start_date: null,
        end_date: null,
        customers: { company_name: 'C1' },
        _count: { todos: 0 },
        members: []
      });

      await updateProject(1, input, 'User1');

      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          start_date: null,
          end_date: null
        })
      }));
    });

    test('updateProject should update status correctly', async () => {
       const input = {
        customerId: 10,
        name: 'Updated Project',
        status: 'In Progress'
      };

      mockUpdate.mockResolvedValue({
        id: 1,
        customer_id: 10,
        name: 'Updated Project',
        status: 'In_Progress',
        customers: { company_name: 'C1' },
        _count: { todos: 0 },
        members: []
      });

      await updateProject(1, input, 'User1');

      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          status: 'In_Progress'
        })
      }));
    });

    test('deleteProject should prevent deletion if linked to quote', async () => {
      mockFindFirst.mockResolvedValue({ id: 100 }); // Quote exists

      await expect(deleteProject(1, 'User1')).rejects.toThrow('Cannot delete project that is linked to a quote');
    });

    test('deleteProject should throw if project not found', async () => {
      mockFindFirst.mockResolvedValue(null); // No quotes
      mockFindUnique.mockResolvedValue(null); // Project not found

      await expect(deleteProject(1, 'User1')).rejects.toThrow('Project not found');
    });

    test('deleteProject should delete if no linked quotes', async () => {
      mockFindFirst.mockResolvedValue(null); // No quotes
      mockFindUnique.mockResolvedValue({ id: 1, name: 'P1' });

      await deleteProject(1, 'User1');

      expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    test('createProjectEvent should use transaction', async () => {
      const input = {
        description: 'Update something',
        type: 'Update'
      };

      mockCreate.mockResolvedValue({
        id: 1,
        project_id: 10,
        type: 'Update',
        description: 'Update something'
      });

      await createProjectEvent(10, input, 'User1');

      expect(mockTransaction).toHaveBeenCalled();
      // Verify transaction content logic
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          project_id: 10,
          description: 'Update something'
        })
      }));
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 10 },
        data: expect.objectContaining({
          updated_at: expect.any(Date)
        })
      }));
    });

    test('createProjectEvent should use default type', async () => {
      const input = {
        description: 'Update something'
      };

      mockCreate.mockResolvedValue({
        id: 1,
        project_id: 10,
        type: 'Update',
        description: 'Update something'
      });

      await createProjectEvent(10, input, 'User1');

      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          type: 'Update'
        })
      }));
    });
  });
});
