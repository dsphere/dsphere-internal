/**
 * roles.display_name — migration + column presence (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/roles.display_name.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('roles.display_name schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has roles.display_name column', async () => {
    const cols = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM roles');
    const fields = cols.map((r) => String(r.Field));
    expect(fields).toContain('display_name');
  });

  it('handles empty table result for nonexistent column', async () => {
    const result = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM roles LIKE "nonexistent_col"');
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBe(0);
  });

  it('display_name column nullable check', async () => {
    const nullCheck = await prisma.$queryRawUnsafe(
      'SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = "roles" AND COLUMN_NAME = "display_name"'
    );
    expect(nullCheck[0]?.IS_NULLABLE).toBeDefined();
  });
});
