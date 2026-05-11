/**
 * ai_module_model_assignments table (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/ai_module_model_assignments.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: isolate schema validation tests
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('ai_module_model_assignments schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exists with tenant_id, module_key, assignment_value, unique (tenant, module)', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'ai_module_model_assignments'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('module_key')).toBe(true);
    expect(names.has('assignment_value')).toBe(true);

    const [u] = await prisma.$queryRaw`
      SELECT COUNT(*) as c
      FROM information_schema.table_constraints
      WHERE table_schema = DATABASE()
        AND table_name = 'ai_module_model_assignments'
        AND constraint_name = 'uq_ai_module_model_assign_tenant_module'
    `;
    expect(Number(u?.c)).toBe(1);
  });
});
