/**
 * Rename runner-related tables to DSphere CLI naming.
 */
export const up = async function up(knex) {
  if (await knex.schema.hasTable('qa_runner_agents') && !(await knex.schema.hasTable('dsphere_cli_runtime'))) {
    await knex.schema.renameTable('qa_runner_agents', 'dsphere_cli_runtime');
  }

  if (await knex.schema.hasTable('qa_runner_user_configs') && !(await knex.schema.hasTable('dsphere_cli_user_configs'))) {
    await knex.schema.renameTable('qa_runner_user_configs', 'dsphere_cli_user_configs');
  }

  if (await knex.schema.hasTable('qa_runner_local_projects') && !(await knex.schema.hasTable('local_source_projects'))) {
    await knex.schema.renameTable('qa_runner_local_projects', 'local_source_projects');
  }

  if (await knex.schema.hasTable('qa_runner_client_configs') && !(await knex.schema.hasTable('dsphere_cli_client_configs'))) {
    await knex.schema.renameTable('qa_runner_client_configs', 'dsphere_cli_client_configs');
  }

  if (await knex.schema.hasTable('qa_runner_browser_extension_configs') && !(await knex.schema.hasTable('dsphere_browser_extension_configs'))) {
    await knex.schema.renameTable('qa_runner_browser_extension_configs', 'dsphere_browser_extension_configs');
  }
};

export const down = async function down(knex) {
  if (await knex.schema.hasTable('dsphere_browser_extension_configs') && !(await knex.schema.hasTable('qa_runner_browser_extension_configs'))) {
    await knex.schema.renameTable('dsphere_browser_extension_configs', 'qa_runner_browser_extension_configs');
  }

  if (await knex.schema.hasTable('dsphere_cli_client_configs') && !(await knex.schema.hasTable('qa_runner_client_configs'))) {
    await knex.schema.renameTable('dsphere_cli_client_configs', 'qa_runner_client_configs');
  }

  if (await knex.schema.hasTable('local_source_projects') && !(await knex.schema.hasTable('qa_runner_local_projects'))) {
    await knex.schema.renameTable('local_source_projects', 'qa_runner_local_projects');
  }

  if (await knex.schema.hasTable('dsphere_cli_user_configs') && !(await knex.schema.hasTable('qa_runner_user_configs'))) {
    await knex.schema.renameTable('dsphere_cli_user_configs', 'qa_runner_user_configs');
  }

  if (await knex.schema.hasTable('dsphere_cli_runtime') && !(await knex.schema.hasTable('qa_runner_agents'))) {
    await knex.schema.renameTable('dsphere_cli_runtime', 'qa_runner_agents');
  }
};
