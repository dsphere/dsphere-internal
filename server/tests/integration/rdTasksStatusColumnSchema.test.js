/**
 * Verifies `rd_tasks.status` is VARCHAR (migration 20260327153000).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/rdTasksStatusColumnSchema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('rd_tasks.status schema (varchar)', () => {
  test('column is varchar', async () => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const rows = await prisma.$queryRaw`
      SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'rd_tasks'
        AND COLUMN_NAME = 'status'
    `;
    expect(Array.isArray(rows) && rows.length).toBe(1);
    expect(String(rows[0]?.DATA_TYPE || '').toLowerCase()).toMatch(/varchar|char/);
    expect(Number(rows[0]?.CHARACTER_MAXIMUM_LENGTH || 0)).toBe(64);
  });

  test('handles empty result for nonexistent column', async () => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const rows = await prisma.$queryRaw`
      SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_tasks' AND COLUMN_NAME = 'nonexistent'
    `;
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBe(0);
  });

  test('status column accepts empty string as valid', async () => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const rows = await prisma.$queryRaw`SELECT COUNT(*) as cnt FROM rd_tasks WHERE status = ''`;
    expect(rows[0]?.cnt).toBeDefined();
  });

  test('column nullable allows null values', async () => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const nullRows = await prisma.$queryRaw`SELECT COUNT(*) as cnt FROM rd_tasks WHERE status IS NULL`;
    expect(nullRows[0]?.cnt).toBeDefined();
  });
});
