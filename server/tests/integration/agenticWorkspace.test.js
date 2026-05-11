import { jest } from '@jest/globals';
import request from 'supertest';

const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyNewMember = jest.fn().mockResolvedValue(true);
const mockNotifyOrderChange = jest.fn().mockResolvedValue(true);
const mockNotifyExpiration = jest.fn().mockResolvedValue(true);
const mockNotifyInterviewAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);
jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
    notifyNewMember: mockNotifyNewMember
}));
jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
    notifyOrderChange: mockNotifyOrderChange,
    notifyExpiration: mockNotifyExpiration
}));
jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
    notifyInterviewAssignment: mockNotifyInterviewAssignment
}));
jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
    notifyTaskAssignment: mockNotifyTaskAssignment,
    notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
    notifyTicketAssignment: mockNotifyTicketAssignment
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Agentic Workspace Integration Tests', () => {
    let testUserId;
    let testWorkspaceId;

    beforeAll(async () => {
        await pool.query('DELETE FROM users WHERE email = ?', ['agentic.workspace.test@example.com']);
        const [insertResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Agentic Workspace Test User', 'agentic.workspace.test@example.com', 'hash', '[]']
        );
        testUserId = insertResult.insertId;
    });

    afterAll(async () => {
        if (testWorkspaceId) {
            await pool.query('DELETE FROM agentic_workspace_executions WHERE workspace_id = ?', [testWorkspaceId]);
            await pool.query('DELETE FROM agentic_workspace_tasks WHERE workspace_id = ?', [testWorkspaceId]);
            await pool.query('DELETE FROM agentic_workspaces WHERE id = ?', [testWorkspaceId]);
        }
        if (testUserId) {
            await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
        }
        await pool.end();
    });

    describe('Workspace List Pagination', () => {
        test('should list workspaces with default pagination', async () => {
            const createRes = await request(app)
                .post('/api/agentic-workspaces')
                .set('x-user-id', String(testUserId))
                .send({ name: 'Test Workspace' })
                .expect(200);

            testWorkspaceId = createRes.body.id;
            expect(createRes.body.name).toBe('Test Workspace');

            const listRes = await request(app)
                .get('/api/agentic-workspaces')
                .set('x-user-id', String(testUserId))
                .expect(200);

            expect(Array.isArray(listRes.body)).toBe(true);
            expect(listRes.body.some(ws => ws.id === testWorkspaceId)).toBe(true);
        });

        test('should respect pagination parameters', async () => {
            const listRes = await request(app)
                .get('/api/agentic-workspaces?limit=1&offset=0')
                .set('x-user-id', String(testUserId))
                .expect(200);

            expect(Array.isArray(listRes.body)).toBe(true);
            expect(listRes.body.length).toBeLessThanOrEqual(1);
        });
    });

    describe('Tasks List Pagination', () => {
        let taskId;

        beforeAll(async () => {
            if (!testWorkspaceId) {
                const createRes = await request(app)
                    .post('/api/agentic-workspaces')
                    .set('x-user-id', String(testUserId))
                    .send({ name: 'Test Workspace for Tasks' });
                testWorkspaceId = createRes.body.id;
            }
        });

        test('should create and list tasks with default pagination', async () => {
            const createRes = await request(app)
                .post(`/api/agentic-workspaces/${testWorkspaceId}/tasks`)
                .set('x-user-id', String(testUserId))
                .send({ title: 'Test Task', instruction: 'Test instruction' })
                .expect(200);

            taskId = createRes.body.id;
            expect(createRes.body.title).toBe('Test Task');

            const listRes = await request(app)
                .get(`/api/agentic-workspaces/${testWorkspaceId}/tasks`)
                .set('x-user-id', String(testUserId))
                .expect(200);

            expect(Array.isArray(listRes.body)).toBe(true);
            expect(listRes.body.some(t => t.id === taskId)).toBe(true);
        });

        test('should respect tasks pagination parameters', async () => {
            const listRes = await request(app)
                .get(`/api/agentic-workspaces/${testWorkspaceId}/tasks?limit=1&offset=0`)
                .set('x-user-id', String(testUserId))
                .expect(200);

            expect(Array.isArray(listRes.body)).toBe(true);
            expect(listRes.body.length).toBeLessThanOrEqual(1);
        });
    });

    describe('Execution History Pagination', () => {
        test('should list executions with default pagination', async () => {
            const listRes = await request(app)
                .get(`/api/agentic-workspaces/${testWorkspaceId}/executions`)
                .set('x-user-id', String(testUserId))
                .expect(200);

            expect(Array.isArray(listRes.body)).toBe(true);
        });
    });

    describe('Batch Link RD Tasks', () => {
        test('should handle empty rdTaskIds array gracefully', async () => {
            const res = await request(app)
                .post(`/api/agentic-workspaces/${testWorkspaceId}/tasks/link-rdtasks`)
                .set('x-user-id', String(testUserId))
                .send({ rdTaskIds: [] })
                .expect(400);

            expect(res.body.error).toContain('non-empty');
        });
    });
});
