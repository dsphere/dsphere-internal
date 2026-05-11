/**
 * Add device and git repository fields for user source projects.
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
  if (!hasTable) return;

  const hasDeviceName = await knex.schema.hasColumn('qa_runner_local_projects', 'device_name');
  const hasGitRepo = await knex.schema.hasColumn('qa_runner_local_projects', 'git_repo');

  await knex.schema.alterTable('qa_runner_local_projects', (table) => {
    if (!hasDeviceName) {
      table.string('device_name', 255).nullable().after('cursor_cli_path');
    }
    if (!hasGitRepo) {
      table.string('git_repo', 2048).nullable().after('device_name');
    }
  });
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
  if (!hasTable) return;

  const hasGitRepo = await knex.schema.hasColumn('qa_runner_local_projects', 'git_repo');
  const hasDeviceName = await knex.schema.hasColumn('qa_runner_local_projects', 'device_name');

  await knex.schema.alterTable('qa_runner_local_projects', (table) => {
    if (hasGitRepo) {
      table.dropColumn('git_repo');
    }
    if (hasDeviceName) {
      table.dropColumn('device_name');
    }
  });
};
