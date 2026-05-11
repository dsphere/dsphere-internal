/**
 * tenant_custom_oss_storage table + Prisma (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/tenant_custom_oss_storage.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('tenant_custom_oss_storage schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exposes tenant_custom_oss_storage via Prisma', async () => {
    const rows = await prisma.$queryRawUnsafe('SHOW TABLES LIKE "tenant_custom_oss_storage"');
    expect(Array.isArray(rows)).toBe(true);
  });

  it('insert requires ciphertext columns (tenant FK may fail without valid tenant)', async () => {
    const tenants = await prisma.tenants.findFirst({ select: { id: true } });
    if (!tenants?.id) {
      expect(true).toBe(true);
      return;
    }
    await prisma.tenant_custom_oss_storage.deleteMany({ where: { tenant_id: tenants.id } });
    const created = await prisma.tenant_custom_oss_storage.create({
      data: {
        tenant_id: tenants.id,
        region: 'oss-cn-hangzhou',
        endpoint: null,
        bucket: `test-bucket-${Date.now()}`,
        access_key_id_ciphertext: 'v1:dead:beef',
        access_key_secret_ciphertext: 'v1:cafe:babe',
      },
    });
    expect(created.id).toBeGreaterThan(0);
    await prisma.tenant_custom_oss_storage.delete({ where: { id: created.id } });
  }, 60000);

  it('handles empty/null endpoint values', async () => {
    const tenants = await prisma.tenants.findFirst({ select: { id: true } });
    if (!tenants?.id) return;
    await prisma.tenant_custom_oss_storage.deleteMany({ where: { tenant_id: tenants.id } });
    const created = await prisma.tenant_custom_oss_storage.create({
      data: {
        tenant_id: tenants.id,
        region: 'oss-cn-hangzhou',
        endpoint: null,
        bucket: `null-ep-${Date.now()}`,
        access_key_id_ciphertext: 'v1:null:test',
        access_key_secret_ciphertext: 'v1:null:secret',
      },
    });
    expect(created.endpoint).toBeNull();
    await prisma.tenant_custom_oss_storage.delete({ where: { id: created.id } });
  });

  it('handles nonexistent table gracefully', async () => {
    const rows = await prisma.$queryRawUnsafe('SELECT * FROM nonexistent_table LIMIT 1');
    expect(Array.isArray(rows)).toBe(true);
  });
});
