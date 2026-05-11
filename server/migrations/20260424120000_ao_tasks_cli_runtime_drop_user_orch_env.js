/**
 * Add ao_tasks.cli_runtime_id (selected DSphere CLI runtime for path resolution).
 * Drop user_dsphere_orchestrator_environment — paths now derive from
 * dsphere_cli_user_configs.job_folder_path via runtime os_type.
 */
export async function up(knex) {
  const hasCol = await knex.schema.hasColumn('ao_tasks', 'cli_runtime_id');
  if (!hasCol) {
    await knex.schema.alterTable('ao_tasks', (table) => {
      table.string('cli_runtime_id', 36).nullable();
      table.index(['cli_runtime_id'], 'idx_ao_tasks_cli_runtime_id');
      table
        .foreign('cli_runtime_id', 'fk_ao_tasks_cli_runtime_id')
        .references('id')
        .inTable('dsphere_cli_runtime')
        .onDelete('SET NULL');
    });
  }
  await knex.schema.dropTableIfExists('user_dsphere_orchestrator_environment');
}

export async function down(knex) {
  const hasCol = await knex.schema.hasColumn('ao_tasks', 'cli_runtime_id');
  if (hasCol) {
    await knex.schema.alterTable('ao_tasks', (table) => {
      table.dropForeign('fk_ao_tasks_cli_runtime_id');
    });
    await knex.schema.alterTable('ao_tasks', (table) => {
      table.dropIndex(['cli_runtime_id'], 'idx_ao_tasks_cli_runtime_id');
      table.dropColumn('cli_runtime_id');
    });
  }
  const hasEnv = await knex.schema.hasTable('user_dsphere_orchestrator_environment');
  if (!hasEnv) {
    await knex.schema.createTable('user_dsphere_orchestrator_environment', (t) => {
      t.increments('id').primary();
      t.integer('user_id').notNullable();
      t.string('tenant_id', 36).notNullable().defaultTo('');
      t.string('workspace_root_dir', 1024).nullable();
      t.string('knowledge_root_dir', 1024).nullable();
      t.string('skill_cache_root_dir', 1024).nullable();
      t.string('skill_market_repo', 1024).nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      t.unique(['user_id', 'tenant_id'], 'uq_usr_orch_env_user_tenant');
      t.index(['user_id'], 'idx_usr_orch_env_user_id');
      t.foreign('user_id', 'fk_usr_orch_env_user_id').references('id').inTable('users').onDelete('CASCADE');
    });
  }
}
