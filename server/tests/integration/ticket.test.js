import { jest } from '@jest/globals';
import request from 'supertest';

// Mock services
const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketComment = jest.fn().mockResolvedValue(true);

// Mock dependencies before importing app
jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: mockNotifyTicketAssignment,
  notifyTicketComment: mockNotifyTicketComment
}));

// Mock other notification modules to prevent loading real ones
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

// Import app
const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Ticket Integration Tests', () => {
    let testTicketId;
    let testUserId;
    let testCustomerId;
    const testUserName = 'Test Ticket User';
    const testUserRole = 'Admin';

    beforeAll(async () => {
        // Clean up
        await pool.query('DELETE FROM ticket_comments');
        await pool.query('DELETE FROM ticket_attachments');
        await pool.query('DELETE FROM tickets');
        await pool.query('DELETE FROM customers WHERE company_name = ?', ['Test Ticket Customer']);
        await pool.query('DELETE FROM users WHERE email = ?', ['test.ticket@example.com']);
        
        // Create a test user
        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Test Ticket User', 'test.ticket@example.com', 'hash', '[]']
        );
        testUserId = userResult.insertId;

        // Create a test customer
        const [customerResult] = await pool.query(
            'INSERT INTO customers (company_name, short_name, status) VALUES (?, ?, ?)',
            ['Test Ticket Customer', 'TTC', 'New']
        );
        testCustomerId = customerResult.insertId;
    });

    afterAll(async () => {
        // Clean up
        await pool.query('DELETE FROM ticket_comments');
        await pool.query('DELETE FROM ticket_attachments');
        await pool.query('DELETE FROM tickets');
        if (testCustomerId) {
            await pool.query('DELETE FROM customers WHERE id = ?', [testCustomerId]);
        }
        if (testUserId) {
            await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
        }
        await pool.end();
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /api/tickets', () => {
        test('should create a new ticket', async () => {
            const ticketData = {
                customerId: testCustomerId,
                title: 'Integration Test Ticket',
                description: 'Ticket Description',
                status: 'Open',
                priority: 'High',
                category: 'Bug',
                assignedTo: testUserId
            };

            const res = await request(app)
                .post('/api/tickets')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(ticketData);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            expect(res.body.title).toBe(ticketData.title);
            
            testTicketId = res.body.id;

            // Verify DB
            const [rows] = await pool.query('SELECT * FROM tickets WHERE id = ?', [testTicketId]);
            expect(rows.length).toBe(1);
            expect(rows[0].title).toBe(ticketData.title);

            // Verify Notification
            expect(mockNotifyTicketAssignment).toHaveBeenCalledTimes(1);
            expect(mockNotifyTicketAssignment).toHaveBeenCalledWith(
                testUserId,
                expect.objectContaining({
                    id: parseInt(testTicketId),
                    title: ticketData.title
                }),
                testUserName
            );
        });
    });

    describe('PUT /api/tickets/:id', () => {
        test('should update ticket status', async () => {
            const updateData = {
                status: 'In Progress',
                customerId: testCustomerId // Required by service update method usually? Let's check service.
            };

            // ticket.service.js updateTicket requires customerId because it spreads data. 
            // Wait, looking at updateTicket: const { customerId, ... } = data;
            // It uses customerId to update. So passing it is required or it will be undefined/null in DB if not optional?
            // updateData in service: { customer_id: parseInt(customerId), ... }
            // So customerId IS required.

            const res = await request(app)
                .put(`/api/tickets/${testTicketId}`)
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(updateData);

            expect(res.status).toBe(200);
            expect(res.body.status).toBe('In Progress'); // Enum normalized

            // Verify DB
            const [rows] = await pool.query('SELECT * FROM tickets WHERE id = ?', [testTicketId]);
            expect(rows[0].status).toBe('In Progress');
        });
    });

    describe('POST /api/ticket-comments', () => {
        test('should add a comment to ticket', async () => {
            const commentData = {
                ticketId: testTicketId,
                userId: testUserId,
                content: 'Test Comment'
            };

            const res = await request(app)
                .post('/api/ticket-comments')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(commentData);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            expect(res.body.content).toBe(commentData.content);

            // Verify DB
            const [rows] = await pool.query('SELECT * FROM ticket_comments WHERE id = ?', [res.body.id]);
            expect(rows.length).toBe(1);
            expect(rows[0].content).toBe(commentData.content);
        });
    });

    describe('Edge cases', () => {
        test('should reject ticket with missing required fields', async () => {
            const res = await request(app)
                .post('/api/tickets')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({});
            expect(res.status).toBeGreaterThanOrEqual(400);
        });

        test('should handle empty content in comments', async () => {
            const res = await request(app)
                .post('/api/ticket-comments')
                .set('x-user-id', String(testUserId))
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send({ ticketId: testTicketId, userId: testUserId, content: '' });
            expect([201, 400]).toContain(res.status);
        });
    });
});
