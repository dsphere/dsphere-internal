/**
 * Verifies HRM compensation + payroll input tables exist after migrations.
 * Run:
 *   RUN_DB_INTEGRATION_TESTS=true npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/hrm_payroll_compensation_tables.schema.test.js --runInBand
 */
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

const TABLES = [
  'hrm_compensation_changes',
  'hrm_payroll_input_batches',
  'hrm_payroll_input_items'
];

describeIfDb('HRM compensation/payroll schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('creates required tables', async () => {
    const rows = await prisma.$queryRaw`
      SELECT table_name AS name
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN (${TABLES[0]}, ${TABLES[1]}, ${TABLES[2]})
    `;
    const names = new Set((rows || []).map((row) => String(row?.name || '').toLowerCase()));
    for (const table of TABLES) {
      expect(names.has(table)).toBe(true);
    }
  });

  it('has tenant_id on each table', async () => {
    for (const table of TABLES) {
      const rows = await prisma.$queryRaw`
        SELECT column_name AS name
        FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = ${table}
          AND column_name = 'tenant_id'
        LIMIT 1
      `;
      expect(rows?.[0]?.name).toBe('tenant_id');
    }
  });
});
