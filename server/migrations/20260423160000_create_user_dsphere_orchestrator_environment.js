/**
 * Per-tenant per-user local path preferences for the dsphere agent orchestrator
 * (replaces ad-hoc DSPHERE_* env overrides for the runner preparer on lease).
 */
export const up = async (knex) => {
  const hasTable = await knex.schema.hasTable('user_dsphere_orchestrator_environment');
  if (hasTable) return;
  await knex.schema.createTable('user_dsphere_orchestrator_environment', (t) => {
    t.increments('id').primary();
    t.integer('user_id').notNullable();
    t.string('tenant_id', 36).notNullable().defaultTo(''); // empty = NULL tenant in ao_tasks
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
};

export const down = async (knex) => {
  await knex.schema.dropTableIfExists('user_dsphere_orchestrator_environment');
};
