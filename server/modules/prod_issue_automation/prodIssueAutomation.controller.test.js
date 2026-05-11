/**
 * Controller tests: API permission check (403), success paths.
 */

import { jest } from '@jest/globals';

const mockService = {
  getSettings: jest.fn(),
  putSettings: jest.fn(),
  getSkills: jest.fn(),
  createSkill: jest.fn(),
  updateSkill: jest.fn(),
  deleteSkill: jest.fn(),
  createReport: jest.fn(),
  listReports: jest.fn(),
  getReportById: jest.fn()
};

jest.unstable_mockModule('./prodIssueAutomation.service.js', () => mockService);

const controller = await import('./prodIssueAutomation.controller.js');

describe('Prod Issue Automation Controller', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    req = { headers: {}, params: {}, query: {}, body: {}, auth: { pageAccess: [] } };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      send: jest.fn()
    };
  });

  describe('getSettings', () => {
    it('returns 403 when missing permission', async () => {
      await controller.getSettings(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockService.getSettings).not.toHaveBeenCalled();
    });
    it('returns settings when user has READ', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_READ'];
      mockService.getSettings.mockResolvedValue({ enabled: true });
      await controller.getSettings(req, res);
      expect(res.status).not.toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ enabled: true });
    });
  });

  describe('putSettings', () => {
    it('returns 403 when missing permission', async () => {
      await controller.putSettings(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  describe('postReport', () => {
    it('returns 401 when no user', async () => {
      await controller.postReport(req, res);
      expect(res.status).toHaveBeenCalledWith(401);
    });
    it('returns 202 when user present', async () => {
      req.headers['x-user-id'] = '1';
      req.body = { source: 'client', message: 'err' };
      mockService.createReport.mockResolvedValue({ id: 1, status: 'pending' });
      await controller.postReport(req, res);
      expect(res.status).toHaveBeenCalledWith(202);
      expect(res.json).toHaveBeenCalledWith({ id: 1, status: 'pending' });
    });
  });

  describe('getReports', () => {
    it('returns 403 when missing permission', async () => {
      await controller.getReports(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  describe('getReportDetail', () => {
    it('returns 404 when report not found', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_READ'];
      req.params.id = '999';
      mockService.getReportById.mockResolvedValue(null);
      await controller.getReportDetail(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
    });
    it('returns report when found', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_READ'];
      req.params.id = '1';
      mockService.getReportById.mockResolvedValue({ id: 1, source: 'client' });
      await controller.getReportDetail(req, res);
      expect(res.json).toHaveBeenCalledWith({ id: 1, source: 'client' });
    });
  });

  describe('putSettings success', () => {
    it('calls service and returns json', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_EDIT'];
      req.body = { enabled: true };
      mockService.putSettings.mockResolvedValue({ enabled: true });
      await controller.putSettings(req, res);
      expect(res.json).toHaveBeenCalledWith({ enabled: true });
    });
  });

  describe('getSkills', () => {
    it('returns 403 when missing permission', async () => {
      await controller.getSkills(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  describe('createSkill', () => {
    it('returns 201 and created skill', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_EDIT'];
      req.body = { title: 'T', content: 'C' };
      mockService.createSkill.mockResolvedValue({ id: 1, title: 'T' });
      await controller.createSkill(req, res);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ id: 1, title: 'T' });
    });
  });

  describe('updateSkill', () => {
    it('returns 404 when skill not found', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_EDIT'];
      req.params.id = '999';
      req.body = { title: 'T' };
      const err = new Error('Not found');
      err.code = 'P2025';
      mockService.updateSkill.mockRejectedValue(err);
      await controller.updateSkill(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('deleteSkill', () => {
    it('returns 204 on success', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_DELETE'];
      req.params.id = '1';
      mockService.deleteSkill.mockResolvedValue(undefined);
      await controller.deleteSkill(req, res);
      expect(res.status).toHaveBeenCalledWith(204);
    });
  });

  describe('getReports success', () => {
    it('returns list when user has READ', async () => {
      req.auth.pageAccess = ['API_PROD_ISSUE_AUTOMATION_READ'];
      mockService.listReports.mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
      await controller.getReports(req, res);
      expect(res.json).toHaveBeenCalledWith({ items: [], total: 0, page: 1, limit: 20 });
    });
  });
});
