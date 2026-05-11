/**
 * `system_settings` wide schema (one row per tenant, no EAV).
 * Run with migrated DB: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/system_settings_wide.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('system_settings wide table schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('has tenant_id PK and no setting_key/setting_value', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name, column_key
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'system_settings'
    `;
    const byName = Object.fromEntries(cols.map((c) => [c.column_name, c.column_key]));
    expect(byName.tenant_id).toBe('PRI');
    expect(byName.setting_key).toBeUndefined();
    expect(byName.setting_value).toBeUndefined();
  });

  it('handles empty result for nonexistent table', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'nonexistent_table'
    `;
    expect(Array.isArray(cols)).toBe(true);
    expect(cols.length).toBe(0);
  });

  it('handles null tenant_id values in system_settings', async () => {
    const [rows] = await prisma.$queryRaw`
      SELECT tenant_id FROM system_settings WHERE tenant_id IS NULL LIMIT 1
    `;
    expect(Array.isArray(rows)).toBe(true);
  });
});
