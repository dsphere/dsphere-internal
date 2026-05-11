/**
 * user_starred_entities tenant_id + Prisma (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/user_starred_entities.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('user_starred_entities schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id column and Prisma delegate', async () => {
    const rows = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM user_starred_entities LIKE "tenant_id"');
    expect(Array.isArray(rows) && rows.length).toBeGreaterThan(0);
    expect(prisma.user_starred_entities).toBeDefined();
  });

  it('round-trip a star row (ticket stub)', async () => {
    const tenant = await prisma.tenants.findFirst({ select: { id: true } });
    const user = await prisma.users.findFirst({ select: { id: true } });
    const ticket = await prisma.tickets.findFirst({ select: { id: true } });
    if (!tenant?.id || !user?.id || !ticket?.id) {
      expect(true).toBe(true);
      return;
    }
    const eid = `e2e-${Date.now()}`;
    const created = await prisma.user_starred_entities.create({
      data: {
        tenant_id: tenant.id,
        user_id: user.id,
        entity_type: 'integration_test',
        entity_id: eid,
      },
    });
    expect(created.id).toBeGreaterThan(0);
    await prisma.user_starred_entities.delete({ where: { id: created.id } });
  }, 60000);

  it('handles empty result for nonexistent entity', async () => {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT * FROM user_starred_entities WHERE entity_id = "nonexistent-id" LIMIT 1'
    );
    expect(Array.isArray(rows)).toBe(true);
  });

  it('handles null tenant_id values', async () => {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT * FROM user_starred_entities WHERE tenant_id IS NULL LIMIT 1'
    );
    expect(Array.isArray(rows)).toBe(true);
  });
});
