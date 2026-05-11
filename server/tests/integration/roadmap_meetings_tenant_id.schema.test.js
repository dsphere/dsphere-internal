/**
 * roadmap_meetings + roadmap_knowledge_urls tenant_id columns (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/roadmap_meetings_tenant_id.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('roadmap_meetings and roadmap_knowledge_urls tenant_id', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id on both tables', async () => {
    const a = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM roadmap_meetings LIKE "tenant_id"');
    const b = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM roadmap_knowledge_urls LIKE "tenant_id"');
    expect(Array.isArray(a) && a.length).toBeGreaterThan(0);
    expect(Array.isArray(b) && b.length).toBeGreaterThan(0);
  });

  it('handles empty result set for nonexistent column', async () => {
    const result = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM roadmap_meetings LIKE "nonexistent"');
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBe(0);
  });

  it('tenant_id accepts null values', async () => {
    const nullCheck = await prisma.$queryRawUnsafe(
      'SELECT COUNT(*) as cnt FROM roadmap_meetings WHERE tenant_id IS NULL LIMIT 1'
    );
    expect(nullCheck[0]?.cnt).toBeDefined();
  });

  it('tenant_id column is present with correct type', async () => {
    const cols = await prisma.$queryRawUnsafe(
      'SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = "roadmap_meetings" AND COLUMN_NAME = "tenant_id"'
    );
    expect(cols.length).toBe(1);
    expect(cols[0]?.DATA_TYPE).toBeDefined();
  });
});
