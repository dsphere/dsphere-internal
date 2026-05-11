/**
 * Add user_id to orchestrator runtime tables for strict tenant/user lineage:
 *   - ao_runs
 *   - ao_task_messages
 *   - ao_artifacts
 *
 * Backfill source is ao_tasks.user_id via task_id join.
 */

export const up = async function up(knex) {
  const hasRunsUserId = await knex.schema.hasColumn('ao_runs', 'user_id');
  if (!hasRunsUserId) {
    await knex.schema.alterTable('ao_runs', (table) => {
      table.bigInteger('user_id').unsigned().nullable();
    });
  }

  const hasMessagesUserId = await knex.schema.hasColumn('ao_task_messages', 'user_id');
  if (!hasMessagesUserId) {
    await knex.schema.alterTable('ao_task_messages', (table) => {
      table.bigInteger('user_id').unsigned().nullable();
    });
  }

  const hasArtifactsUserId = await knex.schema.hasColumn('ao_artifacts', 'user_id');
  if (!hasArtifactsUserId) {
    await knex.schema.alterTable('ao_artifacts', (table) => {
      table.bigInteger('user_id').unsigned().nullable();
    });
  }

  await knex.raw(`
    UPDATE ao_runs r
    INNER JOIN ao_tasks t ON t.id = r.task_id
    SET r.user_id = t.user_id
    WHERE r.user_id IS NULL
  `);
  await knex.raw(`
    UPDATE ao_task_messages m
    INNER JOIN ao_tasks t ON t.id = m.task_id
    SET m.user_id = t.user_id
    WHERE m.user_id IS NULL
  `);
  await knex.raw(`
    UPDATE ao_artifacts a
    INNER JOIN ao_tasks t ON t.id = a.task_id
    SET a.user_id = t.user_id
    WHERE a.user_id IS NULL
  `);

  await knex.schema.alterTable('ao_runs', (table) => {
    table.bigInteger('user_id').unsigned().notNullable().alter();
    table.index(['user_id'], 'idx_ao_runs_user_id');
  });
  await knex.schema.alterTable('ao_task_messages', (table) => {
    table.bigInteger('user_id').unsigned().notNullable().alter();
    table.index(['user_id'], 'idx_ao_task_messages_user_id');
  });
  await knex.schema.alterTable('ao_artifacts', (table) => {
    table.bigInteger('user_id').unsigned().notNullable().alter();
    table.index(['user_id'], 'idx_ao_artifacts_user_id');
  });
};

export const down = async function down(knex) {
  const hasRunsUserId = await knex.schema.hasColumn('ao_runs', 'user_id');
  if (hasRunsUserId) {
    await knex.schema.alterTable('ao_runs', (table) => {
      table.dropIndex(['user_id'], 'idx_ao_runs_user_id');
      table.dropColumn('user_id');
    });
  }

  const hasMessagesUserId = await knex.schema.hasColumn('ao_task_messages', 'user_id');
  if (hasMessagesUserId) {
    await knex.schema.alterTable('ao_task_messages', (table) => {
      table.dropIndex(['user_id'], 'idx_ao_task_messages_user_id');
      table.dropColumn('user_id');
    });
  }

  const hasArtifactsUserId = await knex.schema.hasColumn('ao_artifacts', 'user_id');
  if (hasArtifactsUserId) {
    await knex.schema.alterTable('ao_artifacts', (table) => {
      table.dropIndex(['user_id'], 'idx_ao_artifacts_user_id');
      table.dropColumn('user_id');
    });
  }
};
