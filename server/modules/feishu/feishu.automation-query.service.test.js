/**
 * feishu.automation-query.service — getPersonalDailySummary 单元测试
 * 验证 PRD 056 增强后的查询逻辑：blocker 解析、项目名/迭代名、今日日程
 */

import { jest } from '@jest/globals';

const mockPrisma = {
    users: { findUnique: jest.fn(), findMany: jest.fn() },
    rd_tasks: { findMany: jest.fn() },
    rd_projects: { findMany: jest.fn() },
    product_iterations: { findMany: jest.fn(), findUnique: jest.fn() },
    todos: { findMany: jest.fn() },
    tickets: { findMany: jest.fn() },
    project_events: { findMany: jest.fn() },
    project_schedule_events: { findMany: jest.fn() },
    projects: { findMany: jest.fn(), findUnique: jest.fn() },
    customers: { findUnique: jest.fn() },
    release_history: { findFirst: jest.fn() },
    $queryRaw: jest.fn(),
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));
jest.unstable_mockModule('./feishu.logger.js', () => ({
    createFeishuLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));
jest.unstable_mockModule('./feishu.holiday.service.js', () => ({
    nthWorkdayBefore: jest.fn(async (endDate, n) => {
        const c = new Date(endDate.getTime());
        c.setUTCDate(c.getUTCDate() - n);
        return c;
    }),
}));

const { getPersonalDailySummary, getProjectProgress } = await import('./feishu.automation-query.service.js');

describe('getPersonalDailySummary', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockPrisma.$queryRaw.mockResolvedValue([]);
        mockPrisma.release_history.findFirst.mockResolvedValue(null);
    });

    it('should return null for unknown user', async () => {
        mockPrisma.users.findUnique.mockResolvedValue(null);
        const result = await getPersonalDailySummary(999);
        expect(result).toBeNull();
    });

    it('should return enriched todayTodos with taskNo, projectName, iterationName, taskUrl', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: '张三', email: 'z@test.com' });
        mockPrisma.rd_tasks.findMany.mockImplementation(({ where }) => {
            if (where.assigned_to === 1) {
                return Promise.resolve([{
                    id: 'task-1', title: '修复 bug', status: 'InProgress', priority: 'High',
                    iteration_id: 'iter-1', project_id: 'proj-1', due_date: null,
                    task_no: 101, blocked_by_task_id: null, blocker_reason: null,
                }]);
            }
            // getIterationProgress queries rd_tasks by iteration_id
            if (where.iteration_id === 'iter-1') {
                return Promise.resolve([
                    { id: 'task-1', status: 'InProgress', priority: 'High', title: '修复 bug', assigned_to: 1 },
                ]);
            }
            return Promise.resolve([]);
        });
        mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'proj-1', name: '核心平台' }]);
        mockPrisma.product_iterations.findMany.mockResolvedValue([
            { id: 'iter-1', name: 'v2.1', end_date: new Date('2026-04-05'), start_date: new Date('2026-03-20'), in_progress_at: new Date('2026-03-20'), status: 'InProgress' },
        ]);
        mockPrisma.product_iterations.findUnique.mockResolvedValue({
            id: 'iter-1', name: 'v2.1', status: 'InProgress', in_progress_at: new Date('2026-03-20'), project_id: 'proj-1',
        });
        mockPrisma.todos.findMany.mockResolvedValue([]);
        mockPrisma.project_schedule_events.findMany.mockResolvedValue([]);
        mockPrisma.projects.findMany.mockResolvedValue([]);

        const result = await getPersonalDailySummary(1);

        expect(result.userId).toBe(1);
        expect(result.userName).toBe('张三');
        expect(result.todayTodos).toHaveLength(1);

        const todo = result.todayTodos[0];
        expect(todo.taskNo).toBe(101);
        expect(todo.projectName).toBe('核心平台');
        expect(todo.iterationName).toBe('v2.1');
        expect(todo.taskUrl).toContain('/rd-projects/proj-1/tasks/task-1');
    });

    it('should resolve blocker info with cross-project flag', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: '张三', email: 'z@test.com' });
        mockPrisma.rd_tasks.findMany.mockImplementation(({ where }) => {
            if (where.assigned_to === 1) {
                return Promise.resolve([{
                    id: 'task-1', title: '前端开发', status: 'Blocked', priority: 'High',
                    iteration_id: 'iter-1', project_id: 'proj-1', due_date: null,
                    task_no: 201, blocked_by_task_id: 'blocker-1', blocker_reason: '接口未完成',
                }]);
            }
            if (where.id?.in) {
                return Promise.resolve([{
                    id: 'blocker-1', title: '接口开发', task_no: 100, project_id: 'proj-2', status: 'InProgress',
                }]);
            }
            if (where.iteration_id === 'iter-1') {
                return Promise.resolve([
                    { id: 'task-1', status: 'Blocked', priority: 'High', title: '前端开发', assigned_to: 1 },
                ]);
            }
            return Promise.resolve([]);
        });
        mockPrisma.rd_projects.findMany.mockResolvedValue([
            { id: 'proj-1', name: '前端项目' },
            { id: 'proj-2', name: '后端项目' },
        ]);
        mockPrisma.product_iterations.findMany.mockResolvedValue([
            { id: 'iter-1', name: 'v3.0', end_date: null, start_date: null, in_progress_at: null, status: 'InProgress' },
        ]);
        mockPrisma.product_iterations.findUnique.mockResolvedValue({
            id: 'iter-1', name: 'v3.0', status: 'InProgress', in_progress_at: null, project_id: null,
        });
        mockPrisma.todos.findMany.mockResolvedValue([]);

        const result = await getPersonalDailySummary(1);
        const todo = result.todayTodos[0];

        expect(todo.blockerInfo).not.toBeNull();
        expect(todo.blockerInfo.title).toBe('接口开发');
        expect(todo.blockerInfo.taskNo).toBe(100);
        expect(todo.blockerInfo.crossProject).toBe(true);
        expect(todo.blockerInfo.projectName).toBe('后端项目');
        expect(todo.blockerInfo.reason).toBe('接口未完成');
    });

    it('should not include blockerInfo when blocker is completed', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: '张三', email: 'z@test.com' });
        mockPrisma.rd_tasks.findMany.mockImplementation(({ where }) => {
            if (where.assigned_to === 1) {
                return Promise.resolve([{
                    id: 'task-1', title: '前端开发', status: 'Blocked', priority: 'High',
                    iteration_id: null, project_id: 'proj-1', due_date: null,
                    task_no: 201, blocked_by_task_id: 'blocker-1', blocker_reason: null,
                }]);
            }
            if (where.id?.in) {
                return Promise.resolve([{
                    id: 'blocker-1', title: '接口开发', task_no: 100, project_id: 'proj-2', status: 'Closed',
                }]);
            }
            return Promise.resolve([]);
        });
        mockPrisma.rd_projects.findMany.mockResolvedValue([
            { id: 'proj-1', name: '前端项目' },
            { id: 'proj-2', name: '后端项目' },
        ]);
        mockPrisma.product_iterations.findMany.mockResolvedValue([]);
        mockPrisma.todos.findMany.mockResolvedValue([]);

        const result = await getPersonalDailySummary(1);
        expect(result.todayTodos[0].blockerInfo).toBeNull();
    });

    it('should include overdue risk items', async () => {
        const pastDate = new Date(Date.now() - 3 * 86400000);
        mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: '张三', email: 'z@test.com' });
        mockPrisma.rd_tasks.findMany.mockImplementation(({ where }) => {
            if (where.assigned_to === 1) {
                return Promise.resolve([{
                    id: 'task-1', title: '超期任务', status: 'InProgress', priority: 'Medium',
                    iteration_id: null, project_id: 'proj-1', due_date: pastDate,
                    task_no: 301, blocked_by_task_id: null, blocker_reason: null,
                }]);
            }
            return Promise.resolve([]);
        });
        mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'proj-1', name: '项目A' }]);
        mockPrisma.product_iterations.findMany.mockResolvedValue([]);
        mockPrisma.todos.findMany.mockResolvedValue([]);

        const result = await getPersonalDailySummary(1);

        expect(result.riskItems.length).toBeGreaterThanOrEqual(1);
        expect(result.riskItems[0].reason).toContain('超期');
    });

    it('should include iterationDigests with endDate and dayIndex', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: '张三', email: 'z@test.com' });
        const inProgressAt = new Date(Date.now() - 5 * 86400000);
        mockPrisma.rd_tasks.findMany.mockImplementation(({ where }) => {
            if (where.assigned_to === 1) {
                return Promise.resolve([{
                    id: 'task-1', title: '任务1', status: 'InProgress', priority: 'Medium',
                    iteration_id: 'iter-1', project_id: 'proj-1', due_date: null,
                    task_no: 1, blocked_by_task_id: null, blocker_reason: null,
                }]);
            }
            if (where.iteration_id === 'iter-1' && where.parent_id === null) {
                return Promise.resolve([
                    { id: 'task-1', status: 'InProgress', priority: 'Medium', title: '任务1', assigned_to: 1 },
                    { id: 'task-2', status: 'Closed', priority: 'Low', title: '任务2', assigned_to: 1 },
                ]);
            }
            return Promise.resolve([]);
        });
        mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'proj-1', name: '项目A' }]);
        mockPrisma.product_iterations.findMany.mockResolvedValue([{
            id: 'iter-1', name: 'v2.0', end_date: new Date('2026-04-10'), start_date: new Date('2026-03-20'),
            in_progress_at: inProgressAt, status: 'InProgress',
        }]);
        mockPrisma.product_iterations.findUnique.mockResolvedValue({
            id: 'iter-1', name: 'v2.0', status: 'InProgress', in_progress_at: inProgressAt, project_id: 'proj-1',
        });
        mockPrisma.todos.findMany.mockResolvedValue([]);

        const result = await getPersonalDailySummary(1);

        expect(result.iterationDigests).toHaveLength(1);
        const iter = result.iterationDigests[0];
        expect(iter.name).toBe('v2.0');
        expect(iter.endDate).toBeDefined();
        expect(iter.dayIndex).toBeGreaterThanOrEqual(5);
        expect(iter.rate).toBe(50);
    });

    it('should return todayScheduleEvents from related sales projects', async () => {
        mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: '张三', email: 'z@test.com' });
        mockPrisma.rd_tasks.findMany.mockResolvedValue([]);
        mockPrisma.rd_projects.findMany.mockResolvedValue([]);
        mockPrisma.product_iterations.findMany.mockResolvedValue([]);
        mockPrisma.todos.findMany.mockResolvedValue([{ project_id: 10 }]);
        mockPrisma.project_schedule_events.findMany.mockResolvedValue([
            { id: 1, title: '产品评审', type: 'Meeting', start_date: new Date(), project_id: 10 },
        ]);
        mockPrisma.projects.findMany.mockResolvedValue([{ id: 10, name: '客户A项目' }]);

        const result = await getPersonalDailySummary(1);

        expect(result.todayScheduleEvents).toHaveLength(1);
        expect(result.todayScheduleEvents[0].title).toBe('产品评审');
        expect(result.todayScheduleEvents[0].projectName).toBe('客户A项目');
    });
});

describe('getProjectProgress', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockPrisma.$queryRaw.mockResolvedValue([]);
        mockPrisma.customers.findUnique.mockResolvedValue({ company_name: '客户甲' });
        mockPrisma.project_events.findMany.mockResolvedValue([]);
        mockPrisma.todos.findMany.mockResolvedValue([]);
        mockPrisma.tickets.findMany.mockResolvedValue([]);
        mockPrisma.users.findMany.mockResolvedValue([]);
    });

    it('returns null when project missing', async () => {
        mockPrisma.projects.findUnique.mockResolvedValue(null);
        expect(await getProjectProgress(999)).toBeNull();
    });

    it('includes ticketStats and projectOwnerId for linked tickets', async () => {
        mockPrisma.projects.findUnique.mockResolvedValue({
            id: 10,
            name: '项目A',
            status: 'In_Progress',
            customer_id: 5,
            members: [1],
            created_at: new Date(),
            owner_id: 42,
        });
        mockPrisma.tickets.findMany.mockResolvedValue([
            { id: 100, title: 'T1', status: 'Open', priority: 'Medium', assigned_to: 7, updated_at: new Date(), resolution_due_at: null, first_response_due_at: null },
            { id: 101, title: 'T2', status: 'Closed', priority: 'Low', assigned_to: null, updated_at: new Date(), resolution_due_at: null, first_response_due_at: null },
        ]);

        const result = await getProjectProgress(10);

        expect(result.projectOwnerId).toBe(42);
        expect(result.ticketStats.total).toBe(2);
        expect(result.ticketStats.closed).toBe(1);
        expect(result.ticketStats.statusSummaryText).toContain('待处理');
        expect(mockPrisma.users.findMany).toHaveBeenCalled();
    });

    it('flags urgent ticket stagnation when updated_at before T-2W boundary', async () => {
        const oldUpdate = new Date('2020-01-01T00:00:00Z');
        mockPrisma.projects.findUnique.mockResolvedValue({
            id: 1,
            name: 'P',
            status: 'In_Progress',
            customer_id: 2,
            members: [],
            created_at: new Date(),
            owner_id: null,
        });
        mockPrisma.tickets.findMany.mockResolvedValue([
            {
                id: 9,
                title: '紧急单',
                status: 'Open',
                priority: 'Urgent',
                assigned_to: null,
                updated_at: oldUpdate,
                resolution_due_at: null,
                first_response_due_at: null,
            },
        ]);

        const result = await getProjectProgress(1);
        const stagnation = (result.riskItems || []).find((r) => r.entity === 'ticket' && r.kind === 'stagnation');
        expect(stagnation).toBeDefined();
        expect(stagnation.reason).toContain('天未更新');
    });
});
