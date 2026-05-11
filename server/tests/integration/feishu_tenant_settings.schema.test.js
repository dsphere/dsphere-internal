/**
 * feishu_tenant_settings table (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/feishu_tenant_settings.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for isolated testing
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('feishu_tenant_settings schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id as PK, feishu_* columns, no EAV (setting_key)', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'feishu_tenant_settings'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('feishu_app_id')).toBe(true);
    expect(names.has('feishu_project_ai_weekly_push_time')).toBe(true);
    expect(names.has('setting_key')).toBe(false);
    const pks = await prisma.$queryRaw`
      SELECT k.column_name, t.constraint_type
      FROM information_schema.table_constraints t
      JOIN information_schema.key_column_usage k
        ON t.constraint_name = k.constraint_name
        AND t.table_schema = k.table_schema
        AND t.table_name = k.table_name
      WHERE t.table_schema = DATABASE()
        AND t.table_name = 'feishu_tenant_settings'
        AND t.constraint_type = 'PRIMARY KEY'
    `;
    expect(pks[0]?.column_name).toBe('tenant_id');
  });
});
