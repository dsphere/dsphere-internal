import { jest } from '@jest/globals';

const TEST_TENANT = '00000000-0000-0000-0000-000000000001';

// Mock Prisma
const mockPrisma = {
  teams: {
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn()
  }
};

const mockPoolExecute = jest.fn();

// Mock audit service
const mockAuditService = {
  logAction: jest.fn()
};

// Mock modules
jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma
}));

jest.unstable_mockModule('../../db.js', () => ({
  default: {
    execute: mockPoolExecute
  }
}));

jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: mockAuditService.logAction
}));

// Import service after mocking
const teamService = await import('./team.service.js');

describe('Team Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPoolExecute.mockResolvedValue([[]]);
  });

  describe('getAllTeams', () => {
    it('should return mapped teams', async () => {
      const mockTeams = [
        {
          id: 1,
          name: 'Engineering',
          parent_id: null,
          manager_id: 10,
          created_at: new Date(),
          users_teams_manager_idTousers: { name: 'Alice' }
        },
        {
          id: 2,
          name: 'Backend',
          parent_id: 1,
          manager_id: null,
          created_at: new Date(),
          users_teams_manager_idTousers: null
        }
      ];

      mockPoolExecute.mockResolvedValueOnce([[{ id: 1 }, { id: 2 }]]);
      mockPrisma.teams.findMany.mockResolvedValue(mockTeams);

      const result = await teamService.getAllTeams(TEST_TENANT);

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        id: '1',
        name: 'Engineering',
        parentId: null,
        managerId: '10',
        managerName: 'Alice'
      });
      expect(result[1]).toMatchObject({
        id: '2',
        name: 'Backend',
        parentId: '1',
        managerId: null,
        managerName: null
      });
    });
  });

  describe('createTeam', () => {
    it('should create a team', async () => {
      const mockData = { name: 'New Team', parentId: '1', managerId: '10' };
      const mockCreatedTeam = {
        id: 3,
        name: 'New Team',
        parent_id: 1,
        manager_id: 10
      };

      mockPrisma.teams.create.mockResolvedValue(mockCreatedTeam);

      const result = await teamService.createTeam(mockData, 'testuser', TEST_TENANT);

      expect(mockPrisma.teams.create).toHaveBeenCalledWith({
        data: {
          name: 'New Team',
          parent_id: 1,
          manager_id: 10
        }
      });
      expect(mockAuditService.logAction).toHaveBeenCalled();
      expect(result).toEqual({
        id: '3',
        name: 'New Team',
        parentId: '1',
        managerId: '10'
      });
    });

    it('should create a team with null parent and manager', async () => {
      const mockData = { name: 'Root Team' };
      const mockCreatedTeam = {
        id: 4,
        name: 'Root Team',
        parent_id: null,
        manager_id: null
      };

      mockPrisma.teams.create.mockResolvedValue(mockCreatedTeam);

      const result = await teamService.createTeam(mockData, 'testuser', TEST_TENANT);

      expect(mockPrisma.teams.create).toHaveBeenCalledWith({
        data: {
          name: 'Root Team',
          parent_id: null,
          manager_id: null
        }
      });
      expect(result).toEqual({
        id: '4',
        name: 'Root Team',
        parentId: null,
        managerId: null
      });
    });

    it('should default to System if userName not provided', async () => {
      const mockData = { name: 'System Team' };
      mockPrisma.teams.create.mockResolvedValue({ id: 5, name: 'System Team' });

      await teamService.createTeam(mockData, undefined, TEST_TENANT);

      expect(mockAuditService.logAction).toHaveBeenCalledWith(
        expect.anything(),
        'System',
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything()
      );
    });
  });

  describe('updateTeam', () => {
    it('should update a team with parent and manager', async () => {
      const mockData = { name: 'Updated Team', parentId: '1', managerId: '10' };
      const mockUpdatedTeam = {
        id: 3,
        name: 'Updated Team',
        parent_id: 1,
        manager_id: 10
      };

      mockPoolExecute.mockResolvedValueOnce([[{ id: 3 }]]);
      mockPrisma.teams.update.mockResolvedValue(mockUpdatedTeam);

      const result = await teamService.updateTeam('3', mockData, 'testuser', TEST_TENANT);

      expect(mockPrisma.teams.update).toHaveBeenCalledWith({
        where: { id: 3 },
        data: {
          name: 'Updated Team',
          parent_id: 1,
          manager_id: 10
        }
      });
      expect(result).toEqual({
        id: '3',
        name: 'Updated Team',
        parentId: '1',
        managerId: '10'
      });
    });

    it('should update a team', async () => {
      const mockData = { name: 'Updated Team', parentId: null, managerId: null };
      const mockUpdatedTeam = {
        id: 3,
        name: 'Updated Team',
        parent_id: null,
        manager_id: null
      };

      mockPoolExecute.mockResolvedValueOnce([[{ id: 3 }]]);
      mockPrisma.teams.update.mockResolvedValue(mockUpdatedTeam);

      const result = await teamService.updateTeam('3', mockData, 'testuser', TEST_TENANT);

      expect(mockPrisma.teams.update).toHaveBeenCalledWith({
        where: { id: 3 },
        data: {
          name: 'Updated Team',
          parent_id: null,
          manager_id: null
        }
      });
      expect(mockAuditService.logAction).toHaveBeenCalled();
      expect(result).toEqual({
        id: '3',
        name: 'Updated Team',
        parentId: null,
        managerId: null
      });
    });

    it('should default to System if userName not provided', async () => {
      mockPoolExecute.mockResolvedValueOnce([[{ id: 3 }]]);
      mockPrisma.teams.update.mockResolvedValue({ id: 3, name: 'Updated Team' });
      await teamService.updateTeam('3', { name: 'Updated Team' }, undefined, TEST_TENANT);
      expect(mockAuditService.logAction).toHaveBeenCalledWith(
        expect.anything(),
        'System',
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything()
      );
    });
  });

  describe('deleteTeam', () => {
    it('should delete a team', async () => {
      mockPoolExecute.mockResolvedValueOnce([[{ id: 3 }]]);
      mockPrisma.teams.findFirst.mockResolvedValue({ id: 3, name: 'Team to delete' });
      mockPrisma.teams.delete.mockResolvedValue({ id: 3 });

      await teamService.deleteTeam('3', 'testuser', TEST_TENANT);

      expect(mockPrisma.teams.delete).toHaveBeenCalledWith({
        where: { id: 3 }
      });
      expect(mockAuditService.logAction).toHaveBeenCalled();
    });

    it('should default to System if userName not provided', async () => {
      mockPoolExecute.mockResolvedValueOnce([[{ id: 3 }]]);
      mockPrisma.teams.findFirst.mockResolvedValue({ id: 3, name: 'Team to delete' });
      mockPrisma.teams.delete.mockResolvedValue({ id: 3 });
      await teamService.deleteTeam('3', undefined, TEST_TENANT);
      expect(mockAuditService.logAction).toHaveBeenCalledWith(
        expect.anything(),
        'System',
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything()
      );
    });

    it('should throw error if team not found', async () => {
      mockPoolExecute.mockResolvedValueOnce([[]]);

      await expect(teamService.deleteTeam('999', 'testuser', TEST_TENANT)).rejects.toThrow('Team not found');
    });
  });
});
