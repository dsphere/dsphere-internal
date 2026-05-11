/**
 * Add per-user desktop runner configuration.
 * Stores local job folder path and user role for runner jobs.
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_user_configs');
    if (hasTable) return;

    await knex.schema.createTable('qa_runner_user_configs', (table) => {
        table.string('id', 36).primary();
        table.integer('user_id').notNullable();
        table.string('job_folder_path', 1024).notNullable();
        table.string('user_role', 64).notNullable().defaultTo('developer');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.unique(['user_id'], { indexName: 'uq_qa_runner_user_configs_user_id' });
        table.index(['user_role'], 'idx_qa_runner_user_configs_user_role');
        table.index(['updated_at'], 'idx_qa_runner_user_configs_updated_at');
    });

    try {
        await knex.raw(`
            ALTER TABLE qa_runner_user_configs
            ADD CONSTRAINT fk_qa_runner_user_configs_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        `);
    } catch {
        // Ignore if constraint already exists.
    }
}

export async function down(knex) {
    try {
        await knex.raw('ALTER TABLE qa_runner_user_configs DROP FOREIGN KEY fk_qa_runner_user_configs_user');
    } catch {
        // Ignore missing constraint.
    }

    const hasTable = await knex.schema.hasTable('qa_runner_user_configs');
    if (hasTable) {
        await knex.schema.dropTable('qa_runner_user_configs');
    }
}
