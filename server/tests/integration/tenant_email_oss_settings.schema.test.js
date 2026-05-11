/**
 * tenant_email_settings + tenant_oss_settings (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/tenant_email_oss_settings.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('tenant_email_settings & tenant_oss_settings schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('tenant_email_settings has tenant_id PK and customer registration columns only', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'tenant_email_settings'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('smtp_host')).toBe(false);
    expect(names.has('email_from')).toBe(false);
    expect(names.has('cust_reg_imap_pass')).toBe(true);
  });

  it('tenant_oss_settings has temp_oss and oss mode columns', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'tenant_oss_settings'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('oss_storage_mode')).toBe(true);
    expect(names.has('temp_oss_access_key_id')).toBe(true);
  });

  it('tenant_ticket_settings has ticket_automation columns', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'tenant_ticket_settings'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('ticket_automation_enabled')).toBe(true);
    expect(names.has('ticket_automation_global_watcher_user_ids')).toBe(true);
  });

  it('tenant_aliyun_balance_settings has aliyun balance + commodity map columns', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'tenant_aliyun_balance_settings'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('aliyun_balance_alert_rules_json')).toBe(true);
    expect(names.has('aliyun_commodity_map_json')).toBe(true);
  });

  it('tenant_mcp_settings has mcp columns', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'tenant_mcp_settings'
    `;
    const names = new Set(cols.map((c) => c.column_name));
    expect(names.has('tenant_id')).toBe(true);
    expect(names.has('mcp_enabled')).toBe(true);
    expect(names.has('mcp_token')).toBe(true);
  });

  it('handles empty result for nonexistent table', async () => {
    const [cols] = await prisma.$queryRaw`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'nonexistent_table'
    `;
    expect(Array.isArray(cols)).toBe(true);
    expect(cols.length).toBe(0);
  });

  it('handles null tenant_id in tenant_email_settings', async () => {
    const [rows] = await prisma.$queryRaw`
      SELECT tenant_id FROM tenant_email_settings WHERE tenant_id IS NULL LIMIT 1
    `;
    expect(Array.isArray(rows)).toBe(true);
  });
});
