/**
 * qa_test_cases.qa_resource_menu_ref — migration + column presence (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/qa_test_cases.qa_resource_menu_ref.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for schema checks
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('qa_test_cases.qa_resource_menu_ref schema', () => {
    let prisma;

    beforeAll(async () => {
        const mod = await import('../../utils/prisma.js');
        prisma = mod.default;
    });

    it('has qa_test_cases.qa_resource_menu_ref column', async () => {
        const cols = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM qa_test_cases');
        const fields = cols.map((r) => String(r.Field));
        expect(fields).toContain('qa_resource_menu_ref');
    });
});
