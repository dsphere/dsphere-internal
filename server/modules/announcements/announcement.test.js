
import { jest } from '@jest/globals';

// Mock dependencies
const mockFindMany = jest.fn();
const mockFindFirst = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockUsersFindFirst = jest.fn();

const TENANT = '00000000-0000-4000-8000-000000000001';

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    announcements: {
      findMany: mockFindMany,
      findFirst: mockFindFirst,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete
    },
    users: {
      findFirst: mockUsersFindFirst
    }
  }
}));

// Dynamic imports
const { default: announcementService } = await import('./announcement.service.js');

describe('Announcement Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getAll', () => {
    test('should return mapped announcements', async () => {
      const mockData = [{
        id: 1,
        title: 'Test',
        content: 'Content',
        type: 'info',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }];

      mockFindMany.mockResolvedValue(mockData);

      const result = await announcementService.getAll(TENANT);

      expect(mockFindMany).toHaveBeenCalledWith({
        where: { tenant_id: TENANT },
        orderBy: { createdAt: 'desc' }
      });
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Test');
    });
  });

  describe('getActive', () => {
    test('should filter by date and status', async () => {
      mockFindMany.mockResolvedValue([]);

      await announcementService.getActive(TENANT);

      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          tenant_id: TENANT,
          isActive: true,
          OR: expect.any(Array),
          AND: expect.any(Array)
        })
      }));
    });

    test('should map returned announcements', async () => {
        const mockData = [{
            id: 1,
            title: 'Active',
            content: 'Content',
            type: 'info',
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date()
        }];
        mockFindMany.mockResolvedValue(mockData);

        const result = await announcementService.getActive(TENANT);
        expect(result).toHaveLength(1);
        expect(result[0].title).toBe('Active');
    });
  });

  describe('getById', () => {
      test('should return announcement if found', async () => {
          const mockData = {
              id: 1,
              title: 'Test',
              content: 'Content',
              type: 'info',
              isActive: true,
              createdAt: new Date(),
              updatedAt: new Date()
          };
          mockFindFirst.mockResolvedValue(mockData);

          const result = await announcementService.getById(1, TENANT);
          expect(mockFindFirst).toHaveBeenCalledWith({ where: { id: 1, tenant_id: TENANT } });
          expect(result).toEqual(expect.objectContaining({ id: 1, title: 'Test' }));
      });

      test('should return null if not found', async () => {
          mockFindFirst.mockResolvedValue(null);
          const result = await announcementService.getById(999, TENANT);
          expect(result).toBeNull();
      });
  });

  describe('create', () => {
    test('should create new announcement', async () => {
      const input = {
        title: 'New',
        content: 'Content',
        type: 'warning',
        startDate: '2023-01-01'
      };

      mockCreate.mockResolvedValue({ ...input, id: 1, createdAt: new Date() });
      mockUsersFindFirst.mockResolvedValue({ id: '1' });

      const result = await announcementService.create({ ...input, createdBy: '1' }, TENANT);

      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          tenant_id: TENANT,
          title: 'New',
          type: 'warning',
          startDate: expect.any(Date)
        })
      }));
      expect(result.id).toBe(1);
    });

    test('should use defaults', async () => {
        const input = {
            title: 'Defaults',
            content: 'Content'
        };
        mockCreate.mockResolvedValue({ ...input, id: 1, type: 'info', isActive: true });
        mockUsersFindFirst.mockResolvedValue(null);

        await announcementService.create(input, TENANT);

        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                tenant_id: TENANT,
                type: 'info',
                isActive: true,
                startDate: null,
                endDate: null,
                createdBy: null
            })
        }));
    });
    
    test('should handle isActive explicit false', async () => {
        const input = {
            title: 'Inactive',
            content: 'Content',
            isActive: false
        };
        mockCreate.mockResolvedValue({ ...input, id: 1 });
        mockUsersFindFirst.mockResolvedValue(null);
        await announcementService.create(input, TENANT);
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ isActive: false })
        }));
    });

    test('should create with endDate', async () => {
        const input = {
            title: 'With End Date',
            content: 'Content',
            endDate: '2023-12-31'
        };
        mockCreate.mockResolvedValue({ ...input, id: 1 });
        mockUsersFindFirst.mockResolvedValue(null);
        await announcementService.create(input, TENANT);
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                endDate: expect.any(Date)
            })
        }));
    });
  });

  describe('update', () => {
      test('should update announcement', async () => {
          const id = 1;
          const data = { title: 'Updated' };
          mockUpdate.mockResolvedValue({ id, ...data });

          mockFindFirst.mockResolvedValue({ id, title: 'Old', tenant_id: TENANT });
          const result = await announcementService.update(id, data, TENANT);

          expect(mockUpdate).toHaveBeenCalledWith({
              where: { id },
              data: expect.objectContaining({
                  title: 'Updated',
                  startDate: null,
                  endDate: null
              })
          });
          expect(result.title).toBe('Updated');
      });

      test('should update with dates', async () => {
        const id = 1;
        const data = { startDate: '2023-01-01', endDate: '2023-12-31' };
        mockUpdate.mockResolvedValue({ id, ...data });
        mockFindFirst.mockResolvedValue({ id, tenant_id: TENANT });

        await announcementService.update(id, data, TENANT);

        expect(mockUpdate).toHaveBeenCalledWith({
            where: { id },
            data: expect.objectContaining({
                startDate: expect.any(Date),
                endDate: expect.any(Date)
            })
        });
      });
  });

  describe('delete', () => {
      test('should delete announcement', async () => {
          mockFindFirst.mockResolvedValue({ id: 1, tenant_id: TENANT });
          await announcementService.delete(1, TENANT);
          expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
      });
  });
});
