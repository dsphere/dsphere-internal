/**
 * Queue from web app AI chat (CLI mode) to local `dsphere start` runner:
 * runner leases rows and executes `dsphere message --message ...` on the desktop.
 */
export async function up(knex) {
    const has = await knex.schema.hasTable('runner_web_cli_relay_jobs');
    if (has) return;
    await knex.schema.createTable('runner_web_cli_relay_jobs', (table) => {
        table.string('id', 36).primary();
        table.integer('user_id').notNullable();
        table.string('client_request_id', 64).notNullable();
        table.specificType('message_text', 'MEDIUMTEXT').notNullable();
        table.string('status', 32).notNullable().defaultTo('queued');
        table.string('runner_agent_id', 128).nullable();
        table.integer('exit_code').nullable();
        table.specificType('result_stdout', 'MEDIUMTEXT').nullable();
        table.specificType('result_stderr', 'MEDIUMTEXT').nullable();
        table.text('error_message').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.unique(['user_id', 'client_request_id'], 'uq_runner_web_cli_relay_client');
        table.index(['user_id', 'status', 'created_at'], 'idx_runner_web_cli_relay_lease');
    });
    try {
        await knex.raw(`
            ALTER TABLE runner_web_cli_relay_jobs
            ADD CONSTRAINT fk_runner_web_cli_relay_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        `);
    } catch {
        /* FK may already exist */
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('runner_web_cli_relay_jobs');
}
