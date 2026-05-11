import { jest } from '@jest/globals';
import request from 'supertest';

const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true)
};
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketWatchers = jest.fn().mockResolvedValue(true);

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
    notifyTicketAssignment: mockNotifyTicketAssignment,
    notifyTicketWatchers: mockNotifyTicketWatchers
}));
jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
    notifyTaskAssignment: jest.fn().mockResolvedValue(true),
    notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
    notifyOrderChange: jest.fn().mockResolvedValue(true),
    notifyExpiration: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
    notifyNewMember: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
    notifyInterviewAssignment: jest.fn().mockResolvedValue(true)
}));

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Crew Duty Integration Tests', () => {
    let testUserIdA;
    let testUserIdB;
    const _testUserName = 'Duty Test User A';
    const testUserRole = 'Admin';

    beforeAll(async () => {
        await pool.query('DELETE FROM crew_duty WHERE member_id IN (SELECT id FROM users WHERE email LIKE ?)', ['duty.test.%@example.com']);
        await pool.query('DELETE FROM users WHERE email LIKE ?', ['duty.test.%@example.com']);

        const [userA] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Duty Test User A', 'duty.test.a@example.com', 'hash', '[]']
        );
        testUserIdA = userA.insertId;

        const [userB] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Duty Test User B', 'duty.test.b@example.com', 'hash', '[]']
        );
        testUserIdB = userB.insertId;
    });

    afterAll(async () => {
        await pool.query('DELETE FROM crew_duty WHERE member_id IN (?, ?)', [testUserIdA, testUserIdB]);
        await pool.query('DELETE FROM users WHERE email LIKE ?', ['duty.test.%@example.com']);
        await pool.end();
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    // ── 1. GET empty roster ──
    describe('GET /api/crew-duty', () => {
        test('should return empty items for date range with no records', async () => {
            const res = await request(app)
                .get('/api/crew-duty?startDate=2026-01-01&endDate=2026-01-31')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body.items).toBeDefined();
            expect(Array.isArray(res.body.items)).toBe(true);
        });

        test('should return 400 if startDate or endDate missing', async () => {
            const res = await request(app)
                .get('/api/crew-duty?startDate=2026-03-01')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(400);
        });
    });

    // ── 2. POST create duty ──
    describe('POST /api/crew-duty', () => {
        test('should create a duty entry', async () => {
            const res = await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-10', memberId: testUserIdA, type: 'duty' });

            expect(res.status).toBe(201);
            expect(res.body.id).toBeDefined();
            expect(res.body.date).toBe('2026-03-10');
            expect(res.body.memberId).toBe(testUserIdA);
            expect(res.body.type).toBe('duty');
        });

        test('should create a day_off entry', async () => {
            const res = await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-11', memberId: testUserIdB, type: 'day_off' });

            expect(res.status).toBe(201);
            expect(res.body.type).toBe('day_off');
        });

        test('should return 409 for duplicate date+member', async () => {
            const res = await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-10', memberId: testUserIdA, type: 'day_off' });

            expect(res.status).toBe(409);
        });

        test('should return 400 if type is invalid', async () => {
            const res = await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-12', memberId: testUserIdA, type: 'invalid' });

            expect(res.status).toBe(400);
        });

        test('should return 400 if required fields missing', async () => {
            const res = await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-12' });

            expect(res.status).toBe(400);
        });
    });

    // ── 3. GET roster by date range ──
    describe('GET /api/crew-duty – with data', () => {
        test('should return created entries within range', async () => {
            const res = await request(app)
                .get('/api/crew-duty?startDate=2026-03-01&endDate=2026-03-31')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body.items.length).toBeGreaterThanOrEqual(2);

            const dutyEntry = res.body.items.find(i => i.date === '2026-03-10' && i.type === 'duty');
            expect(dutyEntry).toBeDefined();
            expect(dutyEntry.memberId).toBe(testUserIdA);
            expect(dutyEntry.memberName).toBe('Duty Test User A');

            const dayOffEntry = res.body.items.find(i => i.date === '2026-03-11' && i.type === 'day_off');
            expect(dayOffEntry).toBeDefined();
        });

        test('should not return entries outside range', async () => {
            const res = await request(app)
                .get('/api/crew-duty?startDate=2026-04-01&endDate=2026-04-30')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            const myEntries = res.body.items.filter(i => i.memberId === testUserIdA || i.memberId === testUserIdB);
            expect(myEntries.length).toBe(0);
        });
    });

    // ── 4. DELETE crew duty ──
    describe('DELETE /api/crew-duty/:id', () => {
        let entryIdToDelete;

        beforeAll(async () => {
            const res = await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-15', memberId: testUserIdA, type: 'duty' });
            entryIdToDelete = res.body.id;
        });

        test('should delete an entry', async () => {
            const res = await request(app)
                .delete(`/api/crew-duty/${entryIdToDelete}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(204);
        });

        test('should return 404 for already deleted entry', async () => {
            const res = await request(app)
                .delete(`/api/crew-duty/${entryIdToDelete}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(404);
        });

        test('should return 400 for invalid id', async () => {
            const res = await request(app)
                .delete('/api/crew-duty/abc')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(400);
        });
    });

    // ── 5. Cascade: deleting user removes crew_duty ──
    describe('User cascade delete', () => {
        let tempUserId;

        test('deleting a user cascades to crew_duty entries', async () => {
            const [tempUser] = await pool.query(
                'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
                ['Duty Cascade User', 'duty.test.cascade@example.com', 'hash', '[]']
            );
            tempUserId = tempUser.insertId;

            await request(app)
                .post('/api/crew-duty')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ date: '2026-03-20', memberId: tempUserId, type: 'duty' });

            const [before] = await pool.query('SELECT COUNT(*) as cnt FROM crew_duty WHERE member_id = ?', [tempUserId]);
            expect(Number(before[0].cnt)).toBe(1);

            await pool.query('DELETE FROM users WHERE id = ?', [tempUserId]);

            const [after] = await pool.query('SELECT COUNT(*) as cnt FROM crew_duty WHERE member_id = ?', [tempUserId]);
            expect(Number(after[0].cnt)).toBe(0);
        });
    });
});
