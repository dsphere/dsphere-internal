import { jest } from '@jest/globals';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';

const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true),
};

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
    notifyTaskAssignment: jest.fn().mockResolvedValue(true),
    notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true),
    notifyBatchTaskAssignment: jest.fn().mockResolvedValue(true),
    notifyTaskDeadlineRisks: jest.fn().mockResolvedValue(true),
}));

jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
    notifyOrderChange: jest.fn().mockResolvedValue(true),
    notifyExpiration: jest.fn().mockResolvedValue(true),
}));

jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
    notifyNewMember: jest.fn().mockResolvedValue(true),
}));

jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
    notifyInterviewAssignment: jest.fn().mockResolvedValue(true),
}));

jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
    notifyTicketAssignment: jest.fn().mockResolvedValue(true),
    notifyTicketWatchers: jest.fn().mockResolvedValue(true),
}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('QA Modules Integration Tests', () => {
    let testUserId;
    let testProductLineId;
    let testResourceVersionId;
    const testUserRole = 'Admin';

    const sampleMenuJson = {
        CONSOLE: {
            uid: 'console_root',
            name: 'Console',
            children: [
                {
                    uid: 'console_dashboard',
                    name: 'Dashboard',
                    children: [
                        { uid: 'console_dashboard_stats', name: 'Statistics', children: [] },
                    ],
                },
                { uid: 'console_users', name: 'User Management', children: [] },
            ],
        },
        WORK: {
            uid: 'work_root',
            name: 'Workspace',
            children: [
                { uid: 'work_files', name: 'Files', children: [] },
            ],
        },
    };

    beforeAll(async () => {
        await pool.query('DELETE FROM qa_modules');
        await pool.query('DELETE FROM license_resource_versions WHERE id LIKE ?', ['%integ-qa-mod%']);
        await pool.query('DELETE FROM product_lines WHERE id LIKE ?', ['%integ-qa-mod%']);
        await pool.query('DELETE FROM users WHERE email = ?', ['test.qa.modules@example.com']);

        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Test QA Modules User', 'test.qa.modules@example.com', 'hash', '[]']
        );
        testUserId = userResult.insertId;

        testProductLineId = 'integ-qa-mod-pl-' + uuidv4().slice(0, 8);
        await pool.query(
            'INSERT INTO product_lines (id, name) VALUES (?, ?)',
            [testProductLineId, 'IntegTest QA Modules PL']
        );

        testResourceVersionId = 'integ-qa-mod-rv-' + uuidv4().slice(0, 8);
        await pool.query(
            'INSERT INTO license_resource_versions (id, product_line_id, version, menu_json) VALUES (?, ?, ?, ?)',
            [testResourceVersionId, testProductLineId, '1.0.0', JSON.stringify(sampleMenuJson)]
        );
    });

    afterAll(async () => {
        await pool.query('DELETE FROM qa_modules');
        await pool.query('DELETE FROM license_resource_versions WHERE id LIKE ?', ['%integ-qa-mod%']);
        await pool.query('DELETE FROM product_lines WHERE id LIKE ?', ['%integ-qa-mod%']);
        await pool.query('DELETE FROM users WHERE email = ?', ['test.qa.modules@example.com']);
        await pool.end();
    });

    describe('POST /api/qa/modules/sync', () => {
        test('should sync modules from baseline resource version', async () => {
            const res = await request(app)
                .post('/api/qa/modules/sync')
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole)
                .send({ productLineId: testProductLineId });

            expect(res.status).toBe(200);
            expect(res.body.synced).toBe(true);
            expect(res.body.created).toBeGreaterThanOrEqual(5);
            expect(res.body.syncedVersionId).toBe(testResourceVersionId);
        });
    });

    describe('GET /api/qa/modules', () => {
        test('should return module tree for product line', async () => {
            const res = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.modules)).toBe(true);
            expect(res.body.modules.length).toBe(2);

            const console = res.body.modules.find((m) => m.sourceUid === 'console_root');
            expect(console).toBeTruthy();
            expect(console.name).toBe('Console');
            expect(console.children.length).toBe(2);

            const dashboard = console.children.find((c) => c.sourceUid === 'console_dashboard');
            expect(dashboard).toBeTruthy();
            expect(dashboard.children.length).toBe(1);
            expect(dashboard.children[0].sourceUid).toBe('console_dashboard_stats');
        });

        test('should include sync status', async () => {
            const res = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.body.syncedVersionId).toBe(testResourceVersionId);
            expect(res.body.needsSync).toBe(false);
        });
    });

    describe('POST /api/qa/modules (create)', () => {
        let _createdModuleId;

        test('should create a local module', async () => {
            const res = await request(app)
                .post('/api/qa/modules')
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole)
                .send({
                    productLineId: testProductLineId,
                    name: 'Custom Local Module',
                    description: 'Locally added module',
                });

            expect(res.status).toBe(201);
            expect(Array.isArray(res.body.modules)).toBe(true);

            const allModules = flattenTree(res.body.modules);
            const localModule = allModules.find((m) => m.name === 'Custom Local Module');
            expect(localModule).toBeTruthy();
            expect(localModule.isLocal).toBe(true);
            expect(localModule.sourceUid).toBeNull();
            createdModuleId = localModule.id;
        });

        test('should create a sub-module under an existing module', async () => {
            const getRes = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const consoleModule = getRes.body.modules.find((m) => m.sourceUid === 'console_root');

            const res = await request(app)
                .post('/api/qa/modules')
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole)
                .send({
                    productLineId: testProductLineId,
                    parentId: consoleModule.id,
                    name: 'Custom Sub-Module',
                });

            expect(res.status).toBe(201);
            const allModules = flattenTree(res.body.modules);
            const subModule = allModules.find((m) => m.name === 'Custom Sub-Module');
            expect(subModule).toBeTruthy();
            expect(subModule.parentId).toBe(consoleModule.id);
        });
    });

    describe('PUT /api/qa/modules/:id (update)', () => {
        test('should update module name', async () => {
            const getRes = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const allModules = flattenTree(getRes.body.modules);
            const consoleModule = allModules.find((m) => m.sourceUid === 'console_root');

            const res = await request(app)
                .put(`/api/qa/modules/${consoleModule.id}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole)
                .send({ name: 'Console (Renamed)' });

            expect(res.status).toBe(200);
            const updated = flattenTree(res.body.modules);
            const renamedModule = updated.find((m) => m.id === consoleModule.id);
            expect(renamedModule.name).toBe('Console (Renamed)');
        });
    });

    describe('DELETE /api/qa/modules/:id', () => {
        test('should soft-delete a source module', async () => {
            const getRes = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const allModules = flattenTree(getRes.body.modules);
            const workModule = allModules.find((m) => m.sourceUid === 'work_files');

            const res = await request(app)
                .delete(`/api/qa/modules/${workModule.id}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            const afterDelete = flattenTree(res.body.modules);
            expect(afterDelete.find((m) => m.id === workModule.id)).toBeFalsy();

            const [dbRows] = await pool.query(
                'SELECT is_deleted FROM qa_modules WHERE id = ?',
                [workModule.id]
            );
            expect(dbRows.length).toBe(1);
            expect(dbRows[0].is_deleted).toBe(1);
        });

        test('should physically delete a local module', async () => {
            const getRes = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const allModules = flattenTree(getRes.body.modules);
            const localModule = allModules.find((m) => m.name === 'Custom Local Module');

            const res = await request(app)
                .delete(`/api/qa/modules/${localModule.id}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);

            const [dbRows] = await pool.query(
                'SELECT id FROM qa_modules WHERE id = ?',
                [localModule.id]
            );
            expect(dbRows.length).toBe(0);
        });
    });

    describe('Sync protection', () => {
        test('should not overwrite renamed modules on re-sync', async () => {
            const getRes = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const allModules = flattenTree(getRes.body.modules);
            const renamedModule = allModules.find((m) => m.name === 'Console (Renamed)');
            expect(renamedModule).toBeTruthy();

            const syncRes = await request(app)
                .post('/api/qa/modules/sync')
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole)
                .send({ productLineId: testProductLineId });

            expect(syncRes.status).toBe(200);

            const afterSync = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const afterModules = flattenTree(afterSync.body.modules);
            const stillRenamed = afterModules.find((m) => m.id === renamedModule.id);
            expect(stillRenamed.name).toBe('Console (Renamed)');
        });

        test('should not restore soft-deleted modules on re-sync', async () => {
            const afterSync = await request(app)
                .get(`/api/qa/modules?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            const allModules = flattenTree(afterSync.body.modules);
            const restored = allModules.find((m) => m.sourceUid === 'work_files');
            expect(restored).toBeFalsy();
        });
    });

    describe('GET /api/qa/modules/sync-status', () => {
        test('should return sync status', async () => {
            const res = await request(app)
                .get(`/api/qa/modules/sync-status?productLineId=${testProductLineId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('syncedVersionId');
            expect(res.body).toHaveProperty('latestBaselineVersionId');
            expect(res.body).toHaveProperty('needsSync');
        });
    });
});

function flattenTree(nodes) {
    const result = [];
    const walk = (items) => {
        for (const item of items) {
            result.push(item);
            if (item.children && item.children.length > 0) {
                walk(item.children);
            }
        }
    };
    walk(nodes);
    return result;
}
