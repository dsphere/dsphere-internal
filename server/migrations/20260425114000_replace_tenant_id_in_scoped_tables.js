/**
 * One-time production data repair:
 * Replace OLD_TENANT_ID with NEW_TENANT_ID in the same scoped table range
 * used by tenant stamp migration:
 *   - only tables that contain `tenant_id`
 *   - excluding GLOBAL_TABLE_WHITELIST
 *
 * Required (hardcoded in script):
 *   Set OLD_TENANT_ID and NEW_TENANT_ID before execution.
 *
 * Optional env:
 *   TENANT_REPLACE_DRY_RUN=1   // only print affected table count, no updates
 */
function normalizeTenantId(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function assertSafeIdentifier(name, label) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`[tenant-replace] Unsafe ${label}: ${name}`);
  }
}

const OLD_TENANT_ID = '8b54dab1-b869-4044-ad94-6ff57edd7e46';
const NEW_TENANT_ID = '18be1d65-652b-4384-9e1e-7c2aa2b77478';

// Keep this list aligned with 20260425095000_stamp_all_tenant_id_to_target.js
const GLOBAL_TABLE_WHITELIST = [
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
  'operation_platform_users',
  'operation_platform_roles',
  'operation_platform_user_roles',
  'operation_platform_role_permissions',
  'platform_ai_model_configs',
  'platform_oss_buckets',
  'system_settings',
  'user_global_credentials',
  'login_codes',
  'industries',
  'deployment_resource_types',
  'license_presets',
  'calendar_workdays',
  'vibe_coding_global_rules',
];

export const up = async function up(knex) {
  const oldTenantId = normalizeTenantId(OLD_TENANT_ID);
  const newTenantId = normalizeTenantId(NEW_TENANT_ID);
  if (!oldTenantId || oldTenantId === 'REPLACE_WITH_OLD_TENANT_UUID') {
    throw new Error('[tenant-replace] Please set OLD_TENANT_ID in this migration file before running');
  }
  if (!newTenantId || newTenantId === 'REPLACE_WITH_NEW_TENANT_UUID') {
    throw new Error('[tenant-replace] Please set NEW_TENANT_ID in this migration file before running');
  }
  if (oldTenantId === newTenantId) {
    throw new Error('[tenant-replace] OLD_TENANT_ID and NEW_TENANT_ID cannot be the same');
  }

  // Preflight: all scoped tables with FK(tenant_id -> tenants.id) require target tenant row to exist.
  // Fail early with a clear actionable message instead of crashing mid-loop on the first FK table.
  const tenantRows = await knex('tenants')
    .select('id')
    .whereIn('id', [oldTenantId, newTenantId]);
  const tenantIdSet = new Set(
    Array.isArray(tenantRows) ? tenantRows.map((row) => String(row?.id || '').trim()).filter(Boolean) : []
  );
  const hasOldTenant = tenantIdSet.has(oldTenantId);
  const hasNewTenant = tenantIdSet.has(newTenantId);

  if (!hasOldTenant) {
    console.log(`[tenant-replace] Source tenant not found in tenants table, skipped. old_tenant=${oldTenantId}`);
    return;
  }
  if (!hasNewTenant) {
    throw new Error(
      `[tenant-replace] NEW_TENANT_ID does not exist in tenants table: ${newTenantId}. ` +
      'Create/restore target tenant first, or correct OLD_TENANT_ID/NEW_TENANT_ID values.'
    );
  }

  const isDryRun = String(process.env.TENANT_REPLACE_DRY_RUN || '').trim() === '1';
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
    throw new Error('[tenant-replace] Cannot resolve current database name');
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
    console.log('[tenant-replace] No table with tenant_id found, migration skipped.');
    return;
  }

  const selectedTables = tenantScopedTables.filter((tableName) => !globalWhitelistSet.has(tableName));

  const skippedGlobalTables = tenantScopedTables.filter((tableName) => globalWhitelistSet.has(tableName));
  if (skippedGlobalTables.length > 0) {
    console.log(`[tenant-replace] Skipped global tables: ${skippedGlobalTables.join(',')}`);
  }

  if (globalWhitelistSet.size > 0) {
    const unmatchedGlobals = [...globalWhitelistSet].filter((tableName) => !tenantScopedTables.includes(tableName));
    if (unmatchedGlobals.length > 0) {
      console.log(`[tenant-replace] Global whitelist entries not found/no tenant_id: ${unmatchedGlobals.join(',')}`);
    }
  }

  if (selectedTables.length === 0) {
    console.log('[tenant-replace] No table selected for update, migration skipped.');
    return;
  }

  let touchedTables = 0;
  for (const tableName of selectedTables) {
    assertSafeIdentifier(tableName, 'table name');

    if (!isDryRun) {
      await knex.raw(
        `UPDATE \`${tableName}\` SET \`tenant_id\` = ? WHERE \`tenant_id\` = ?`,
        [newTenantId, oldTenantId]
      );
    }
    touchedTables += 1;
  }

  const mode = isDryRun ? 'dry-run' : 'apply';
  const scope = 'all_except_global_whitelist';
  console.log(
    `[tenant-replace] mode=${mode} scope=${scope} old_tenant=${oldTenantId} new_tenant=${newTenantId} tables=${touchedTables}`
  );
};

export const down = async function down() {
  // Intentional no-op:
  // Reverse replacement may corrupt legitimate rows that already used NEW_TENANT_ID
  // before this migration. Restore from backup/snapshot if rollback is required.
};
