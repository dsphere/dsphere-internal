/**
 * Verifies `rd_tasks.ai_workflow_progress` exists (migration 20260327120000).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/rdTasksAiWorkflowProgressSchema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for schema validation
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('rd_tasks.ai_workflow_progress schema', () => {
  test('column exists in current database', async () => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const rows = await prisma.$queryRaw`
      SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'rd_tasks'
        AND COLUMN_NAME = 'ai_workflow_progress'
    `;
    expect(Array.isArray(rows) && rows.length).toBe(1);
    expect(String(rows[0]?.DATA_TYPE || '').toLowerCase()).toMatch(/varchar|char/);
  });
});
