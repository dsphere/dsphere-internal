import { jest } from '@jest/globals';
import pool from '../../db.js';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));
import { getSystemSettings, saveSystemSettings } from '../../modules/settings/settings.service.js';

const TAG = String(Date.now()).slice(-10);
const CREATED_TENANT_IDS = [];

let dbAvailable = false;
let tenantA = null;
let tenantB = null;

const ensureTenant = async (suffix) => {
  const id = `it-tn-${suffix}-${TAG}`.slice(0, 36);
  const slug = `it-tenant-${suffix}-${TAG}`.slice(0, 100);
  await pool.execute(
    `INSERT INTO tenants (id, name, slug, key_shard_1, key_rotation_version)
         VALUES (?, ?, ?, ?, 0)`,
    [id, `Integration Tenant ${suffix}`, slug, 'a'.repeat(64)]
  );
  CREATED_TENANT_IDS.push(id);
  return id;
};

const cleanup = async () => {
  try {
    if (CREATED_TENANT_IDS.length > 0) {
      await pool.execute(
        `DELETE FROM tenants WHERE id IN (${CREATED_TENANT_IDS.map(() => '?').join(',')})`,
        CREATED_TENANT_IDS
      );
    }
  } catch {
    /* best-effort */
  }
};

beforeAll(async () => {
  try {
    await pool.query('SELECT 1');
    dbAvailable = true;
  } catch (err) {
     
    console.warn('[systemSettingsTenantScope.test] DB unavailable, suite will be skipped:', err.message);
    return;
  }

  tenantA = await ensureTenant('a');
  tenantB = await ensureTenant('b');
});

afterAll(async () => {
  if (dbAvailable) {
    await cleanup();
    await pool.end();
  }
});

const skipIfNoDb = () => {
  if (!dbAvailable) {
     
    console.warn('Skipping: no DB');
    return true;
  }
  return false;
};

describe('system_settings tenant scope', () => {
  test('schema: tenant_id primary key, no EAV columns, tenant FK', async () => {
    if (skipIfNoDb()) return;

    const [tenantColumn] = await pool.execute(
      `SELECT COUNT(*) AS cnt
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'system_settings'
               AND COLUMN_NAME = 'tenant_id'`
    );
    expect(Number(tenantColumn[0]?.cnt || 0)).toBe(1);

    const [eav] = await pool.execute(
      `SELECT COUNT(*) AS cnt
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'system_settings'
               AND COLUMN_NAME IN ('setting_key', 'setting_value')`
    );
    expect(Number(eav[0]?.cnt || 0)).toBe(0);

    const [pkColumns] = await pool.execute(
      `SELECT COLUMN_NAME
             FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'system_settings'
               AND CONSTRAINT_NAME = 'PRIMARY'
             ORDER BY ORDINAL_POSITION ASC`
    );
    expect(pkColumns.map((r) => r.COLUMN_NAME)).toEqual(['tenant_id']);

    const [fkRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt
             FROM information_schema.REFERENTIAL_CONSTRAINTS
             WHERE CONSTRAINT_SCHEMA = DATABASE()
               AND TABLE_NAME = 'system_settings'
               AND CONSTRAINT_NAME = 'fk_system_settings_tenant_id'`
    );
    expect(Number(fkRows[0]?.cnt || 0)).toBe(1);
  });

  test('save/get are isolated by tenant_id', async () => {
    if (skipIfNoDb()) return;
    expect(tenantA).toBeTruthy();
    expect(tenantB).toBeTruthy();
    expect(tenantA).not.toBe(tenantB);

    const aVal = `it-scope-a-${TAG}`;
    const bVal = `it-scope-b-${TAG}`;

    await saveSystemSettings({ site_name: aVal }, 'integration-test', true, tenantA);
    await saveSystemSettings({ site_name: bVal }, 'integration-test', true, tenantB);

    const tenantASettings = await getSystemSettings(tenantA);
    const tenantBSettings = await getSystemSettings(tenantB);
    expect(tenantASettings.site_name).toBe(aVal);
    expect(tenantBSettings.site_name).toBe(bVal);

    const [rows] = await pool.execute(
      `SELECT tenant_id, site_name
             FROM system_settings
             WHERE tenant_id IN (?, ?)
             ORDER BY tenant_id ASC`,
      [tenantA, tenantB]
    );
    expect(rows).toHaveLength(2);
    const names = new Set(rows.map((r) => String(r.site_name || '')));
    expect(names.has(aVal)).toBe(true);
    expect(names.has(bVal)).toBe(true);
    expect(rows[0].tenant_id).not.toBe(rows[1].tenant_id);
  });

  test('handles empty settings gracefully', async () => {
    if (skipIfNoDb()) return;
    const emptyTenant = `empty-settings-${TAG}`;
    await pool.execute(
      `INSERT INTO tenants (id, name, slug, key_shard_1, key_rotation_version)
       VALUES (?, ?, ?, ?, 0)`,
      [emptyTenant, 'Empty Tenant', `empty-${TAG}`, 'a'.repeat(64)]
    );
    CREATED_TENANT_IDS.push(emptyTenant);
    const settings = await getSystemSettings(emptyTenant);
    expect(settings).toBeDefined();
  });

  test('handles invalid tenant id gracefully', async () => {
    if (skipIfNoDb()) return;
    const settings = await getSystemSettings('invalid-tenant-id-that-does-not-exist');
    expect(settings).toBeDefined();
  });
});
