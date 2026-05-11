
import { jest } from '@jest/globals';

const mockProjectService = {
    getProjects: jest.fn(),
    getProjectEvents: jest.fn(),
    createProjectEvent: jest.fn(),
    createProject: jest.fn(),
    updateProject: jest.fn(),
    deleteProject: jest.fn(),
};

jest.unstable_mockModule('./project.service.js', () => mockProjectService);

jest.unstable_mockModule('./projectAccess.js', () => ({
    buildSalesProjectsListAccessCtx: jest.fn(() => ({ fullScope: true, userId: null })),
    requireSalesProjectAccessOr404: jest.fn().mockResolvedValue(true),
    requireProjectEventBelongsToProject: jest.fn().mockResolvedValue(true),
}));

const {
    getProjects,
    getProjectEvents,
    createProjectEvent,
    createProject,
    updateProject,
    deleteProject
} = await import('./project.controller.js');

describe('Project Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            headers: {
                'x-user-name': 'Test User'
            },
            params: {},
            query: {},
            body: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getProjects', () => {
        it('should return projects', async () => {
            mockProjectService.getProjects.mockResolvedValue([{ id: 1 }]);
            await getProjects(req, res);
            expect(mockProjectService.getProjects).toHaveBeenCalledWith({ fullScope: true, userId: null });
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            mockProjectService.getProjects.mockRejectedValue(new Error('DB Error'));
            await getProjects(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch projects' });
        });
    });

    describe('getProjectEvents', () => {
        it('should return events', async () => {
            req.params.id = '1';
            req.query = {};
            mockProjectService.getProjectEvents.mockResolvedValue([{ id: 1 }]);
            await getProjectEvents(req, res);
            expect(mockProjectService.getProjectEvents).toHaveBeenCalledWith('1', {});
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockProjectService.getProjectEvents.mockRejectedValue(new Error('DB Error'));
            await getProjectEvents(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch project events' });
        });
    });

    describe('createProjectEvent', () => {
        it('should create event', async () => {
            req.params.id = '1';
            req.body = { description: 'New Event' };
            mockProjectService.createProjectEvent.mockResolvedValue({ id: 1 });

            await createProjectEvent(req, res);

            expect(mockProjectService.createProjectEvent).toHaveBeenCalledWith('1', { description: 'New Event' }, 'Test User');
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should use default system user if no header', async () => {
            req.params.id = '1';
            req.headers = {};
            req.body = { description: 'New Event' };
            mockProjectService.createProjectEvent.mockResolvedValue({ id: 1 });

            await createProjectEvent(req, res);

            expect(mockProjectService.createProjectEvent).toHaveBeenCalledWith('1', { description: 'New Event' }, 'System');
        });

        it('should return 400 if missing description', async () => {
            req.params.id = '1';
            req.body = {};
            await createProjectEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Description is required' });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            req.body = { description: 'New Event' };
            mockProjectService.createProjectEvent.mockRejectedValue(new Error('DB Error'));
            await createProjectEvent(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create event' });
        });
    });

    describe('createProject', () => {
        it('should create project', async () => {
            req.body = { customerId: 1, name: 'Project A' };
            mockProjectService.createProject.mockResolvedValue({ id: 1 });

            await createProject(req, res);

            expect(mockProjectService.createProject).toHaveBeenCalledWith(
                { customerId: 1, name: 'Project A', actorUserId: undefined },
                'Test User'
            );
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should return 400 if missing fields', async () => {
            req.body = { name: 'Project A' };
            await createProject(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Customer and Project Name are required' });
        });

        it('should return 400 if invalid customerId', async () => {
            req.body = { customerId: 'invalid', name: 'Project A' };
            await createProject(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid Customer ID' });
        });

        it('should use default system user if no header', async () => {
            req.headers = {};
            req.body = { customerId: 1, name: 'Project A' };
            mockProjectService.createProject.mockResolvedValue({ id: 1 });

            await createProject(req, res);

            expect(mockProjectService.createProject).toHaveBeenCalledWith(
                { customerId: 1, name: 'Project A', actorUserId: undefined },
                'System'
            );
        });

        it('should handle errors', async () => {
            req.body = { customerId: 1, name: 'Project A' };
            mockProjectService.createProject.mockRejectedValue(new Error('DB Error'));
            await createProject(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create project', details: 'DB Error' });
        });
    });

    describe('updateProject', () => {
        it('should update project', async () => {
            req.params.id = '1';
            req.body = { name: 'Updated' };
            mockProjectService.updateProject.mockResolvedValue({ id: 1 });

            await updateProject(req, res);

            expect(mockProjectService.updateProject).toHaveBeenCalledWith('1', { name: 'Updated' }, 'Test User');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should use default system user if no header', async () => {
            req.params.id = '1';
            req.headers = {};
            req.body = { name: 'Updated' };
            mockProjectService.updateProject.mockResolvedValue({ id: 1 });

            await updateProject(req, res);

            expect(mockProjectService.updateProject).toHaveBeenCalledWith('1', { name: 'Updated' }, 'System');
        });

        it('should handle not found error', async () => {
            req.params.id = '1';
            const error = new Error('Not Found');
            error.code = 'P2025';
            mockProjectService.updateProject.mockRejectedValue(error);

            await updateProject(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Project not found' });
        });

        it('should handle generic errors', async () => {
            req.params.id = '1';
            mockProjectService.updateProject.mockRejectedValue(new Error('DB Error'));
            await updateProject(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update project' });
        });
    });

    describe('deleteProject', () => {
        it('should delete project', async () => {
            req.params.id = '1';
            mockProjectService.deleteProject.mockResolvedValue({ id: 1 });

            await deleteProject(req, res);

            expect(mockProjectService.deleteProject).toHaveBeenCalledWith('1', 'Test User');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should use default system user if no header', async () => {
            req.params.id = '1';
            req.headers = {};
            mockProjectService.deleteProject.mockResolvedValue({ id: 1 });

            await deleteProject(req, res);

            expect(mockProjectService.deleteProject).toHaveBeenCalledWith('1', 'System');
        });

        it('should handle linked quote error', async () => {
            req.params.id = '1';
            mockProjectService.deleteProject.mockRejectedValue(new Error('Cannot delete project that is linked to a quote'));

            await deleteProject(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Cannot delete project that is linked to a quote' });
        });

        it('should handle generic errors', async () => {
            req.params.id = '1';
            mockProjectService.deleteProject.mockRejectedValue(new Error('DB Error'));
            await deleteProject(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete project' });
        });
    });
});
