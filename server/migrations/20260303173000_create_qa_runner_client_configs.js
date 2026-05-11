/**
 * Create qa_runner_client_configs table for per-user Technical Center runner client definitions.
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_client_configs');
    if (hasTable) return;

    await knex.schema.createTable('qa_runner_client_configs', (table) => {
        table.string('id', 36).primary();
        table.integer('user_id').notNullable();
        table.string('system_type', 64).notNullable();
        table.string('runner_file_name', 255).notNullable();
        table.string('runner_file_path', 1024).notNullable();
        table.string('runner_file_url', 2048).nullable();
        table.bigInteger('file_size_bytes').nullable();
        table.integer('updated_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['user_id'], 'idx_qa_runner_client_configs_user_id');
        table.index(['system_type'], 'idx_qa_runner_client_configs_system_type');
        table.index(['updated_at'], 'idx_qa_runner_client_configs_updated_at');
    });

    try {
        await knex.raw(`
            ALTER TABLE qa_runner_client_configs
            ADD CONSTRAINT fk_qa_runner_client_configs_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        `);
    } catch {}

    try {
        await knex.raw(`
            ALTER TABLE qa_runner_client_configs
            ADD CONSTRAINT fk_qa_runner_client_configs_updated_by
            FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
        `);
    } catch {}
}

export async function down(knex) {
    try { await knex.raw('ALTER TABLE qa_runner_client_configs DROP FOREIGN KEY fk_qa_runner_client_configs_updated_by'); } catch {}
    try { await knex.raw('ALTER TABLE qa_runner_client_configs DROP FOREIGN KEY fk_qa_runner_client_configs_user'); } catch {}

    const hasTable = await knex.schema.hasTable('qa_runner_client_configs');
    if (hasTable) {
        await knex.schema.dropTable('qa_runner_client_configs');
    }
}
