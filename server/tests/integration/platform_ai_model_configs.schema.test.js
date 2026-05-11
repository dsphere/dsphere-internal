/**
 * platform_ai_model_configs + tenant_ai_settings (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/platform_ai_model_configs.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for isolated testing
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('platform_ai_model_configs + tenant_ai_settings schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exposes platform_ai_model_configs via Prisma', async () => {
    const rows = await prisma.$queryRawUnsafe('SHOW TABLES LIKE "platform_ai_model_configs"');
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBeGreaterThanOrEqual(1);
  });

  it('inserts and deletes a platform_ai_model_configs row', async () => {
    const suffix = Date.now();
    const created = await prisma.platform_ai_model_configs.create({
      data: {
        display_name: 'Integration Test Model',
        provider: `it-prov-${suffix}`,
        model_name: 'it-model',
        base_url: 'https://api.example.com',
        api_key_ciphertext: 'deadbeef:00ciphertext',
        is_enabled: true,
        sort_order: 0,
      },
    });
    expect(created.id).toBeGreaterThan(0);
    await prisma.platform_ai_model_configs.delete({ where: { id: created.id } });
  }, 60000);

  it('tenant_ai_settings has FK to tenants', async () => {
    const rows = await prisma.$queryRawUnsafe(`
      SELECT CONSTRAINT_NAME
      FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'tenant_ai_settings'
        AND CONSTRAINT_TYPE = 'FOREIGN KEY'
        AND CONSTRAINT_NAME = 'fk_tenant_ai_settings_tenant_id'
    `);
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBe(1);
  });
}, 60000);
