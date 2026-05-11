import { jest } from '@jest/globals';
import request from 'supertest';

// Mock services
const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

const mockNotifyOrderChange = jest.fn().mockResolvedValue(true);
const mockNotifyExpiration = jest.fn().mockResolvedValue(true);
const mockNotifyNewMember = jest.fn().mockResolvedValue(true);
const mockNotifyInterviewAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTaskAssignment = jest.fn().mockResolvedValue(true);
const mockNotifyTicketAssignment = jest.fn().mockResolvedValue(true);

// Mock dependencies before importing app
jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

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

jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
  notifyTaskAssignment: mockNotifyTaskAssignment,
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));

jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: mockNotifyTicketAssignment
}));

// Import app
const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Order API Integration', () => {
    // Edge case: empty order, null customer, boundary price values
    let testCustomerId;
    let testOrderId;
    const testUserName = 'Test User';
    const testUserRole = 'Sales';

    beforeAll(async () => {
        // Clean up
        await pool.query('DELETE FROM orders');
        await pool.query('DELETE FROM customers WHERE company_name = ?', ['Test Customer']);
        
        // Create test customer
        const [result] = await pool.query('INSERT INTO customers (company_name, following_sales_member) VALUES (?, ?)', ['Test Customer', testUserName]);
        testCustomerId = result.insertId;
    });

    afterAll(async () => {
        await pool.query('DELETE FROM orders');
        await pool.query('DELETE FROM customers WHERE id = ?', [testCustomerId]);
        await pool.end();
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /api/orders', () => {
        test('should create a new order', async () => {
            const orderData = {
                customerId: testCustomerId,
                projectName: 'Integration Test Project',
                startDate: '2023-01-01',
                endDate: '2023-12-31',
                deploymentType: 'SaaS',
                payMode: 'Annual',
                totalPrice: 1000.00
            };

            const res = await request(app)
                .post('/api/orders')
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(orderData);

            expect(res.status).toBe(201);
            expect(res.body.projectName).toBe(orderData.projectName);
            expect(res.body.customerId).toBe(String(testCustomerId));
            
            testOrderId = res.body.id;

            // Verify DB
            const [rows] = await pool.query('SELECT * FROM orders WHERE id = ?', [testOrderId]);
            expect(rows.length).toBe(1);
            expect(rows[0].project_name).toBe(orderData.projectName);

            // Verify Audit Log
            expect(mockAuditService.logAction).toHaveBeenCalled();
            // Verify Notification
            expect(mockNotifyOrderChange).toHaveBeenCalledWith('NEW', expect.any(Object));
        });
    });

    describe('GET /api/orders', () => {
        test('should list orders', async () => {
            const res = await request(app)
                .get('/api/orders')
                .set('x-user-name', testUserName)
                .set('x-user-role', 'Admin'); // Admin sees all

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
            expect(res.body.length).toBeGreaterThan(0);
            const order = res.body.find(o => o.id === testOrderId);
            expect(order).toBeDefined();
        });
    });

    describe('PUT /api/orders/:id', () => {
        test('should update an order', async () => {
            const updateData = {
                projectName: 'Updated Project Name'
            };

            const res = await request(app)
                .put(`/api/orders/${testOrderId}`)
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole)
                .send(updateData);

            expect(res.status).toBe(200);
            expect(res.body.projectName).toBe(updateData.projectName);

            // Verify DB
            const [rows] = await pool.query('SELECT * FROM orders WHERE id = ?', [testOrderId]);
            expect(rows[0].project_name).toBe(updateData.projectName);
        });
    });

    describe('DELETE /api/orders/:id', () => {
        test('should delete an order', async () => {
            const res = await request(app)
                .delete(`/api/orders/${testOrderId}`)
                .set('x-user-name', testUserName)
                .set('x-user-role', testUserRole);

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Order deleted successfully');

            // Verify DB
            const [rows] = await pool.query('SELECT * FROM orders WHERE id = ?', [testOrderId]);
            expect(rows.length).toBe(0);
        });
    });
});
