// Add runtime/daemon fields to vibe_code_agents for the Code Agent detail drawer.
export const up = function (knex) {
  return knex.schema.alterTable('vibe_code_agents', (table) => {
    table.string('runtime_mode', 32).notNullable().defaultTo('local').after('agent_cli_path');
    table.string('status', 32).notNullable().defaultTo('offline').after('runtime_mode');
    table.timestamp('last_seen_at').nullable().defaultTo(null).after('status');
    table.string('device_name', 255).notNullable().defaultTo('').after('last_seen_at');
    table.string('device_version', 128).notNullable().defaultTo('').after('device_name');
    table.string('daemon_id', 255).notNullable().defaultTo('').after('device_version');
    table.string('cli_version', 64).notNullable().defaultTo('').after('daemon_id');
    table.string('cli_version_latest', 64).notNullable().defaultTo('').after('cli_version');
    table.text('metadata_json').nullable().defaultTo(null).after('cli_version_latest');
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('vibe_code_agents', (table) => {
    table.dropColumn('runtime_mode');
    table.dropColumn('status');
    table.dropColumn('last_seen_at');
    table.dropColumn('device_name');
    table.dropColumn('device_version');
    table.dropColumn('daemon_id');
    table.dropColumn('cli_version');
    table.dropColumn('cli_version_latest');
    table.dropColumn('metadata_json');
  });
};
