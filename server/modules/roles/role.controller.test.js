
import { jest } from '@jest/globals';

const mockRoleService = {
  getAllRoles: jest.fn(),
  createRole: jest.fn(),
  updateRole: jest.fn(),
  deleteRole: jest.fn(),
};

jest.unstable_mockModule('./role.service.js', () => mockRoleService);

const roleController = await import('./role.controller.js');

describe('Role Controller', () => {
  let req, res;

  beforeEach(() => {
    req = {
      params: {},
      body: {},
    };
    res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };
    jest.clearAllMocks();
  });

  describe('getAllRoles', () => {
    it('should return roles successfully', async () => {
      mockRoleService.getAllRoles.mockResolvedValue([{ id: 1 }]);
      await roleController.getAllRoles(req, res);
      // expect(res.statusCode).toBe(200); // status is not called for success in this controller
      expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
    });

    it('should handle errors', async () => {
      mockRoleService.getAllRoles.mockRejectedValue(new Error('Error'));
      await roleController.getAllRoles(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch roles' });
    });
  });

  describe('getPermissionCatalog', () => {
    it('should return permission catalog JSON', async () => {
      await roleController.getPermissionCatalog(req, res);
      expect(res.json).toHaveBeenCalled();
      const payload = res.json.mock.calls[0][0];
      expect(payload.verbs).toEqual(['READ', 'EDIT', 'DELETE']);
      expect(Array.isArray(payload.apiByModule)).toBe(true);
      expect(payload.apiByModule.some((m) => m.module === 'TICKETS')).toBe(true);
      expect(Array.isArray(payload.legacyPageKeys)).toBe(true);
      expect(payload.legacyPageKeys).toContain('DASHBOARD');
    });
  });

  describe('createRole', () => {
    it('should create role successfully', async () => {
      req.body = { name: 'Admin' };
      mockRoleService.createRole.mockResolvedValue({ id: 1 });
      await roleController.createRole(req, res);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ id: 1 });
      expect(mockRoleService.createRole).toHaveBeenCalledWith({ name: 'Admin' });
    });

    it('should handle errors', async () => {
      mockRoleService.createRole.mockRejectedValue(new Error('Error'));
      await roleController.createRole(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create role' });
    });

    it('should return 400 on duplicate role name (P2002)', async () => {
      const err = new Error('Unique constraint failed');
      err.code = 'P2002';
      mockRoleService.createRole.mockRejectedValue(err);
      await roleController.createRole(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'A role with this name already exists' });
    });
  });

  describe('updateRole', () => {
    it('should update role successfully', async () => {
      req.params.id = '1';
      req.body = { name: 'Admin' };
      mockRoleService.updateRole.mockResolvedValue({ id: 1 });
      await roleController.updateRole(req, res);
      // expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ id: 1 });
      expect(mockRoleService.updateRole).toHaveBeenCalledWith('1', { name: 'Admin' });
    });

    it('should handle errors', async () => {
      req.params.id = '1';
      mockRoleService.updateRole.mockRejectedValue(new Error('Error'));
      await roleController.updateRole(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update role' });
    });
  });

  describe('deleteRole', () => {
    it('should delete role successfully', async () => {
      req.params.id = '1';
      mockRoleService.deleteRole.mockResolvedValue({ success: true });
      await roleController.deleteRole(req, res);
      // expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ success: true });
      expect(mockRoleService.deleteRole).toHaveBeenCalledWith('1');
    });

    it('should handle errors', async () => {
      req.params.id = '1';
      mockRoleService.deleteRole.mockRejectedValue(new Error('Error'));
      await roleController.deleteRole(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete role' });
    });

    it('should return 400 for protected role', async () => {
      req.params.id = '1';
      const err = new Error('Cannot delete protected role');
      err.code = 'PROTECTED_ROLE';
      mockRoleService.deleteRole.mockRejectedValue(err);
      await roleController.deleteRole(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Cannot delete protected role' });
    });
  });
});
