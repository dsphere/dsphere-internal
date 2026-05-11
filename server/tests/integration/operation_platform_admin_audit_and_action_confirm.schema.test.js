/**
 * operation_platform_admin_audit_log + operation_platform_action_confirm_codes (migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/operation_platform_admin_audit_and_action_confirm.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for schema validation
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('operation platform admin audit + action confirm schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exposes both tables', async () => {
    const a = await prisma.$queryRaw`SHOW TABLES LIKE 'operation_platform_admin_audit_log'`;
    const c = await prisma.$queryRaw`SHOW TABLES LIKE 'operation_platform_action_confirm_codes'`;
    expect(Array.isArray(a) && a.length).toBeGreaterThan(0);
    expect(Array.isArray(c) && c.length).toBeGreaterThan(0);
  });

  it('Prisma can insert a minimal page audit log row (no op user)', async () => {
    const row = await prisma.operation_platform_admin_audit_log.create({
      data: {
        op_user_id: null,
        actor_display_name: 'Test',
        source: 'page',
        action_label: 'View Page',
        summary: 'Viewed unit test',
        http_method: null,
        path: 'page/test',
        status_code: null,
        duration_ms: null,
        ip: null,
        user_agent: null,
        request_id: null,
        details_json: null
      }
    });
    expect(row.id).toBeGreaterThan(0);
    await prisma.operation_platform_admin_audit_log.delete({ where: { id: row.id } });
  }, 60000);
});
