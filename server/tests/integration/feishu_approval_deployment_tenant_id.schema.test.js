/**
 * tenant_id on feishu_auto_reply_rules, deployment_resource_types, crew_duty, candidates,
 * calendar_workdays, brainstorm_votes, approval_domain_bindings (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/feishu_approval_deployment_tenant_id.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for tenant isolation checks
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

const TABLES = [
  'feishu_auto_reply_rules',
  'deployment_resource_types',
  'crew_duty',
  'candidates',
  'calendar_workdays',
  'brainstorm_votes',
  'approval_domain_bindings',
];

describeIfDb('feishu/approval/deployment/calendar tenant_id column batch', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id on each table that exists in the test DB', async () => {
    for (const table of TABLES) {
      const existsRows = await prisma.$queryRaw`
        SELECT COUNT(*) AS c
        FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = ${table}
      `;
      if (Number(existsRows?.[0]?.c) < 1) {
        // Table not in this test DB
        continue;
      }
      const colRows = await prisma.$queryRaw`
        SELECT column_name AS name
        FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = ${table} AND column_name = 'tenant_id'
        LIMIT 1
      `;
      expect(colRows?.[0]?.name, `expected tenant_id on ${table}`).toBe('tenant_id');
    }
  });
});
