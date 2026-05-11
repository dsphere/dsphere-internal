/**
 * ai_model_configs.tenant_id + FK + unique (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/ai_model_configs.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma client for unit testing
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('ai_model_configs schema (tenant_id)', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id column and composite unique on Prisma model', async () => {
    const rows = await prisma.$queryRawUnsafe(
      'SHOW COLUMNS FROM `ai_model_configs` LIKE \'tenant_id\''
    );
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBe(1);
  });

  it('foreign key to tenants exists', async () => {
    const rows = await prisma.$queryRawUnsafe(`
      SELECT CONSTRAINT_NAME
      FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'ai_model_configs'
        AND CONSTRAINT_TYPE = 'FOREIGN KEY'
        AND CONSTRAINT_NAME = 'fk_ai_model_configs_tenant_id'
    `);
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBe(1);
  });

  it('uses tenant-scoped unique, not global provider+model', async () => {
    const uniqueRows = await prisma.$queryRawUnsafe(`
      SELECT INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS col_list
        FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'ai_model_configs'
         AND NON_UNIQUE = 0
    GROUP BY INDEX_NAME
    `);
    const names = (Array.isArray(uniqueRows) ? uniqueRows : []).map((r) => r.INDEX_NAME || r.index_name);
    expect(names).toContain('uq_ai_model_tenant_provider_model_name');
    expect(names).not.toContain('uq_ai_model_provider_model_name');
  });
}, 60000);
