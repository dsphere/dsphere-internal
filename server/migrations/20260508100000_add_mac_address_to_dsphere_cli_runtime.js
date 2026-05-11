/**
 * Add dsphere_cli_runtime.mac_address and enforce per-tenant uniqueness.
 * This prevents duplicate runtime rows for the same physical device.
 */

const TABLE = 'dsphere_cli_runtime';
const COLUMN = 'mac_address';
const UNIQUE_INDEX = 'uq_dsphere_cli_runtime_tenant_mac_address';

const hasIndex = async (knex, tableName, indexName) => {
  const [rows] = await knex.raw('SHOW INDEX FROM ?? WHERE Key_name = ?', [tableName, indexName]);
  return Array.isArray(rows) && rows.length > 0;
};

export const up = async function up(knex) {
  const hasLocalSourceProjects = await knex.schema.hasTable('local_source_projects');
  const hasAoTasks = await knex.schema.hasTable('ao_tasks');
  const hasColumn = await knex.schema.hasColumn(TABLE, COLUMN);
  if (!hasColumn) {
    await knex.schema.alterTable(TABLE, (table) => {
      table.string(COLUMN, 64).nullable();
      table.index([COLUMN], 'idx_dsphere_cli_runtime_mac_address');
    });
  }

  // Normalize existing values to lowercase without separators for stable dedupe.
  await knex.raw(`
    UPDATE dsphere_cli_runtime
       SET mac_address = LOWER(TRIM(mac_address))
     WHERE mac_address IS NOT NULL
       AND TRIM(mac_address) <> ''
  `);

  // Best effort dedupe before unique index creation: keep latest row per (tenant_id, mac_address).
  const [dupeGroups] = await knex.raw(`
    SELECT tenant_id, mac_address, COUNT(*) AS cnt
      FROM dsphere_cli_runtime
     WHERE mac_address IS NOT NULL
       AND TRIM(mac_address) <> ''
     GROUP BY tenant_id, mac_address
    HAVING COUNT(*) > 1
  `);
  for (const group of dupeGroups || []) {
    const [rows] = await knex.raw(
      `
      SELECT id
        FROM dsphere_cli_runtime
       WHERE tenant_id <=> ?
         AND mac_address = ?
       ORDER BY updated_at DESC, created_at DESC, id DESC
      `,
      [group.tenant_id ?? null, group.mac_address]
    );
    if (!Array.isArray(rows) || rows.length <= 1) continue;
    const keepId = rows[0].id;
    const dropIds = rows.slice(1).map((r) => r.id).filter(Boolean);
    if (!dropIds.length) continue;
    if (hasLocalSourceProjects) {
      await knex('local_source_projects').whereIn('runner_agent_id', dropIds).update({ runner_agent_id: keepId });
    }
    if (hasAoTasks) {
      await knex('ao_tasks').whereIn('cli_runtime_id', dropIds).update({ cli_runtime_id: keepId });
    }
    await knex(TABLE).whereIn('id', dropIds).delete();
  }

  const uniqueExists = await hasIndex(knex, TABLE, UNIQUE_INDEX);
  if (!uniqueExists) {
    await knex.schema.alterTable(TABLE, (table) => {
      table.unique(['tenant_id', COLUMN], UNIQUE_INDEX);
    });
  }
};

export const down = async function down(knex) {
  const uniqueExists = await hasIndex(knex, TABLE, UNIQUE_INDEX);
  if (uniqueExists) {
    await knex.schema.alterTable(TABLE, (table) => {
      table.dropUnique(['tenant_id', COLUMN], UNIQUE_INDEX);
    });
  }

  const hasColumn = await knex.schema.hasColumn(TABLE, COLUMN);
  if (!hasColumn) return;
  await knex.schema.alterTable(TABLE, (table) => {
    table.dropIndex([COLUMN], 'idx_dsphere_cli_runtime_mac_address');
    table.dropColumn(COLUMN);
  });
};
