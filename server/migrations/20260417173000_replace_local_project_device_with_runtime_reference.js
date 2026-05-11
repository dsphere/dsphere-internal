/**
 * Replace qa_runner_local_projects.device_name with runner_agent_id runtime reference.
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
  if (!hasTable) return;

  const hasRunnerAgentId = await knex.schema.hasColumn('qa_runner_local_projects', 'runner_agent_id');
  const hasDeviceName = await knex.schema.hasColumn('qa_runner_local_projects', 'device_name');

  if (!hasRunnerAgentId) {
    await knex.schema.alterTable('qa_runner_local_projects', (table) => {
      table.string('runner_agent_id', 36).nullable().after('cursor_cli_path');
      table.index(['runner_agent_id'], 'idx_qa_runner_local_projects_runner_agent_id');
      table
        .foreign('runner_agent_id', 'fk_qa_runner_local_projects_runner_agent')
        .references('id')
        .inTable('qa_runner_agents')
        .onDelete('SET NULL');
    });
  }

  if (hasDeviceName) {
    await knex.raw(`
      UPDATE qa_runner_local_projects lp
      LEFT JOIN qa_runner_agents ra
        ON LOWER(TRIM(ra.machine_name)) = LOWER(TRIM(lp.device_name))
      SET lp.runner_agent_id = COALESCE(lp.runner_agent_id, ra.id)
      WHERE lp.runner_agent_id IS NULL
        AND lp.device_name IS NOT NULL
        AND TRIM(lp.device_name) <> ''
    `);

    await knex.schema.alterTable('qa_runner_local_projects', (table) => {
      table.dropColumn('device_name');
    });
  }
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
  if (!hasTable) return;

  const hasDeviceName = await knex.schema.hasColumn('qa_runner_local_projects', 'device_name');
  const hasRunnerAgentId = await knex.schema.hasColumn('qa_runner_local_projects', 'runner_agent_id');
  if (!hasDeviceName) {
    await knex.schema.alterTable('qa_runner_local_projects', (table) => {
      table.string('device_name', 255).nullable().after('cursor_cli_path');
    });
  }

  if (hasRunnerAgentId) {
    await knex.schema.alterTable('qa_runner_local_projects', (table) => {
      table.dropForeign(['runner_agent_id'], 'fk_qa_runner_local_projects_runner_agent');
      table.dropIndex(['runner_agent_id'], 'idx_qa_runner_local_projects_runner_agent_id');
      table.dropColumn('runner_agent_id');
    });
  }
};
