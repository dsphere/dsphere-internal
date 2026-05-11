import { jest } from '@jest/globals';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';

// Mock services
const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTaskUpdateParticipants = jest.fn().mockResolvedValue(true);
const mockNotifyOrderChange = jest.fn().mockResolvedValue(true);
const mockNotifyExpiration = jest.fn().mockResolvedValue(true);
const mockNotifyNewMember = jest.fn().mockResolvedValue(true);
const mockNotifyInterviewAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);

// Mock dependencies before importing app
jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

const mockNotifyBatchTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTaskDeadlineRisks = jest.fn().mockResolvedValue(true);

jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
  notifyTaskAssignment: mockNotifyTaskAssignment,
  notifyTaskUpdateParticipants: mockNotifyTaskUpdateParticipants,
  notifyBatchTaskAssignment: mockNotifyBatchTaskAssignment,
  notifyTaskDeadlineRisks: mockNotifyTaskDeadlineRisks
}));

jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
  notifyOrderChange: mockNotifyOrderChange,
  notifyExpiration: mockNotifyExpiration
}));

jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
  notifyNewMember: mockNotifyNewMember
}));

jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
  notifyInterviewAssignment: mockNotifyInterviewAssignment
}));

const mockNotifyTicketWatchers = jest.fn().mockResolvedValue(true);

jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: mockNotifyTicketAssignment,
  notifyTicketWatchers: mockNotifyTicketWatchers
}));

// Import app
const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('RD Project Integration Tests', () => {
    let testProjectId;
    let testTaskId;
    let testUserId;
    const testUserName = 'Test RD User';
    const testUserRole = 'Admin';

    beforeAll(async () => {
        await pool.query('DELETE FROM rd_task_saved_views');
        await pool.query('DELETE FROM rd_tasks');
        await pool.query('DELETE FROM product_requirements');
        await pool.query('DELETE FROM product_roadmaps');
        await pool.query('DELETE FROM rd_projects');
        await pool.query('DELETE FROM product_lines WHERE name LIKE ?', ['%IntegTest%']);
        await pool.query('DELETE FROM users WHERE email = ?', ['test.rd@example.com']);

        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Test RD User', 'test.rd@example.com', 'hash', '[]']
        );
        testUserId = userResult.insertId;
    });

    afterAll(async () => {
        await pool.query('DELETE FROM rd_task_saved_views');
        await pool.query('DELETE FROM rd_tasks');
        await pool.query('DELETE FROM product_requirements');
        await pool.query('DELETE FROM product_roadmaps');
        await pool.query('DELETE FROM rd_projects');
        await pool.query('DELETE FROM product_lines WHERE name LIKE ?', ['%IntegTest%']);
        if (testUserId) {
            await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
        }
        await pool.end();
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    // ============================================================
    // 1. POST /api/rd-projects  (basic create)
    // ============================================================
    describe('POST /api/rd-projects', () => {
        test('should create a new project', async () => {
            const projectData = {
                name: 'Integration Test Project',
                description: 'Test Description',
                status: 'Planning',
                priority: 'High',
                startDate: '2023-01-01',
                targetDate: '2023-12-31',
                teamLeadId: testUserId
            };

            const res = await request(app)
                .post('/api/rd-projects')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(projectData);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            expect(res.body.name).toBe(projectData.name);

            testProjectId = res.body.id;

            const [rows] = await pool.query('SELECT * FROM rd_projects WHERE id = ?', [testProjectId]);
            expect(rows.length).toBe(1);
            expect(rows[0].name).toBe(projectData.name);
        });
    });

    // ============================================================
    // 2. POST /api/rd-projects with productLineId
    // ============================================================
    describe('POST /api/rd-projects (with productLineId)', () => {
        let productLineId;

        beforeAll(async () => {
            productLineId = uuidv4();
            await pool.query(
                'INSERT INTO product_lines (id, name, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
                [productLineId, 'IntegTest Product Line']
            );
        });

        afterAll(async () => {
            await pool.query('DELETE FROM rd_projects WHERE product_line_id = ?', [productLineId]);
        });

        test('should create a project linked to a product line', async () => {
            const projectData = {
                name: 'Project With PL',
                description: 'Linked to product line',
                status: 'Planning',
                priority: 'Medium',
                productLineId
            };

            const res = await request(app)
                .post('/api/rd-projects')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(projectData);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            expect(res.body.productLineId).toBe(productLineId);

            const [rows] = await pool.query('SELECT product_line_id FROM rd_projects WHERE id = ?', [res.body.id]);
            expect(rows[0].product_line_id).toBe(productLineId);
        });

        test('should reject duplicate productLineId (unique constraint)', async () => {
            const res = await request(app)
                .post('/api/rd-projects')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ name: 'Dup PL Project', productLineId });

            expect(res.status).toBe(500);
        });
    });

    // ============================================================
    // 3. POST /api/rd-tasks  (basic + with parentId)
    // ============================================================
    describe('POST /api/rd-tasks', () => {
        test('should create a new task and notify assignee', async () => {
            const taskData = {
                projectId: testProjectId,
                title: 'Integration Test Task',
                description: 'Task Description',
                status: 'New',
                priority: 'High',
                assignedTo: testUserId,
                dueDate: '2023-06-01',
                category: 'Feature'
            };

            const res = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(taskData);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            expect(res.body.title).toBe(taskData.title);

            testTaskId = res.body.id;

            const [rows] = await pool.query('SELECT * FROM rd_tasks WHERE id = ?', [testTaskId]);
            expect(rows.length).toBe(1);
            expect(rows[0].title).toBe(taskData.title);

            expect(mockNotifyTaskAssignment).toHaveBeenCalledTimes(1);
            expect(mockNotifyTaskAssignment).toHaveBeenCalledWith(
                testUserId,
                expect.objectContaining({
                    id: testTaskId,
                    title: taskData.title,
                    project_id: testProjectId
                }),
                expect.any(String),
                testUserName
            );
        });

        test('should create task without parentId (top-level task)', async () => {
            const res = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Top Level Task',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Dev Task'
                });

            expect(res.status).toBe(201);
            expect(res.body.parentId).toBeFalsy();
        });
    });

    // ============================================================
    // 4. POST /api/rd-tasks with parentId  (sub-task)
    // ============================================================
    describe('POST /api/rd-tasks (with parentId)', () => {
        let parentTaskId;

        test('should create a sub-task linked to parent', async () => {
            const parentRes = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Parent Task For SubTask',
                    status: 'New',
                    priority: 'High',
                    category: 'Feature'
                });

            expect(parentRes.status).toBe(201);
            parentTaskId = parentRes.body.id;

            const childRes = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Child Sub-Task',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Dev Task',
                    parentId: parentTaskId
                });

            expect(childRes.status).toBe(201);
            expect(childRes.body.parentId).toBe(parentTaskId);

            const [rows] = await pool.query('SELECT parent_id FROM rd_tasks WHERE id = ?', [childRes.body.id]);
            expect(rows[0].parent_id).toBe(parentTaskId);
        });

        test('should reject parentId from a different project', async () => {
            const otherProjectRes = await request(app)
                .post('/api/rd-projects')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ name: 'Other Project', status: 'Planning', priority: 'Low' });

            expect(otherProjectRes.status).toBe(201);
            const otherProjectId = otherProjectRes.body.id;

            const res = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: otherProjectId,
                    title: 'Cross-project child',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Feature',
                    parentId: parentTaskId
                });

            expect(res.status).toBe(500);
        });

        test('should reject non-existent parentId', async () => {
            const res = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Orphan child',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Feature',
                    parentId: uuidv4()
                });

            expect(res.status).toBe(500);
        });
    });

    // ============================================================
    // 5. GET /api/rd-tasks/:id/children
    // ============================================================
    describe('GET /api/rd-tasks/:id/children', () => {
        let parentId;
        let child1Id;
        let child2Id;

        beforeAll(async () => {
            const parentRes = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Children-Test Parent',
                    status: 'New',
                    priority: 'High',
                    category: 'Feature'
                });
            parentId = parentRes.body.id;

            const c1 = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Child-1',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Dev Task',
                    parentId
                });
            child1Id = c1.body.id;

            const c2 = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Child-2',
                    status: 'New',
                    priority: 'Low',
                    category: 'Test Task',
                    parentId
                });
            child2Id = c2.body.id;
        });

        test('should return children of a parent task', async () => {
            const res = await request(app)
                .get(`/api/rd-tasks/${parentId}/children`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            expect(res.body.length).toBe(2);
            const ids = res.body.map((t) => t.id);
            expect(ids).toContain(child1Id);
            expect(ids).toContain(child2Id);
        });

        test('should return empty array for task with no children', async () => {
            const res = await request(app)
                .get(`/api/rd-tasks/${child1Id}/children`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body).toEqual([]);
        });

        test('should return 404 for non-existent task id', async () => {
            const res = await request(app)
                .get(`/api/rd-tasks/${uuidv4()}/children`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(404);
        });
    });

    // ============================================================
    // 6. GET /api/rd-projects/:id/requirements
    // ============================================================
    describe('GET /api/rd-projects/:id/requirements', () => {
        let plProjectId;
        let productLineId;
        let roadmapId;
        let reqByPl;
        let reqByRoadmap;

        beforeAll(async () => {
            productLineId = uuidv4();
            await pool.query(
                'INSERT INTO product_lines (id, name, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
                [productLineId, 'IntegTest PL For Reqs']
            );

            const projRes = await request(app)
                .post('/api/rd-projects')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    name: 'Req Test Project',
                    status: 'Planning',
                    priority: 'Medium',
                    productLineId
                });
            plProjectId = projRes.body.id;

            reqByPl = uuidv4();
            await pool.query(
                `INSERT INTO product_requirements (id, title, description, priority, status, product_line_ids, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [reqByPl, 'Req via product_line_ids', 'desc', 'High', 'Pending', JSON.stringify([productLineId])]
            );

            roadmapId = uuidv4();
            await pool.query(
                `INSERT INTO product_roadmaps (id, name, product_line_id, created_at, updated_at)
                 VALUES (?, ?, ?, NOW(), NOW())`,
                [roadmapId, 'IntegTest Roadmap', productLineId]
            );

            reqByRoadmap = uuidv4();
            await pool.query(
                `INSERT INTO product_requirements (id, title, description, priority, status, roadmap_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [reqByRoadmap, 'Req via roadmap', 'desc2', 'Medium', 'Pending', roadmapId]
            );
        });

        afterAll(async () => {
            await pool.query('DELETE FROM product_requirements WHERE id IN (?, ?)', [reqByPl, reqByRoadmap]);
            await pool.query('DELETE FROM product_roadmaps WHERE id = ?', [roadmapId]);
            await pool.query('DELETE FROM rd_projects WHERE id = ?', [plProjectId]);
        });

        test('should return requirements linked by product_line_ids', async () => {
            const res = await request(app)
                .get(`/api/rd-projects/${plProjectId}/requirements`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            const ids = res.body.map((r) => r.id);
            expect(ids).toContain(reqByPl);
        });

        test('should also return requirements linked via roadmap_id', async () => {
            const res = await request(app)
                .get(`/api/rd-projects/${plProjectId}/requirements`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            const ids = res.body.map((r) => r.id);
            expect(ids).toContain(reqByRoadmap);
        });

        test('should handle double-encoded product_line_ids (JSON string)', async () => {
            const doubleEncodedReqId = uuidv4();
            const doubleEncoded = JSON.stringify(JSON.stringify([productLineId]));
            await pool.query(
                `INSERT INTO product_requirements (id, title, priority, status, product_line_ids, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
                [doubleEncodedReqId, 'Double-encoded Req', 'Low', 'Pending', doubleEncoded]
            );

            const res = await request(app)
                .get(`/api/rd-projects/${plProjectId}/requirements`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            const ids = res.body.map((r) => r.id);
            expect(ids).toContain(doubleEncodedReqId);

            await pool.query('DELETE FROM product_requirements WHERE id = ?', [doubleEncodedReqId]);
        });

        test('should return empty array for project without product line', async () => {
            const res = await request(app)
                .get(`/api/rd-projects/${testProjectId}/requirements`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body).toEqual([]);
        });

        test('should return 403 for unauthorized user', async () => {
            const res = await request(app)
                .get(`/api/rd-projects/${plProjectId}/requirements`)
                .set('x-user-id', '999999')
                .set('x-user-role', 'User');

            expect(res.status).toBe(403);
        });
    });

    // ============================================================
    // 7. PUT /api/rd-tasks/:id
    // ============================================================
    describe('PUT /api/rd-tasks/:id', () => {
        test('should update task status', async () => {
            const res = await request(app)
                .put(`/api/rd-tasks/${testTaskId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ status: 'Developing' });

            expect(res.status).toBe(200);
            expect(res.body.status).toBe('Developing');

            const [rows] = await pool.query('SELECT * FROM rd_tasks WHERE id = ?', [testTaskId]);
            expect(rows[0].status).toBe('Developing');
        });

        test('autosave description defers follow-up row until idle flush', async () => {
            const [beforeFu] = await pool.query(
                'SELECT COUNT(*) AS c FROM rd_task_followups WHERE task_id = ?',
                [testTaskId]
            );
            const beforeCount = Number(beforeFu[0].c);

            const getRes = await request(app)
                .get(`/api/rd-tasks/${testTaskId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);
            expect(getRes.status).toBe(200);
            const base = getRes.body;

            const putRes = await request(app)
                .put(`/api/rd-tasks/${testTaskId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    ...base,
                    description: '<p>autosave-buffer-test-a</p>',
                    autosave: true
                });
            expect(putRes.status).toBe(200);

            const [midFu] = await pool.query(
                'SELECT COUNT(*) AS c FROM rd_task_followups WHERE task_id = ?',
                [testTaskId]
            );
            expect(Number(midFu[0].c)).toBe(beforeCount);

            // Default idle is 60s; row must be older than RD_TASK_ACTIVITY_IDLE_MS to flush on GET.
            await pool.query(
                `UPDATE rd_task_activity_buffer SET last_activity_at = DATE_SUB(NOW(), INTERVAL 90 SECOND) WHERE task_id = ? AND user_id = ?`,
                [testTaskId, testUserId]
            );

            const flushRes = await request(app)
                .get(`/api/rd-tasks/${testTaskId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);
            expect(flushRes.status).toBe(200);

            const [afterFu] = await pool.query(
                'SELECT COUNT(*) AS c FROM rd_task_followups WHERE task_id = ?',
                [testTaskId]
            );
            expect(Number(afterFu[0].c)).toBe(beforeCount + 1);
        });
    });

    // ============================================================
    // 8. PUT /api/rd-tasks/:id  (parentId update)
    // ============================================================
    describe('PUT /api/rd-tasks/:id (parentId)', () => {
        let parentForUpdate;
        let childForUpdate;

        beforeAll(async () => {
            const p = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Update-Parent',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Feature'
                });
            parentForUpdate = p.body.id;

            const c = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: 'Update-Child',
                    status: 'New',
                    priority: 'Medium',
                    category: 'Feature'
                });
            childForUpdate = c.body.id;
        });

        test('should set parentId on existing task', async () => {
            const res = await request(app)
                .put(`/api/rd-tasks/${childForUpdate}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ parentId: parentForUpdate });

            expect(res.status).toBe(200);
            expect(res.body.parentId).toBe(parentForUpdate);
        });

        test('should clear parentId (set to empty string)', async () => {
            const res = await request(app)
                .put(`/api/rd-tasks/${childForUpdate}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ parentId: '' });

            expect(res.status).toBe(200);
            expect(res.body.parentId).toBeFalsy();
        });

        test('should reject circular parentId (self-reference)', async () => {
            const res = await request(app)
                .put(`/api/rd-tasks/${childForUpdate}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ parentId: childForUpdate });

            expect(res.status).toBe(200);
            expect(res.body.parentId).toBeFalsy();
        });
    });

    // ============================================================
    // 9. Task categories  (Dev Task, Test Task, Product Task)
    // ============================================================
    describe('Task categories', () => {
        const categories = ['Dev Task', 'Test Task', 'Product Task'];

        test.each(categories)('should create task with category "%s"', async (category) => {
            const res = await request(app)
                .post('/api/rd-tasks')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    projectId: testProjectId,
                    title: `${category} test`,
                    status: 'New',
                    priority: 'Medium',
                    category
                });

            expect(res.status).toBe(201);
            expect(res.body.category).toBe(category);
        });
    });

    // ============================================================
    // 10. Link RD task into iteration
    // ============================================================
    describe('Link RD task into iteration', () => {
        let testIterationId;

        beforeAll(async () => {
            testIterationId = uuidv4();
            await pool.query(
                'INSERT INTO product_iterations (id, project_id, name, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
                [testIterationId, testProjectId, 'Test Iteration']
            );
        });

        afterAll(async () => {
            if (testIterationId) {
                await pool.query('DELETE FROM product_iterations WHERE id = ?', [testIterationId]);
            }
        });

        test('should link task to iteration via PUT and filter by iterationId via GET', async () => {
            const resUpdate = await request(app)
                .put(`/api/rd-tasks/${testTaskId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ iterationId: testIterationId });

            expect(resUpdate.status).toBe(200);
            expect(resUpdate.body.iterationId === testIterationId || resUpdate.body.iteration_id === testIterationId).toBe(true);

            const [rows] = await pool.query('SELECT iteration_id FROM rd_tasks WHERE id = ?', [testTaskId]);
            expect(rows.length).toBe(1);
            expect(rows[0].iteration_id).toBe(testIterationId);

            const resList = await request(app)
                .get(`/api/rd-tasks/project/${testProjectId}?page=1&limit=50&iterationId=${encodeURIComponent(testIterationId)}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(resList.status).toBe(200);
            const data = resList.body.data || resList.body;
            expect(Array.isArray(data)).toBe(true);
            expect(data.some((t) => t.id === testTaskId || (t.iterationId || t.iteration_id) === testIterationId)).toBe(true);
        });

        test('should unlink task from iteration (iterationId empty) and no longer return in iteration filter', async () => {
            const resUpdate = await request(app)
                .put(`/api/rd-tasks/${testTaskId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ iterationId: '' });

            expect(resUpdate.status).toBe(200);

            const [rows] = await pool.query('SELECT iteration_id FROM rd_tasks WHERE id = ?', [testTaskId]);
            expect(rows.length).toBe(1);
            expect(rows[0].iteration_id).toBeNull();

            const resList = await request(app)
                .get(`/api/rd-tasks/project/${testProjectId}?page=1&limit=50&iterationId=${encodeURIComponent(testIterationId)}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(resList.status).toBe(200);
            const data = resList.body.data || resList.body;
            expect(Array.isArray(data)).toBe(true);
            expect(data.some((t) => t.id === testTaskId)).toBe(false);
        });
    });

    // ============================================================
    // 11. RD task views (global scope "__all__")
    // ============================================================
    describe('PUT/GET /api/rd-projects/__all__/task-views', () => {
        test('should save and fetch global task views successfully', async () => {
            const payload = [
                {
                    id: 'global-default',
                    name: 'Global Default',
                    filters: { status: ['New'], keyword: 'demo' }
                }
            ];

            const putRes = await request(app)
                .put('/api/rd-projects/__all__/task-views')
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole)
                .send({ views: payload });

            expect(putRes.status).toBe(200);
            expect(Array.isArray(putRes.body.views)).toBe(true);
            expect(putRes.body.views.length).toBe(1);
            expect(putRes.body.views[0].id).toBe('global-default');

            const getRes = await request(app)
                .get('/api/rd-projects/__all__/task-views')
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(getRes.status).toBe(200);
            expect(Array.isArray(getRes.body.views)).toBe(true);
            expect(getRes.body.views.some((view) => view.id === 'global-default')).toBe(true);

            const [rows] = await pool.query(
                'SELECT project_id, view_id FROM rd_task_saved_views WHERE user_id = ? AND project_id = ? AND view_id = ?',
                [testUserId, '__all__', 'global-default']
            );
            expect(rows.length).toBe(1);
        });
    });
});
