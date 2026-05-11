
import { jest } from '@jest/globals';

const mockPool = {
    query: jest.fn(),
};

jest.unstable_mockModule('../../db.js', () => ({
    default: mockPool,
}));

const { handlers } = await import('./rdProjectTools.js');

describe('RD Project Tools', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('list_rd_projects', () => {
        it('should list projects with default limit', async () => {
            const mockProjects = [{ id: 1, name: 'Project 1' }];
            mockPool.query.mockResolvedValue([mockProjects]);

            const result = await handlers.list_rd_projects({});

            expect(result.success).toBe(true);
            expect(result.count).toBe(1);
            expect(result.projects).toEqual(mockProjects);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('SELECT'),
                [20]
            );
        });

        it('should filter by status', async () => {
            mockPool.query.mockResolvedValue([[]]);

            await handlers.list_rd_projects({ status: 'Active', limit: 10 });

            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('AND p.status = ?'),
                ['Active', 10]
            );
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.list_rd_projects({});

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('get_rd_project_details', () => {
        it('should return project details', async () => {
            const mockProject = { 
                id: 1, 
                name: 'Project 1', 
                members: JSON.stringify(['user1']),
                tags: JSON.stringify(['tag1'])
            };
            mockPool.query.mockResolvedValue([[mockProject]]);

            const result = await handlers.get_rd_project_details({ project_id: 1 });

            expect(result.success).toBe(true);
            expect(result.project.members).toEqual(['user1']);
            expect(result.project.tags).toEqual(['tag1']);
        });

        it('should return error if project not found', async () => {
            mockPool.query.mockResolvedValue([[]]);

            const result = await handlers.get_rd_project_details({ project_id: 999 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('Project not found');
        });

        it('should handle JSON parse errors gracefully', async () => {
            const mockProject = { 
                id: 1, 
                members: 'invalid-json',
                tags: 'invalid-json'
            };
            mockPool.query.mockResolvedValue([[mockProject]]);

            const result = await handlers.get_rd_project_details({ project_id: 1 });

            expect(result.success).toBe(true);
            expect(result.project.members).toBe('invalid-json');
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.get_rd_project_details({ project_id: 1 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('list_rd_project_tasks', () => {
        it('should list tasks for a project', async () => {
            const mockTasks = [{ id: 1, title: 'Task 1' }];
            mockPool.query.mockResolvedValue([mockTasks]);

            const result = await handlers.list_rd_project_tasks({ project_id: 1 });

            expect(result.success).toBe(true);
            expect(result.tasks).toEqual(mockTasks);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('WHERE t.project_id = ?'),
                [1, 50]
            );
        });

        it('should filter by status', async () => {
            mockPool.query.mockResolvedValue([[]]);

            await handlers.list_rd_project_tasks({ project_id: 1, status: 'Open' });

            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('AND t.status = ?'),
                [1, 'Open', 50]
            );
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.list_rd_project_tasks({ project_id: 1 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('get_rd_task_details', () => {
        it('should return task details with follow-ups and customer names', async () => {
            const mockTask = { id: 1, title: 'Task 1', customer_ids: JSON.stringify([1, 2]) };
            const mockFollowUps = [{ content: 'Update' }];
            const mockCustomers = [{ company_name: 'C1' }, { company_name: 'C2' }];

            mockPool.query
                .mockResolvedValueOnce([[mockTask]]) // Get Task
                .mockResolvedValueOnce([mockFollowUps]) // Get Follow-ups
                .mockResolvedValueOnce([mockCustomers]); // Get Customers

            const result = await handlers.get_rd_task_details({ task_id: 1 });

            expect(result.success).toBe(true);
            expect(result.task.customer_names).toEqual(['C1', 'C2']);
            expect(result.follow_ups).toEqual(mockFollowUps);
        });

        it('should return error if task not found', async () => {
            mockPool.query.mockResolvedValueOnce([[]]);

            const result = await handlers.get_rd_task_details({ task_id: 999 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('Task not found');
        });

        it('should handle customer_ids as existing array', async () => {
            const mockTask = { id: 1, customer_ids: [1, 2] };
            const mockFollowUps = [];
            const mockCustomers = [{ company_name: 'C1' }, { company_name: 'C2' }];

            mockPool.query
                .mockResolvedValueOnce([[mockTask]])
                .mockResolvedValueOnce([mockFollowUps])
                .mockResolvedValueOnce([mockCustomers]);

            const result = await handlers.get_rd_task_details({ task_id: 1 });

            expect(result.success).toBe(true);
            expect(result.task.customer_names).toEqual(['C1', 'C2']);
        });

        it('should handle customer_ids parsing error or empty', async () => {
            const mockTask = { id: 1, customer_ids: 'invalid' };
            mockPool.query
                .mockResolvedValueOnce([[mockTask]])
                .mockResolvedValueOnce([[]]); // No follow-ups

            const result = await handlers.get_rd_task_details({ task_id: 1 });

            expect(result.success).toBe(true);
            expect(result.task.customer_names).toBeUndefined();
        });
        
         it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.get_rd_task_details({ task_id: 1 });

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });

    describe('search_rd_tasks', () => {
        it('should search tasks', async () => {
            const mockMatches = [{ id: 1, title: 'Search Match' }];
            mockPool.query.mockResolvedValue([mockMatches]);

            const result = await handlers.search_rd_tasks({ query: 'bug' });

            expect(result.success).toBe(true);
            expect(result.matches).toEqual(mockMatches);
            expect(mockPool.query).toHaveBeenCalledWith(
                expect.stringContaining('LIKE ?'),
                ['%bug%', '%bug%', 20]
            );
        });

        it('should return error if query is missing', async () => {
            const result = await handlers.search_rd_tasks({});

            expect(result.success).toBe(false);
            expect(result.error).toBe('Query is required');
        });

        it('should handle database errors', async () => {
            mockPool.query.mockRejectedValue(new Error('DB Error'));

            const result = await handlers.search_rd_tasks({ query: 'bug' });

            expect(result.success).toBe(false);
            expect(result.error).toBe('DB Error');
        });
    });
});
