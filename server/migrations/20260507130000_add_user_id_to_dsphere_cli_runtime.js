/**
 * Add dsphere_cli_runtime.user_id so runtime ownership is tracked directly
 * on runtime heartbeat rows (instead of inferring from user config tables).
 */

export const up = async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('dsphere_cli_runtime', 'user_id');
  if (!hasColumn) {
    await knex.schema.alterTable('dsphere_cli_runtime', (table) => {
      table.integer('user_id').nullable();
      table.index(['user_id'], 'idx_dsphere_cli_runtime_user_id');
    });
  }

  // Best-effort backfill from local_source_projects owner rows.
  await knex.raw(`
    UPDATE dsphere_cli_runtime r
    JOIN (
      SELECT lsp.runner_agent_id AS runtime_id, MAX(lsp.user_id) AS user_id
      FROM local_source_projects lsp
      WHERE lsp.runner_agent_id IS NOT NULL
      GROUP BY lsp.runner_agent_id
    ) src ON src.runtime_id = r.id
    SET r.user_id = src.user_id
    WHERE r.user_id IS NULL
  `);
};

export const down = async function down(knex) {
  const hasColumn = await knex.schema.hasColumn('dsphere_cli_runtime', 'user_id');
  if (!hasColumn) return;
  await knex.schema.alterTable('dsphere_cli_runtime', (table) => {
    table.dropIndex(['user_id'], 'idx_dsphere_cli_runtime_user_id');
    table.dropColumn('user_id');
  });
};
