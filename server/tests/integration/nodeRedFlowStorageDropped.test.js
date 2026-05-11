/**
 * After migration 20260330120000, Node-RED flow storage tables must not exist.
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/nodeRedFlowStorageDropped.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for isolated testing
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Node-RED flow storage tables removed', () => {
    let prisma;

    beforeAll(async () => {
        const mod = await import('../../utils/prisma.js');
        prisma = mod.default;
    });

    it('workflow_flows / workflow_dlq do not exist', async () => {
        const rows = await prisma.$queryRawUnsafe(`
      SELECT TABLE_NAME AS table_name FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('workflow_flows','workflow_flow_versions','workflow_deployments','workflow_dlq')
    `);
        const list = Array.isArray(rows)
            ? rows.map((r) => String(r.table_name ?? r.TABLE_NAME ?? '')).filter(Boolean)
            : [];
        expect(list).toEqual([]);
    });
});
