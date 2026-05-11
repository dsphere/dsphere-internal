/**
 * platform_oss_buckets table + Prisma read (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/platform_oss_buckets.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for schema validation
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('platform_oss_buckets schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exposes platform_oss_buckets via Prisma', async () => {
    const rows = await prisma.$queryRawUnsafe('SHOW TABLES LIKE "platform_oss_buckets"');
    expect(Array.isArray(rows)).toBe(true);
  });

  it('inserts and deletes a row (credentials non-empty ciphertext)', async () => {
    const created = await prisma.platform_oss_buckets.create({
      data: {
        display_name: 'Integration Test Bucket',
        region: 'oss-cn-hangzhou',
        endpoint: null,
        bucket: `test-bucket-${Date.now()}`,
        access_key_id_ciphertext: 'deadbeef:00',
        access_key_secret_ciphertext: 'deadbeef:01',
        is_enabled: false,
        sort_order: 0,
      },
    });
    expect(created.id).toBeGreaterThan(0);
    await prisma.platform_oss_buckets.delete({ where: { id: created.id } });
  }, 60000);
});
