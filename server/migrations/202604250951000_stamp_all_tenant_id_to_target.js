/**
 * One-time production data repair:
 * Stamp every table row that has a `tenant_id` column to one target tenant id.
 *
 * Required (hardcoded in script):
 *   Set TARGET_TENANT_ID to your target tenant uuid before execution.
 *
 * Optional env:
 *   TENANT_STAMP_DRY_RUN=1   // only print affected table count, no updates
 *
 * Optional (hardcoded in script):
 *   Set GLOBAL_TABLE_WHITELIST to exclude global tables from update.
 *   These tables are skipped; all other tables that contain tenant_id are updated.
 */
function normalizeTenantId(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function assertSafeIdentifier(name, label) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`[tenant-stamp] Unsafe ${label}: ${name}`);
  }
}

const TARGET_TENANT_ID = '38be1d65-652b-4384-9e1e-7c2aa2b77478';
// Global/system tables that must NOT be force-stamped during tenant merge.
// Derived from init_v5.sql and tenantization migrations in this repo.
const GLOBAL_TABLE_WHITELIST = [
  // Tenant registry / billing / tenant-level infra
  'tenants',
  'tenant_subscriptions',
  'tenant_feature_overrides',
  'tenant_key_shards',
  'tenant_custom_oss_storage',
  'tenant_oss_settings',
  'tenant_email_settings',
  'tenant_ticket_settings',
  'tenant_aliyun_balance_settings',
  'tenant_mcp_settings',
  'tenant_ai_model_settings',
  'feishu_tenant_settings',

  // Platform operation / system domain
  'operation_platform_users',
  'operation_platform_roles',
  'operation_platform_user_roles',
  'operation_platform_role_permissions',
  'platform_ai_model_configs',
  'platform_oss_buckets',
  'system_settings',
  'user_global_credentials',
  'login_codes',

  // Global reference tables (explicitly excluded in prior tenant-id rollout)
  'industries',
  'deployment_resource_types',
  'license_presets',
  'calendar_workdays',
  'vibe_coding_global_rules',
];

export const up = async function up(knex) {
  const targetTenantId = normalizeTenantId(TARGET_TENANT_ID);
  if (!targetTenantId || targetTenantId === 'REPLACE_WITH_TARGET_TENANT_UUID') {
    throw new Error('[tenant-stamp] Please set TARGET_TENANT_ID in this migration file before running');
  }

  const isDryRun = String(process.env.TENANT_STAMP_DRY_RUN || '').trim() === '1';
  const globalWhitelistTables = Array.isArray(GLOBAL_TABLE_WHITELIST)
    ? GLOBAL_TABLE_WHITELIST.map((name) => String(name).trim()).filter(Boolean)
    : [];
  const globalWhitelistSet = new Set(globalWhitelistTables);
  for (const tableName of globalWhitelistSet) {
    assertSafeIdentifier(tableName, 'GLOBAL_TABLE_WHITELIST item');
  }

  const dbResult = await knex.raw('SELECT DATABASE() AS db');
  const currentDb = dbResult?.[0]?.[0]?.db;
  if (!currentDb) {
    throw new Error('[tenant-stamp] Cannot resolve current database name');
  }
  assertSafeIdentifier(currentDb, 'database name');

  const tablesResult = await knex.raw(
    `
      SELECT c.TABLE_NAME
      FROM INFORMATION_SCHEMA.COLUMNS c
      INNER JOIN INFORMATION_SCHEMA.TABLES t
        ON t.TABLE_SCHEMA = c.TABLE_SCHEMA
       AND t.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = ?
        AND c.COLUMN_NAME = 'tenant_id'
        AND t.TABLE_TYPE = 'BASE TABLE'
      ORDER BY c.TABLE_NAME ASC
    `,
    [currentDb]
  );

  const tableRows = Array.isArray(tablesResult?.[0]) ? tablesResult[0] : [];
  const tenantScopedTables = tableRows
    .map((row) => row?.TABLE_NAME)
    .filter(Boolean);

  if (tenantScopedTables.length === 0) {
    console.log('[tenant-stamp] No table with tenant_id found, migration skipped.');
    return;
  }

  const selectedTables = tenantScopedTables.filter((tableName) => !globalWhitelistSet.has(tableName));

  const skippedGlobalTables = tenantScopedTables.filter((tableName) => globalWhitelistSet.has(tableName));
  if (skippedGlobalTables.length > 0) {
    console.log(`[tenant-stamp] Skipped global tables: ${skippedGlobalTables.join(',')}`);
  }

  if (globalWhitelistSet.size > 0) {
    const unmatchedGlobals = [...globalWhitelistSet].filter((tableName) => !tenantScopedTables.includes(tableName));
    if (unmatchedGlobals.length > 0) {
      console.log(`[tenant-stamp] Global whitelist entries not found/no tenant_id: ${unmatchedGlobals.join(',')}`);
    }
  }

  if (selectedTables.length === 0) {
    console.log('[tenant-stamp] No table selected for update, migration skipped.');
    return;
  }

  let touchedTables = 0;
  for (const tableName of selectedTables) {
    assertSafeIdentifier(tableName, 'table name');

    if (!isDryRun) {
      await knex.raw(
        `UPDATE \`${tableName}\` SET \`tenant_id\` = ? WHERE \`tenant_id\` IS NULL OR \`tenant_id\` = ''`,
        [targetTenantId]
      );
    }
    touchedTables += 1;
  }

  const mode = isDryRun ? 'dry-run' : 'apply';
  const scope = 'all_except_global_whitelist';
  console.log(`[tenant-stamp] mode=${mode} scope=${scope} tenant=${targetTenantId} tables=${touchedTables}`);
};

export const down = async function down() {
  // Intentional no-op:
  // This migration overwrites existing tenant_id values and cannot be safely restored
  // without an external snapshot/backup taken before execution.
};
