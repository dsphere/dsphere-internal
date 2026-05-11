import { jest } from '@jest/globals';
import request from 'supertest';
import { app } from '../../index.js';
import prisma from '../../utils/prisma.js';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('Product Requirement Integration Tests', () => {
    let testUserId;
    let testUserName = 'Integration Test User';
    let createdRequirementId;

    beforeAll(async () => {
        const user = await prisma.users.create({
            data: {
                name: testUserName,
                email: `test-req-${Date.now()}@example.com`,
                password_hash: 'hash',
                salt: 'salt',
                created_at: new Date()
            }
        });
        testUserId = user.id;
    });

    afterAll(async () => {
        if (createdRequirementId) {
            await prisma.product_requirements.deleteMany({
                where: { id: createdRequirementId }
            });
        }
        if (testUserId) {
            await prisma.users.delete({
                where: { id: testUserId }
            });
        }
        await prisma.$disconnect();
    });

    test('should create a new product requirement with valid integer user ID', async () => {
        const requirementData = {
            title: 'Integration Test Product Requirement',
            description: 'Test Description',
            priority: 'Medium',
            status: 'Pending',
            source: 'Internal',
            expectedDeliveryDate: '2024-12-31'
        };

        const res = await request(app)
            .post('/api/product-requirements')
            .set('x-user-id', String(testUserId))
            .set('x-user-name', testUserName)
            .send(requirementData);

        expect(res.status).toBe(201);
        expect(res.body).toHaveProperty('id');
        createdRequirementId = res.body.id;

        const createdReq = await prisma.product_requirements.findUnique({
            where: { id: createdRequirementId }
        });

        expect(createdReq).not.toBeNull();
        expect(createdReq.created_by).toBe(testUserId);
        expect(typeof createdReq.created_by).toBe('number');
    });

    test('should reject product requirement with missing title', async () => {
        const badReq = { description: 'Missing title', priority: 'High' };
        const res = await request(app)
            .post('/api/product-requirements')
            .set('x-user-id', String(testUserId))
            .set('x-user-name', testUserName)
            .send(badReq);
        expect(res.status).toBeGreaterThanOrEqual(400);
    });

    test('should handle empty string title as invalid', async () => {
        const emptyTitleReq = { title: '', description: 'Test', priority: 'Medium' };
        const res = await request(app)
            .post('/api/product-requirements')
            .set('x-user-id', String(testUserId))
            .set('x-user-name', testUserName)
            .send(emptyTitleReq);
        expect(res.status).toBeGreaterThanOrEqual(400);
    });
});
