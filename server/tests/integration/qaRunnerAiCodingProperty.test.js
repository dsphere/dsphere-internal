import request from 'supertest';
import { app } from '../../index.js';
import prisma from '../../utils/prisma.js';

// jest.mock('../../modules/ai/ai.service.js') // Edge case: mock AI service for isolated testing

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('QA Runner AI Coding Property Integration Tests', () => {
    let productLineId;

    afterAll(async () => {
        if (productLineId) {
            await prisma.product_lines.deleteMany({ where: { id: productLineId } });
        }
        await prisma.$disconnect();
    });

    test('should save ai coding property and convert requirement text', async () => {
        const createLineRes = await request(app)
            .post('/api/product-lines')
            .send({
                name: `AI Coding Product Line ${Date.now()}`,
                description: 'integration test line'
            });

        expect(createLineRes.status).toBe(201);
        productLineId = createLineRes.body.id;
        expect(productLineId).toBeTruthy();

        const updatePropertyRes = await request(app)
            .put(`/api/product-lines/${productLineId}/ai-coding-property`)
            .send({
                aiCodingProperty: {
                    version: '1.0.0',
                    source: 'integration-test',
                    generatedAt: new Date().toISOString(),
                    rules: [
                        {
                            id: 'r1',
                            title: 'Contract compatibility',
                            instruction: 'Preserve backward compatibility for existing API clients.',
                            scope: 'backend',
                            severity: 'high',
                            confidence: 0.9,
                            evidence: ['server/modules/example.js'],
                            tags: ['api']
                        }
                    ],
                    generatedRules: []
                }
            });

        expect(updatePropertyRes.status).toBe(200);
        expect(updatePropertyRes.body).toHaveProperty('ai_coding_property');
        expect(updatePropertyRes.body.ai_coding_property).toHaveProperty('rules');
        expect(Array.isArray(updatePropertyRes.body.ai_coding_property.rules)).toBe(true);

        const convertRes = await request(app)
            .post('/api/dspherecli/coding-instruction')
            .send({
                productLineId,
                requirementText: 'Add pagination support to the orders API and keep existing clients working.'
            });

        expect(convertRes.status).toBe(200);
        expect(String(convertRes.body.productLineId || '')).toBe(productLineId);
        expect(typeof convertRes.body.aiCodingInstruction).toBe('string');
        expect(convertRes.body.aiCodingInstruction.length).toBeGreaterThan(20);
    });
});
