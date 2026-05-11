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

describeIfDb('Ticket Watchers Integration Tests', () => {
    let testTicketId;
    let testUserIdA;
    let testUserIdB;
    let testUserIdC;
    let testCustomerId;
    const testUserName = 'Watcher Test User A';
    const testUserRole = 'Admin';

    beforeAll(async () => {
        await pool.query('DELETE FROM ticket_watchers');
        await pool.query('DELETE FROM ticket_comments');
        await pool.query('DELETE FROM ticket_attachments');
        await pool.query('DELETE FROM ticket_events');
        await pool.query('DELETE FROM tickets WHERE title LIKE ?', ['Watcher Test%']);
        await pool.query('DELETE FROM customers WHERE company_name = ?', ['Watcher Test Customer']);
        await pool.query('DELETE FROM users WHERE email LIKE ?', ['watcher.test.%@example.com']);

        const [userA] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Watcher Test User A', 'watcher.test.a@example.com', 'hash', '[]']
        );
        testUserIdA = userA.insertId;

        const [userB] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Watcher Test User B', 'watcher.test.b@example.com', 'hash', '[]']
        );
        testUserIdB = userB.insertId;

        const [userC] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Watcher Test User C', 'watcher.test.c@example.com', 'hash', '[]']
        );
        testUserIdC = userC.insertId;

        const [customer] = await pool.query(
            'INSERT INTO customers (company_name, short_name, status) VALUES (?, ?, ?)',
            ['Watcher Test Customer', 'WTC', 'New']
        );
        testCustomerId = customer.insertId;
    });

    afterAll(async () => {
        await pool.query('DELETE FROM ticket_watchers');
        await pool.query('DELETE FROM ticket_comments');
        await pool.query('DELETE FROM ticket_attachments');
        await pool.query('DELETE FROM ticket_events');
        await pool.query('DELETE FROM tickets WHERE title LIKE ?', ['Watcher Test%']);
        if (testCustomerId) await pool.query('DELETE FROM customers WHERE id = ?', [testCustomerId]);
        await pool.query('DELETE FROM users WHERE email LIKE ?', ['watcher.test.%@example.com']);
        await pool.end();
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    // ── 1. Creator auto-added as watcher on ticket creation ──
    describe('POST /api/tickets – creator auto-added as watcher', () => {
        test('should create ticket and auto-add creator as watcher', async () => {
            const res = await request(app)
                .post('/api/tickets')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    customerId: testCustomerId,
                    title: 'Watcher Test Ticket',
                    description: 'Testing watcher feature',
                    priority: 'High',
                    createdBy: testUserIdA
                });

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            testTicketId = res.body.id;

            expect(res.body.watcherIds).toBeDefined();
            expect(res.body.watcherIds).toContain(String(testUserIdA));

            const [rows] = await pool.query(
                'SELECT * FROM ticket_watchers WHERE ticket_id = ? AND user_id = ?',
                [testTicketId, testUserIdA]
            );
            expect(rows.length).toBe(1);
        });
    });

    // ── 2. GET watchers ──
    describe('GET /api/tickets/:id/watchers', () => {
        test('should list watchers for a ticket', async () => {
            const res = await request(app)
                .get(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            expect(res.body.length).toBeGreaterThanOrEqual(1);
            expect(res.body[0]).toHaveProperty('userId');
            expect(res.body[0]).toHaveProperty('userName');
        });

        test('should return empty array for non-existent ticket', async () => {
            const res = await request(app)
                .get('/api/tickets/999999/watchers')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body).toEqual([]);
        });
    });

    // ── 3. POST add watcher ──
    describe('POST /api/tickets/:id/watchers', () => {
        test('should add a new watcher', async () => {
            const res = await request(app)
                .post(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ userId: testUserIdB });

            expect(res.status).toBe(201);
            expect(res.body.userId).toBe(String(testUserIdB));
            expect(res.body.alreadyWatching).toBe(false);

            const [rows] = await pool.query(
                'SELECT * FROM ticket_watchers WHERE ticket_id = ? AND user_id = ?',
                [testTicketId, testUserIdB]
            );
            expect(rows.length).toBe(1);
        });

        test('should be idempotent for duplicate watcher', async () => {
            const res = await request(app)
                .post(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ userId: testUserIdB });

            expect(res.status).toBe(200);
            expect(res.body.alreadyWatching).toBe(true);
        });

        test('should add a third watcher', async () => {
            const res = await request(app)
                .post(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ userId: testUserIdC });

            expect(res.status).toBe(201);
            expect(res.body.userId).toBe(String(testUserIdC));
        });

        test('should return 400 if userId missing', async () => {
            const res = await request(app)
                .post(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({});

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('userId is required');
        });

        test('should return 404 for non-existent ticket', async () => {
            const res = await request(app)
                .post('/api/tickets/999999/watchers')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ userId: testUserIdB });

            expect(res.status).toBe(404);
        });
    });

    // ── 4. GET ticket includes watcherIds ──
    describe('GET /api/tickets/:id – includes watcherIds', () => {
        test('should return ticket with watcherIds array', async () => {
            const res = await request(app)
                .get(`/api/tickets/${testTicketId}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body.watcherIds).toBeDefined();
            expect(Array.isArray(res.body.watcherIds)).toBe(true);
            expect(res.body.watcherIds).toContain(String(testUserIdA));
            expect(res.body.watcherIds).toContain(String(testUserIdB));
            expect(res.body.watcherIds).toContain(String(testUserIdC));
        });
    });

    // ── 5. DELETE remove watcher ──
    describe('DELETE /api/tickets/:id/watchers/:userId', () => {
        test('should remove a watcher', async () => {
            const res = await request(app)
                .delete(`/api/tickets/${testTicketId}/watchers/${testUserIdC}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(204);

            const [rows] = await pool.query(
                'SELECT * FROM ticket_watchers WHERE ticket_id = ? AND user_id = ?',
                [testTicketId, testUserIdC]
            );
            expect(rows.length).toBe(0);
        });

        test('should return 404 for non-existent watcher', async () => {
            const res = await request(app)
                .delete(`/api/tickets/${testTicketId}/watchers/${testUserIdC}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(404);
            expect(res.body.error).toBe('Watcher not found');
        });
    });

    // ── 6. Watcher notifications on ticket update ──
    describe('PUT /api/tickets/:id – notifies watchers', () => {
        test('should call notifyTicketWatchers on update', async () => {
            const res = await request(app)
                .put(`/api/tickets/${testTicketId}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    customerId: testCustomerId,
                    title: 'Watcher Test Ticket Updated',
                    priority: 'Medium',
                    status: 'Open'
                });

            expect(res.status).toBe(200);
            expect(res.body.title).toBe('Watcher Test Ticket Updated');
            expect(mockNotifyTicketWatchers).toHaveBeenCalledTimes(1);
            expect(mockNotifyTicketWatchers).toHaveBeenCalledWith(
                parseInt(testTicketId),
                testUserIdA,
                expect.objectContaining({ title: 'Watcher Test Ticket Updated' }),
                'updated',
                testUserName
            );
        });
    });

    // ── 7. Watcher notifications on status change ──
    describe('PATCH /api/tickets/:id/status – notifies watchers', () => {
        test('should call notifyTicketWatchers on status change', async () => {
            const res = await request(app)
                .patch(`/api/tickets/${testTicketId}/status`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ toStatus: 'In Progress' });

            expect(res.status).toBe(200);
            expect(mockNotifyTicketWatchers).toHaveBeenCalledWith(
                parseInt(testTicketId),
                testUserIdA,
                expect.objectContaining({ id: parseInt(testTicketId) }),
                'status_changed',
                testUserName
            );
        });
    });

    // ── 8. Watcher notifications on comment ──
    describe('POST /api/ticket-comments – notifies watchers', () => {
        test('should call notifyTicketWatchers on comment', async () => {
            const res = await request(app)
                .post('/api/ticket-comments')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    ticketId: testTicketId,
                    userId: testUserIdA,
                    content: 'Test watcher comment'
                });

            expect(res.status).toBe(201);
            expect(mockNotifyTicketWatchers).toHaveBeenCalledWith(
                parseInt(testTicketId),
                testUserIdA,
                expect.objectContaining({ id: parseInt(testTicketId) }),
                'comment_added',
                expect.any(String)
            );
        });
    });

    // ── 9. Watchers after ticket GET still consistent ──
    describe('GET /api/tickets/:id/watchers – after mutations', () => {
        test('should reflect correct watchers after add/remove', async () => {
            const res = await request(app)
                .get(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            const userIds = res.body.map((w) => w.userId);
            expect(userIds).toContain(String(testUserIdA));
            expect(userIds).toContain(String(testUserIdB));
            expect(userIds).not.toContain(String(testUserIdC));
        });
    });

    // ── 10. Cascade delete: deleting ticket removes watchers ──
    describe('DELETE /api/tickets/:id – cascade removes watchers', () => {
        test('should remove all watchers when ticket is deleted', async () => {
            const [beforeRows] = await pool.query(
                'SELECT COUNT(*) as cnt FROM ticket_watchers WHERE ticket_id = ?',
                [testTicketId]
            );
            expect(Number(beforeRows[0].cnt)).toBeGreaterThan(0);

            const res = await request(app)
                .delete(`/api/tickets/${testTicketId}`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(204);

            const [afterRows] = await pool.query(
                'SELECT COUNT(*) as cnt FROM ticket_watchers WHERE ticket_id = ?',
                [testTicketId]
            );
            expect(Number(afterRows[0].cnt)).toBe(0);
        });
    });

    // ── 11. Multiple tickets, independent watchers ──
    describe('Watchers are ticket-scoped', () => {
        let ticketA, ticketB;

        test('watchers on ticket A do not affect ticket B', async () => {
            const resA = await request(app)
                .post('/api/tickets')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({
                    customerId: testCustomerId,
                    title: 'Watcher Test Isolation A',
                    priority: 'Low',
                    createdBy: testUserIdA
                });
            ticketA = resA.body.id;

            const resB = await request(app)
                .post('/api/tickets')
                .set('x-user-id', String(testUserIdB))
                .set('x-user-name', 'Watcher Test User B')
                .set('x-user-role', testUserRole)
                .send({
                    customerId: testCustomerId,
                    title: 'Watcher Test Isolation B',
                    priority: 'Low',
                    createdBy: testUserIdB
                });
            ticketB = resB.body.id;

            const watchersA = await request(app)
                .get(`/api/tickets/${ticketA}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);
            const watchersB = await request(app)
                .get(`/api/tickets/${ticketB}/watchers`)
                .set('x-user-id', String(testUserIdB))
                .set('x-user-role', testUserRole);

            const idsA = watchersA.body.map((w) => w.userId);
            const idsB = watchersB.body.map((w) => w.userId);

            expect(idsA).toContain(String(testUserIdA));
            expect(idsA).not.toContain(String(testUserIdB));
            expect(idsB).toContain(String(testUserIdB));
            expect(idsB).not.toContain(String(testUserIdA));

            // Cleanup
            await request(app).delete(`/api/tickets/${ticketA}`)
                .set('x-user-id', String(testUserIdA)).set('x-user-name', testUserName).set('x-user-role', testUserRole);
            await request(app).delete(`/api/tickets/${ticketB}`)
                .set('x-user-id', String(testUserIdB)).set('x-user-name', 'Watcher Test User B').set('x-user-role', testUserRole);
        });
    });

    describe('Edge cases', () => {
        test('handles invalid ticket id format', async () => {
            const res = await request(app)
                .get('/api/tickets/invalid-id/watchers')
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole);
            expect([400, 500]).toContain(res.status);
        });

        test('handles duplicate watcher add gracefully', async () => {
            const res = await request(app)
                .post(`/api/tickets/${testTicketId}/watchers`)
                .set('x-user-id', String(testUserIdA))
                .set('x-user-role', testUserRole)
                .send({ userId: testUserIdB });
            expect([200, 201, 400]).toContain(res.status);
        });
    });
});
