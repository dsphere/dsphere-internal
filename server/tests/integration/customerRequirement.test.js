import request from 'supertest';

// jest.mock('../../modules/notifications/notification.service.js') // Edge case: mock external calls

const { app } = await import('../../index.js');
const pool = (await import('../../db.js')).default;
const prisma = (await import('../../utils/prisma.js')).default;

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Customer Requirement Integration Tests', () => {
    let testUserId;
    const testUserName = 'Test User';

    beforeAll(async () => {
        await prisma.product_requirements.deleteMany({ where: { title: 'Integration Test Requirement' } });
        await prisma.customer_requirements.deleteMany({ where: { title: 'Integration Test Requirement' } });
        await pool.query('DELETE FROM users WHERE email = ?', ['test.cr@example.com']);
        
        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            [testUserName, 'test.cr@example.com', 'hash', '[]']
        );
        testUserId = userResult.insertId;
    });

    afterAll(async () => {
        await prisma.product_requirements.deleteMany({ where: { title: 'Integration Test Requirement' } });
        await prisma.customer_requirements.deleteMany({ where: { title: 'Integration Test Requirement' } });
        
        if (testUserId) {
            await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
        }
        await pool.end();
        await prisma.$disconnect();
    });

    describe('POST /api/customer-requirements', () => {
        test('should create a new customer requirement and linked product requirement with valid integer user ID', async () => {
            const requirementData = {
                title: 'Integration Test Requirement',
                description: 'Test Description',
                priority: 'High',
                status: 'Pending',
                expectedDeliveryDate: '2023-12-31'
            };

            const res = await request(app)
                .post('/api/customer-requirements')
                .set('x-user-id', String(testUserId)) 
                .set('x-user-name', testUserName)
                .send(requirementData);

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('id');
            expect(res.body.title).toBe(requirementData.title);
            
            const createdCR = await prisma.customer_requirements.findUnique({
                where: { id: res.body.id }
            });
            expect(createdCR).toBeTruthy();
            expect(createdCR.created_by).toBe(testUserId);

            const productRequirementIds = createdCR.product_requirement_ids || [];
            expect(productRequirementIds.length).toBeGreaterThan(0);
            
            const createdPR = await prisma.product_requirements.findUnique({
                where: { id: productRequirementIds[0] }
            });
            expect(createdPR).toBeTruthy();
            expect(createdPR.title).toBe(requirementData.title);
            expect(createdPR.created_by).toBe(testUserId);
        });
    });
});
