/**
 * Migration: Add confirmation fields to runner_web_cli_relay_jobs
 *
 * Enables interactive user confirmations during web relay executions.
 * The CLI can pause and await user confirmation via the web interface.
 */
export const up = function(knex) {
    return knex.schema.alterTable('runner_web_cli_relay_jobs', (table) => {
        table.string('confirmation_status', 32).nullable().defaultTo(null);
        table.text('confirmation_prompt', 'mediumtext').nullable();
        table.json('confirmation_context').nullable();
        table.text('confirmation_response').nullable();
        table.timestamp('confirmation_responded_at').nullable();
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('runner_web_cli_relay_jobs', (table) => {
        table.dropColumn('confirmation_status');
        table.dropColumn('confirmation_prompt');
        table.dropColumn('confirmation_context');
        table.dropColumn('confirmation_response');
        table.dropColumn('confirmation_responded_at');
    });
};
