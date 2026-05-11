/**
 * ai_assistant_component_access table (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/ai_assistant_component_access.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for isolated schema validation
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('ai_assistant_component_access schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exists with tenant_id, component_key, can_read, can_update and unique tenant+component', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'ai_assistant_component_access'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('component_key')).toBe(true);
    expect(names.has('can_read')).toBe(true);
    expect(names.has('can_update')).toBe(true);

    const [u] = await prisma.$queryRaw`
      SELECT COUNT(*) as c
      FROM information_schema.table_constraints
      WHERE table_schema = DATABASE()
        AND table_name = 'ai_assistant_component_access'
        AND constraint_name = 'uq_ai_assistant_component_access_tenant_component'
    `;
    expect(Number(u?.c)).toBe(1);
  });
});

