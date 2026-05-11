import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../../index.js';
import prisma from '../../utils/prisma.js';

// jest.mock('../../modules/productLines/productLineDatabaseMeta.service.js') // Edge case: mock service

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Product line database meta integration tests', () => {
    let productLineId;

    afterAll(async () => {
        if (productLineId) {
            await prisma.product_lines.deleteMany({ where: { id: productLineId } });
        }
        await prisma.$disconnect();
    });

    test('PUT and GET database meta with object payload', async () => {
        const createLineRes = await request(app)
            .post('/api/product-lines')
            .send({
                name: `Database Meta Product Line ${Date.now()}`,
                description: 'integration test line for database meta'
            });

        expect(createLineRes.status).toBe(201);
        productLineId = createLineRes.body.id;
        expect(productLineId).toBeTruthy();

        const payload = {
            version: '1.0.0',
            dialect: 'mysql',
            tables: [
                {
                    name: 'users',
                    columns: [
                        { name: 'id', type: 'int', nullable: false },
                        { name: 'email', type: 'varchar(255)', nullable: false }
                    ],
                    indexes: [{ name: 'idx_users_email', columns: ['email'], unique: true }]
                }
            ]
        };

        const putRes = await request(app)
            .put(`/api/product-lines/${productLineId}/database-meta`)
            .send({ databaseMeta: payload });

        expect(putRes.status).toBe(200);
        expect(putRes.body.databaseMeta).toMatchObject(payload);

        const getRes = await request(app)
            .get(`/api/product-lines/${productLineId}/database-meta`);

        expect(getRes.status).toBe(200);
        expect(getRes.body.productLineId).toBe(productLineId);
        expect(getRes.body.databaseMeta).toMatchObject(payload);
    });

    test('PUT accepts JSON string payload', async () => {
        const payload = {
            version: '1.0.1',
            dialect: 'mysql',
            tables: [{ name: 'orders', columns: [{ name: 'id', type: 'bigint' }] }]
        };

        const putRes = await request(app)
            .put(`/api/product-lines/${productLineId}/database-meta`)
            .send({ databaseMeta: JSON.stringify(payload) });

        expect(putRes.status).toBe(200);
        expect(putRes.body.databaseMeta).toMatchObject(payload);
    });

    test('PUT rejects invalid JSON string', async () => {
        const putRes = await request(app)
            .put(`/api/product-lines/${productLineId}/database-meta`)
            .send({ databaseMeta: '{"tables": [' });

        expect(putRes.status).toBe(400);
        expect(String(putRes.body.error || '')).toContain('databaseMeta must be valid JSON');
    });

    test('POST config persists encrypted fields and GET returns decrypted config', async () => {
        const configPayload = {
            type: 'mysql',
            host: '127.0.0.1',
            port: 3306,
            database: 'dsphere_internal',
            user: 'root',
            password: 'test_password'
        };

        const saveRes = await request(app)
            .post(`/api/product-lines/${productLineId}/database-meta/config`)
            .send({ databaseConfig: configPayload });

        expect(saveRes.status).toBe(200);
        expect(saveRes.body.databaseConfig).toMatchObject(configPayload);

        const getRes = await request(app)
            .get(`/api/product-lines/${productLineId}/database-meta`);
        expect(getRes.status).toBe(200);
        expect(getRes.body.databaseConfig).toMatchObject(configPayload);

        const line = await prisma.product_lines.findUnique({
            where: { id: productLineId },
            select: { database_meta: true }
        });
        const stored = line?.database_meta || {};
        const encryptedConfig = stored.__connectionConfig;
        expect(encryptedConfig).toBeTruthy();
        expect(String(encryptedConfig.host || '')).not.toBe(configPayload.host);
        expect(String(encryptedConfig.password || '')).not.toBe(configPayload.password);
        expect(String(encryptedConfig.host || '')).toContain(':');
        expect(String(encryptedConfig.password || '')).toContain(':');
    });

    test('GET/PUT returns 404 when product line is missing', async () => {
        const fakeId = randomUUID();
        const getRes = await request(app).get(`/api/product-lines/${fakeId}/database-meta`);
        const putRes = await request(app).put(`/api/product-lines/${fakeId}/database-meta`).send({ databaseMeta: { version: 'x' } });

        expect(getRes.status).toBe(404);
        expect(putRes.status).toBe(404);
    });
});
