import request from 'supertest';
import { app } from '../../index.js';
import prisma from '../../utils/prisma.js';

// jest.mock('../../modules/productLines/productLineGitRepos.service.js') // Edge case: mock service

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Product line git repos integration tests', () => {
    let productLineId;

    afterAll(async () => {
        if (productLineId) {
            await prisma.product_lines.deleteMany({ where: { id: productLineId } });
        }
        await prisma.$disconnect();
    });

    test('create and update product line git repos', async () => {
        const createRes = await request(app)
            .post('/api/product-lines')
            .send({
                name: `Git Repo Product Line ${Date.now()}`,
                description: 'integration test line for git repos',
                git_repos: [
                    {
                        git_repo: 'dsphere@github.com:dsphere/internal.git',
                        description: 'Main frontend repository'
                    },
                    {
                        git_repo: 'org-69631@github.com:expressjs/express.git',
                        description: 'API service repository'
                    }
                ]
            });

        expect(createRes.status).toBe(201);
        productLineId = createRes.body.id;
        expect(productLineId).toBeTruthy();
        expect(createRes.body.git_repo).toBe('dsphere@github.com:dsphere/internal.git');
        expect(Array.isArray(createRes.body.git_repos)).toBe(true);
        expect(createRes.body.git_repos).toHaveLength(2);
        expect(createRes.body.git_repos[0].description).toBe('Main frontend repository');

        const getRes = await request(app).get(`/api/product-lines/${productLineId}`);
        expect(getRes.status).toBe(200);
        expect(Array.isArray(getRes.body.git_repos)).toBe(true);
        expect(getRes.body.git_repos).toHaveLength(2);

        const updateRes = await request(app)
            .put(`/api/product-lines/${productLineId}`)
            .send({
                git_repos: [
                    {
                        git_repo: 'org-69631@github.com:vercel/next.js.git',
                        description: 'Main app repo after migration'
                    }
                ]
            });

        expect(updateRes.status).toBe(200);
        expect(updateRes.body.git_repo).toBe('org-69631@github.com:vercel/next.js.git');
        expect(updateRes.body.git_repos).toHaveLength(1);
        expect(updateRes.body.git_repos[0].description).toBe('Main app repo after migration');

        const rows = await prisma.product_line_git_repos.findMany({
            where: { product_line_id: productLineId },
            orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
        });
        expect(rows).toHaveLength(1);
        expect(rows[0].git_repo).toBe('org-69631@github.com:vercel/next.js.git');
        expect(rows[0].description).toBe('Main app repo after migration');
    });

    test('reject invalid git repo format in git_repos', async () => {
        const invalidRes = await request(app)
            .post('/api/product-lines')
            .send({
                name: `Invalid Git Repo Product Line ${Date.now()}`,
                git_repos: [
                    {
                        git_repo: 'https://github.com/facebook/react',
                        description: 'invalid format'
                    }
                ]
            });

        expect(invalidRes.status).toBe(400);
        expect(String(invalidRes.body.error || '')).toContain('git_repo must use SSH format');
    });
});
