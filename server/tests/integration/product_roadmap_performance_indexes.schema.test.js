/**
 * product_roadmaps.updated_at and product_iterations (status, created_at) indexes.
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/product_roadmap_performance_indexes.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for index validation
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('product list performance indexes', () => {
    let prisma;

    beforeAll(async () => {
        const mod = await import('../../utils/prisma.js');
        prisma = mod.default;
    });

    it('has product_roadmaps_updated_at_index on product_roadmaps', async () => {
        const rows = await prisma.$queryRawUnsafe(
            "SHOW INDEX FROM `product_roadmaps` WHERE Key_name = 'product_roadmaps_updated_at_index'"
        );
        expect(Array.isArray(rows) ? rows.length : 0).toBeGreaterThan(0);
    });

    it('has idx_iterations_status_created_at on product_iterations', async () => {
        const rows = await prisma.$queryRawUnsafe(
            "SHOW INDEX FROM `product_iterations` WHERE Key_name = 'idx_iterations_status_created_at'"
        );
        expect(Array.isArray(rows) ? rows.length : 0).toBeGreaterThanOrEqual(2);
    });
});
