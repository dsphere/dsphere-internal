import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../../index.js';
import prisma from '../../utils/prisma.js';

// jest.mock('../../modules/productLines/productLineApiList.service.js') // Edge case: mock service

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Product line API list integration tests', () => {
    let productLineId;

    afterAll(async () => {
        if (productLineId) {
            await prisma.product_lines.deleteMany({ where: { id: productLineId } });
        }
        await prisma.$disconnect();
    });

    test('PUT and GET api list snapshot (http + websocket)', async () => {
        const createLineRes = await request(app)
            .post('/api/product-lines')
            .send({
                name: `API List Product Line ${Date.now()}`,
                description: 'integration test line for api list'
            });

        expect(createLineRes.status).toBe(201);
        productLineId = createLineRes.body.id;
        expect(productLineId).toBeTruthy();

        const collectionId = randomUUID();
        const folderId = randomUUID();
        const httpRequestId = randomUUID();
        const wsRequestId = randomUUID();

        const payload = {
            nodes: [
                { id: collectionId, nodeType: 'collection', name: 'Main Collection', parentId: null, sortOrder: 0 },
                { id: folderId, nodeType: 'folder', name: 'Auth', parentId: collectionId, sortOrder: 0 },
                { id: httpRequestId, nodeType: 'request', name: 'Login API', parentId: folderId, sortOrder: 0 },
                { id: wsRequestId, nodeType: 'request', name: 'Message Stream', parentId: folderId, sortOrder: 1 }
            ],
            requests: [
                {
                    nodeId: httpRequestId,
                    protocol: 'http',
                    httpMethod: 'POST',
                    requestUrl: 'https://example.com/api/login',
                    sourcePageUrls: [
                        'https://portal.example.com/login',
                        'https://portal.example.com/sso'
                    ],
                    queryParams: [{ key: 'lang', value: 'en' }],
                    headers: [{ key: 'Content-Type', value: 'application/json' }],
                    httpBody: { raw: '{"username":"demo","password":"***"}' }
                },
                {
                    nodeId: wsRequestId,
                    protocol: 'websocket',
                    requestUrl: 'wss://example.com/ws',
                    sourcePageUrls: ['https://portal.example.com/realtime'],
                    headers: [{ key: 'Authorization', value: 'Bearer token' }],
                    wsConnectPayload: '{"channel":"events"}',
                    wsMessageTemplate: '{"type":"ping"}'
                }
            ]
        };

        const putRes = await request(app)
            .put(`/api/product-lines/${productLineId}/api-list`)
            .send({ apiList: payload });

        expect(putRes.status).toBe(200);
        expect(Array.isArray(putRes.body.nodes)).toBe(true);
        expect(Array.isArray(putRes.body.requests)).toBe(true);
        expect(putRes.body.nodes).toHaveLength(4);
        expect(putRes.body.requests).toHaveLength(2);

        const getRes = await request(app)
            .get(`/api/product-lines/${productLineId}/api-list`);

        expect(getRes.status).toBe(200);
        expect(getRes.body.productLineId).toBe(productLineId);
        expect(getRes.body.nodes).toHaveLength(4);
        expect(getRes.body.requests).toHaveLength(2);

        const httpRequest = getRes.body.requests.find((item) => item.nodeId === httpRequestId);
        expect(httpRequest).toMatchObject({
            protocol: 'http',
            httpMethod: 'POST',
            requestUrl: 'https://example.com/api/login',
            sourcePageUrls: ['https://portal.example.com/login', 'https://portal.example.com/sso']
        });
        const wsRequest = getRes.body.requests.find((item) => item.nodeId === wsRequestId);
        expect(wsRequest).toMatchObject({
            protocol: 'websocket',
            requestUrl: 'wss://example.com/ws',
            sourcePageUrls: ['https://portal.example.com/realtime']
        });
    });

    test('PUT rejects invalid parent hierarchy', async () => {
        const orphanRequestId = randomUUID();
        const badPayload = {
            nodes: [
                { id: orphanRequestId, nodeType: 'request', name: 'Broken', parentId: 'missing-parent', sortOrder: 0 }
            ],
            requests: [
                { nodeId: orphanRequestId, protocol: 'http', httpMethod: 'GET', requestUrl: 'https://example.com/health' }
            ]
        };
        const res = await request(app)
            .put(`/api/product-lines/${productLineId}/api-list`)
            .send({ apiList: badPayload });
        expect(res.status).toBe(400);
        expect(String(res.body.error || '')).toContain('missing parent');
    });

    test('dispatches API record relay task and returns status', async () => {
        const updateRes = await request(app)
            .put(`/api/product-lines/${productLineId}`)
            .send({
                website: 'https://portal.example.com'
            });
        expect(updateRes.status).toBe(200);

        const startRes = await request(app)
            .post(`/api/product-lines/${productLineId}/api-list/record-start`)
            .set('x-user-id', '7')
            .send({
                sourceIdentity: 'product-line-api:test'
            });
        expect(startRes.status).toBe(200);
        expect(startRes.body?.ok).toBe(true);
        expect(String(startRes.body?.command || '')).toContain('browser-extension record start');
        expect(String(startRes.body?.command || '')).toContain('--auto-open-sidepanel');
        expect(String(startRes.body?.command || '')).toContain('--source-type product_line_api');
        expect(String(startRes.body?.relayJob?.status || '')).toBe('queued');

        const statusRes = await request(app)
            .get(`/api/product-lines/${productLineId}/api-list/record-status?clientRequestId=${encodeURIComponent(startRes.body.relayJob.clientRequestId)}`)
            .set('x-user-id', '7');
        expect(statusRes.status).toBe(200);
        expect(statusRes.body?.ok).toBe(true);
        expect(statusRes.body?.relayJob?.clientRequestId).toBe(startRes.body.relayJob.clientRequestId);

        const mergeFromRelayRes = await request(app)
            .post(`/api/product-lines/${productLineId}/api-list/merge-captured`)
            .set('x-user-id', '7')
            .send({
                clientRequestId: startRes.body.relayJob.clientRequestId,
                sourceIdentity: 'product-line-api:test',
                capturedRequests: [
                    {
                        protocol: 'http',
                        httpMethod: 'GET',
                        requestUrl: 'https://api.example.com/v1/health',
                        sourcePageUrls: ['https://portal.example.com/dashboard']
                    }
                ]
            });
        expect(mergeFromRelayRes.status).toBe(200);
    });

    test('record-start requires product line website configuration', async () => {
        const createLineRes = await request(app)
            .post('/api/product-lines')
            .send({
                name: `API Record Missing Website ${Date.now()}`,
                description: 'line without website'
            });
        expect(createLineRes.status).toBe(201);
        const noWebsiteLineId = createLineRes.body.id;

        const startRes = await request(app)
            .post(`/api/product-lines/${noWebsiteLineId}/api-list/record-start`)
            .set('x-user-id', '7')
            .send({});

        expect(startRes.status).toBe(400);
        expect(String(startRes.body.error || '')).toContain('website');

        await prisma.product_lines.deleteMany({ where: { id: noWebsiteLineId } });
    });

    test('merge-captured upserts by protocol/method/url and unions source page urls', async () => {
        const mergeRes1 = await request(app)
            .post(`/api/product-lines/${productLineId}/api-list/merge-captured`)
            .send({
                capturedRequests: [
                    {
                        protocol: 'http',
                        httpMethod: 'GET',
                        requestUrl: 'https://api.example.com/v1/orders',
                        sourcePageUrls: ['https://portal.example.com/orders']
                    }
                ]
            });
        expect(mergeRes1.status).toBe(200);

        const mergeRes2 = await request(app)
            .post(`/api/product-lines/${productLineId}/api-list/merge-captured`)
            .send({
                capturedRequests: [
                    {
                        protocol: 'http',
                        httpMethod: 'GET',
                        requestUrl: 'https://api.example.com/v1/orders',
                        sourcePageUrls: ['https://portal.example.com/order-detail']
                    }
                ]
            });
        expect(mergeRes2.status).toBe(200);

        const getRes = await request(app)
            .get(`/api/product-lines/${productLineId}/api-list`);
        expect(getRes.status).toBe(200);
        const merged = getRes.body.requests.find((item) => (
            item.protocol === 'http'
            && item.httpMethod === 'GET'
            && item.requestUrl === 'https://api.example.com/v1/orders'
        ));
        expect(merged).toBeTruthy();
        expect(merged.sourcePageUrls).toEqual(expect.arrayContaining([
            'https://portal.example.com/orders',
            'https://portal.example.com/order-detail'
        ]));
    });

    test('GET/PUT returns 404 for non-existing product line', async () => {
        const fakeId = randomUUID();
        const getRes = await request(app).get(`/api/product-lines/${fakeId}/api-list`);
        const putRes = await request(app)
            .put(`/api/product-lines/${fakeId}/api-list`)
            .send({ apiList: { nodes: [], requests: [] } });

        expect(getRes.status).toBe(404);
        expect(putRes.status).toBe(404);
    });
});
