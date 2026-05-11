
import { jest } from '@jest/globals';

const mockTeamService = {
  getAllTeams: jest.fn(),
  createTeam: jest.fn(),
  updateTeam: jest.fn(),
  deleteTeam: jest.fn()
};

jest.unstable_mockModule('./team.service.js', () => mockTeamService);

const { getTeams, createTeam, updateTeam, deleteTeam } = await import('./team.controller.js');

describe('Team Controller', () => {
  let req, res;

  beforeEach(() => {
    req = {
      params: {},
      body: {},
      headers: {}
    };
    res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis()
    };
    jest.clearAllMocks();
  });

  describe('getTeams', () => {
    it('should return teams', async () => {
      mockTeamService.getAllTeams.mockResolvedValue([{ id: 1 }]);
      await getTeams(req, res);
      expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
    });

    it('should handle errors', async () => {
      mockTeamService.getAllTeams.mockRejectedValue(new Error('DB Error'));
      await getTeams(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch teams' });
    });
  });

  describe('createTeam', () => {
    it('should create a team', async () => {
      req.body = { name: 'New Team' };
      mockTeamService.createTeam.mockResolvedValue({ id: 1 });
      await createTeam(req, res);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ id: 1 });
    });

    it('should handle errors', async () => {
      mockTeamService.createTeam.mockRejectedValue(new Error('DB Error'));
      await createTeam(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create team' });
    });
  });

  describe('updateTeam', () => {
    it('should update a team', async () => {
      req.params.id = '1';
      req.body = { name: 'Updated Team' };
      mockTeamService.updateTeam.mockResolvedValue({ id: 1 });
      await updateTeam(req, res);
      expect(res.json).toHaveBeenCalledWith({ id: 1 });
    });

    it('should handle errors', async () => {
      mockTeamService.updateTeam.mockRejectedValue(new Error('DB Error'));
      await updateTeam(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update team' });
    });
  });

  describe('deleteTeam', () => {
    it('should delete a team', async () => {
      req.params.id = '1';
      await deleteTeam(req, res);
      expect(res.json).toHaveBeenCalledWith({ message: 'Team deleted successfully' });
    });

    it('should return 404 if team not found', async () => {
      req.params.id = '1';
      mockTeamService.deleteTeam.mockRejectedValue(new Error('Team not found'));
      await deleteTeam(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Team not found' });
    });

    it('should handle generic errors', async () => {
      req.params.id = '1';
      mockTeamService.deleteTeam.mockRejectedValue(new Error('DB Error'));
      await deleteTeam(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete team' });
    });
  });
});
