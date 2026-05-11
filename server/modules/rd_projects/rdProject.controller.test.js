
import { jest } from '@jest/globals';

// Mock dependencies BEFORE importing the controller
jest.unstable_mockModule('./rdProject.service.js', () => ({
  getProjects: jest.fn(),
  getTaskViews: jest.fn(),
  putTaskViews: jest.fn(),
  createProject: jest.fn(),
  updateProject: jest.fn(),
  deleteProject: jest.fn(),
  getTasks: jest.fn(),
  getAllTasks: jest.fn(),
  getTasksByCustomer: jest.fn(),
  getMyTasks: jest.fn(),
  createTask: jest.fn(),
  updateTask: jest.fn(),
  updateTaskStatus: jest.fn(),
  deleteTask: jest.fn(),
  getFollowUps: jest.fn(),
  createFollowUp: jest.fn(),
}));

// Dynamic imports
const rdProjectService = await import('./rdProject.service.js');
const rdProjectController = await import('./rdProject.controller.js');

describe('RD Project Controller', () => {
  let req, res;

  beforeEach(() => {
    req = {
      params: {},
      query: {},
      body: {},
      headers: {
        'x-user-id': '1',
        'x-user-role': 'Admin',
        'x-user-name': 'Test User',
      },
      auth: { pageAccess: ['API_RD_PROJECTS_EDIT'] },
      ip: '127.0.0.1',
    };
    res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
    };
    jest.clearAllMocks();
  });

  describe('Projects', () => {
    describe('task views', () => {
      it('should return task views', async () => {
        const mockViews = [{ id: '1', name: 'My View', filters: { search: 'abc' } }];
        rdProjectService.getTaskViews.mockResolvedValue(mockViews);
        req.params.projectId = 'p1';

        await rdProjectController.getTaskViews(req, res);

        expect(rdProjectService.getTaskViews).toHaveBeenCalledWith('1', true, 'p1');
        expect(res.json).toHaveBeenCalledWith({ views: mockViews });
      });

      it('should save task views', async () => {
        const mockViews = [{ id: '1', name: 'My View', filters: { search: 'abc' } }];
        rdProjectService.putTaskViews.mockResolvedValue(mockViews);
        req.params.projectId = 'p1';
        req.body = { views: mockViews };

        await rdProjectController.putTaskViews(req, res);

        expect(rdProjectService.putTaskViews).toHaveBeenCalledWith('1', true, 'p1', mockViews);
        expect(res.json).toHaveBeenCalledWith({ views: mockViews });
      });
    });

    describe('getProjects', () => {
      it('should return projects', async () => {
        const mockProjects = [{ id: 'p1', name: 'Project 1' }];
        rdProjectService.getProjects.mockResolvedValue(mockProjects);

        await rdProjectController.getProjects(req, res);

        expect(rdProjectService.getProjects).toHaveBeenCalledWith('1', true);
        expect(res.json).toHaveBeenCalledWith(mockProjects);
      });

      it('should handle errors', async () => {
        rdProjectService.getProjects.mockRejectedValue(new Error('Fetch error'));

        await rdProjectController.getProjects(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Failed to fetch R&D projects' }));
      });
    });

    describe('createProject', () => {
      it('should create project', async () => {
        const mockProject = { id: 'p1', name: 'New Project' };
        rdProjectService.createProject.mockResolvedValue(mockProject);
        req.body = { name: 'New Project' };

        await rdProjectController.createProject(req, res);

        expect(rdProjectService.createProject).toHaveBeenCalledWith('1', 'Test User', '127.0.0.1', req.body);
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(mockProject);
      });

      it('should use default values for user name and ip', async () => {
        const mockProject = { id: 'p1', name: 'New Project' };
        rdProjectService.createProject.mockResolvedValue(mockProject);
        req.body = { name: 'New Project' };
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.createProject(req, res);

        expect(rdProjectService.createProject).toHaveBeenCalledWith('1', 'Unknown', 'unknown', req.body);
      });

      it('should handle errors', async () => {
        rdProjectService.createProject.mockRejectedValue(new Error('Create error'));

        await rdProjectController.createProject(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Failed to create R&D project' }));
      });
    });

    describe('updateProject', () => {
      it('should update project', async () => {
        const mockProject = { id: 'p1', name: 'Updated Project' };
        rdProjectService.updateProject.mockResolvedValue(mockProject);
        req.params.id = 'p1';
        req.body = { name: 'Updated Project' };

        await rdProjectController.updateProject(req, res);

        expect(rdProjectService.updateProject).toHaveBeenCalledWith('1', 'Test User', true, '127.0.0.1', 'p1', req.body);
        expect(res.json).toHaveBeenCalledWith(mockProject);
      });

      it('should use default values for user name and ip', async () => {
        const mockProject = { id: 'p1', name: 'Updated Project' };
        rdProjectService.updateProject.mockResolvedValue(mockProject);
        req.params.id = 'p1';
        req.body = { name: 'Updated Project' };
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.updateProject(req, res);

        expect(rdProjectService.updateProject).toHaveBeenCalledWith('1', 'Unknown', true, 'unknown', 'p1', req.body);
      });

      it('should handle unauthorized error', async () => {
        rdProjectService.updateProject.mockRejectedValue(new Error('Unauthorized'));
        req.params.id = 'p1';

        await rdProjectController.updateProject(req, res);

        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized access to project' });
      });

      it('should handle other errors', async () => {
        rdProjectService.updateProject.mockRejectedValue(new Error('Update error'));
        req.params.id = 'p1';

        await rdProjectController.updateProject(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Failed to update R&D project' }));
      });
    });

    describe('deleteProject', () => {
      it('should delete project', async () => {
        rdProjectService.deleteProject.mockResolvedValue({ success: true });
        req.params.id = 'p1';

        await rdProjectController.deleteProject(req, res);

        expect(rdProjectService.deleteProject).toHaveBeenCalledWith('1', 'Test User', true, '127.0.0.1', 'p1');
        expect(res.json).toHaveBeenCalledWith({ success: true });
      });

      it('should use default values for user name and ip', async () => {
        rdProjectService.deleteProject.mockResolvedValue({ success: true });
        req.params.id = 'p1';
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.deleteProject(req, res);

        expect(rdProjectService.deleteProject).toHaveBeenCalledWith('1', 'Unknown', true, 'unknown', 'p1');
      });

      it('should handle unauthorized error', async () => {
        rdProjectService.deleteProject.mockRejectedValue(new Error('Unauthorized'));
        req.params.id = 'p1';

        await rdProjectController.deleteProject(req, res);

        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized access to project' });
      });

      it('should handle other errors', async () => {
        rdProjectService.deleteProject.mockRejectedValue(new Error('Delete error'));
        req.params.id = 'p1';

        await rdProjectController.deleteProject(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete R&D project' });
      });
    });
  });

  describe('Tasks', () => {
    describe('getTasksPaginated', () => {
      it('should return paginated tasks and bypass membership scope', async () => {
        const mockPayload = { data: [{ id: 't1', title: 'Task 1' }], pagination: { page: 1, total: 1 } };
        rdProjectService.getTasks.mockResolvedValue(mockPayload);
        req.query = { search: 'abc', page: '1', limit: '25' };

        await rdProjectController.getTasksPaginated(req, res);

        expect(rdProjectService.getTasks).toHaveBeenCalledWith(
          '1',
          true,
          null,
          'abc',
          '1',
          '25',
          { status: undefined, priority: undefined, category: undefined, assignee: undefined, sort: undefined, sortBy: undefined, sortOrder: undefined, iterationId: undefined },
          { bypassMembershipScope: true }
        );
        expect(res.json).toHaveBeenCalledWith(mockPayload);
      });

      it('should handle getTasksPaginated errors', async () => {
        rdProjectService.getTasks.mockRejectedValue(new Error('Fetch error'));

        await rdProjectController.getTasksPaginated(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch R&D tasks' });
      });
    });

    describe('getTasks', () => {
      it('should return tasks', async () => {
        const mockTasks = [{ id: 't1', title: 'Task 1' }];
        rdProjectService.getTasks.mockResolvedValue(mockTasks);
        req.params.projectId = 'p1';
        req.query = { search: 'test' };

        await rdProjectController.getTasks(req, res);

        expect(rdProjectService.getTasks).toHaveBeenCalledWith(
          '1',
          true,
          'p1',
          'test',
          undefined,
          undefined,
          { status: undefined, priority: undefined, category: undefined, assignee: undefined, sort: undefined, sortBy: undefined, sortOrder: undefined, iterationId: undefined }
        );
        expect(res.json).toHaveBeenCalledWith(mockTasks);
      });

      it('should handle unauthorized error', async () => {
        rdProjectService.getTasks.mockRejectedValue(new Error('Unauthorized'));

        await rdProjectController.getTasks(req, res);

        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized access to project' });
      });

      it('should handle other errors', async () => {
        rdProjectService.getTasks.mockRejectedValue(new Error('Fetch error'));

        await rdProjectController.getTasks(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch R&D tasks' });
      });
    });

    describe('getAllTasks', () => {
      it('should return all tasks', async () => {
        const mockTasks = [{ id: 't1', title: 'Task 1' }];
        rdProjectService.getAllTasks.mockResolvedValue(mockTasks);

        await rdProjectController.getAllTasks(req, res);

        expect(rdProjectService.getAllTasks).toHaveBeenCalledWith('1', true);
        expect(res.json).toHaveBeenCalledWith(mockTasks);
      });

      it('should handle errors', async () => {
        rdProjectService.getAllTasks.mockRejectedValue(new Error('Fetch error'));

        await rdProjectController.getAllTasks(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch all R&D tasks' });
      });
    });

    describe('getTasksByCustomer', () => {
      it('should return customer scoped tasks', async () => {
        const mockPayload = {
          data: [{ id: 't1', title: 'Task 1' }],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }
        };
        rdProjectService.getTasksByCustomer.mockResolvedValue(mockPayload);
        req.params.customerId = '7';
        req.query = { page: '1', limit: '20' };

        await rdProjectController.getTasksByCustomer(req, res);

        expect(rdProjectService.getTasksByCustomer).toHaveBeenCalledWith('1', true, '7', '1', '20');
        expect(res.json).toHaveBeenCalledWith(mockPayload);
      });

      it('should handle errors', async () => {
        rdProjectService.getTasksByCustomer.mockRejectedValue(new Error('Fetch error'));
        req.params.customerId = '7';

        await rdProjectController.getTasksByCustomer(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch customer R&D tasks' });
      });
    });

    describe('getMyTasks', () => {
      it('should return my tasks', async () => {
        const mockTasks = [{ id: 't1', title: 'Task 1' }];
        rdProjectService.getMyTasks.mockResolvedValue(mockTasks);

        await rdProjectController.getMyTasks(req, res);

        expect(rdProjectService.getMyTasks).toHaveBeenCalledWith('1', true);
        expect(res.json).toHaveBeenCalledWith(mockTasks);
      });

      it('should handle errors', async () => {
        rdProjectService.getMyTasks.mockRejectedValue(new Error('Fetch error'));

        await rdProjectController.getMyTasks(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch my R&D tasks' });
      });
    });

    describe('createTask', () => {
      it('should create task', async () => {
        const mockTask = { id: 't1', title: 'New Task' };
        rdProjectService.createTask.mockResolvedValue(mockTask);
        req.body = { title: 'New Task' };

        await rdProjectController.createTask(req, res);

        expect(rdProjectService.createTask).toHaveBeenCalledWith('1', true, 'Test User', '127.0.0.1', req.body);
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(mockTask);
      });

      it('should use default values for user name and ip', async () => {
        const mockTask = { id: 't1', title: 'New Task' };
        rdProjectService.createTask.mockResolvedValue(mockTask);
        req.body = { title: 'New Task' };
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.createTask(req, res);

        expect(rdProjectService.createTask).toHaveBeenCalledWith('1', true, 'Unknown', 'unknown', req.body);
      });

      it('should handle errors', async () => {
        rdProjectService.createTask.mockRejectedValue(new Error('Create error'));

        await rdProjectController.createTask(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create R&D task' });
      });
    });

    describe('updateTask', () => {
      it('should update task', async () => {
        const mockTask = { id: 't1', title: 'Updated Task' };
        rdProjectService.updateTask.mockResolvedValue(mockTask);
        req.params.id = 't1';
        req.body = { title: 'Updated Task' };

        await rdProjectController.updateTask(req, res);

        expect(rdProjectService.updateTask).toHaveBeenCalledWith('1', 'Test User', '127.0.0.1', 't1', req.body);
        expect(res.json).toHaveBeenCalledWith(mockTask);
      });

      it('should use default values for user name and ip', async () => {
        const mockTask = { id: 't1', title: 'Updated Task' };
        rdProjectService.updateTask.mockResolvedValue(mockTask);
        req.params.id = 't1';
        req.body = { title: 'Updated Task' };
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.updateTask(req, res);

        expect(rdProjectService.updateTask).toHaveBeenCalledWith('1', 'Unknown', 'unknown', 't1', req.body);
      });

      it('should handle errors', async () => {
        rdProjectService.updateTask.mockRejectedValue(new Error('Update error'));

        await rdProjectController.updateTask(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update R&D task' });
      });
    });

    describe('updateTaskStatus', () => {
      it('should update task status', async () => {
        const mockTask = { id: 't1', status: 'In Progress' };
        rdProjectService.updateTaskStatus.mockResolvedValue(mockTask);
        req.params.id = 't1';
        req.body = { status: 'In Progress' };

        await rdProjectController.updateTaskStatus(req, res);

        expect(rdProjectService.updateTaskStatus).toHaveBeenCalledWith('1', 'Test User', '127.0.0.1', 't1', 'In Progress');
        expect(res.json).toHaveBeenCalledWith(mockTask);
      });

      it('should use default values for user name and ip', async () => {
        const mockTask = { id: 't1', status: 'In Progress' };
        rdProjectService.updateTaskStatus.mockResolvedValue(mockTask);
        req.params.id = 't1';
        req.body = { status: 'In Progress' };
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.updateTaskStatus(req, res);

        expect(rdProjectService.updateTaskStatus).toHaveBeenCalledWith('1', 'Unknown', 'unknown', 't1', 'In Progress');
      });

      it('should handle errors', async () => {
        rdProjectService.updateTaskStatus.mockRejectedValue(new Error('Update error'));

        await rdProjectController.updateTaskStatus(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update task status' });
      });
    });

    describe('deleteTask', () => {
      it('should delete task', async () => {
        rdProjectService.deleteTask.mockResolvedValue({ success: true });
        req.params.id = 't1';

        await rdProjectController.deleteTask(req, res);

        expect(rdProjectService.deleteTask).toHaveBeenCalledWith('1', 'Test User', '127.0.0.1', 't1');
        expect(res.json).toHaveBeenCalledWith({ success: true });
      });

      it('should use default values for user name and ip', async () => {
        rdProjectService.deleteTask.mockResolvedValue({ success: true });
        req.params.id = 't1';
        req.headers['x-user-name'] = undefined;
        req.ip = undefined;

        await rdProjectController.deleteTask(req, res);

        expect(rdProjectService.deleteTask).toHaveBeenCalledWith('1', 'Unknown', 'unknown', 't1');
      });

      it('should handle errors', async () => {
        rdProjectService.deleteTask.mockRejectedValue(new Error('Delete error'));

        await rdProjectController.deleteTask(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete task' });
      });
    });
  });

  describe('FollowUps', () => {
    describe('getFollowUps', () => {
      it('should return follow ups', async () => {
        const mockFollowUps = [{ id: 'f1', content: 'Note' }];
        rdProjectService.getFollowUps.mockResolvedValue(mockFollowUps);
        req.params.taskId = 't1';

        await rdProjectController.getFollowUps(req, res);

        expect(rdProjectService.getFollowUps).toHaveBeenCalledWith('t1');
        expect(res.json).toHaveBeenCalledWith(mockFollowUps);
      });

      it('should handle errors', async () => {
        rdProjectService.getFollowUps.mockRejectedValue(new Error('Fetch error'));

        await rdProjectController.getFollowUps(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch follow-ups' });
      });
    });

    describe('createFollowUp', () => {
      it('should create follow up', async () => {
        const mockFollowUp = { id: 'f1', content: 'Note' };
        rdProjectService.createFollowUp.mockResolvedValue(mockFollowUp);
        req.params.taskId = 't1';
        req.body = { content: 'Note' };

        await rdProjectController.createFollowUp(req, res);

        expect(rdProjectService.createFollowUp).toHaveBeenCalledWith('1', 'Note', 't1');
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(mockFollowUp);
      });

      it('should return 401 if no user id', async () => {
        req.headers['x-user-id'] = undefined;

        await rdProjectController.createFollowUp(req, res);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
      });

      it('should handle errors', async () => {
        rdProjectService.createFollowUp.mockRejectedValue(new Error('Create error'));

        await rdProjectController.createFollowUp(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create follow-up' });
      });
    });
  });
});
