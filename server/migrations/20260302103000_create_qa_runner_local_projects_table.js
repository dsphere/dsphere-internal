/**
 * Create qa_runner_local_projects table for DB-backed desktop runner local projects.
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
    if (hasTable) return;

    await knex.schema.createTable('qa_runner_local_projects', (table) => {
        table.string('id', 36).primary();
        table.integer('user_id').notNullable();
        table.string('product_line', 255).nullable();
        table.string('project_name', 255).notNullable();
        table.string('project_path', 1024).notNullable();
        table.string('system_type', 32).notNullable().defaultTo('windows');
        table.string('user_name', 255).notNullable();
        table.integer('created_by').nullable();
        table.integer('updated_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['user_id'], 'idx_qa_runner_local_projects_user_id');
        table.index(['system_type'], 'idx_qa_runner_local_projects_system_type');
        table.index(['updated_at'], 'idx_qa_runner_local_projects_updated_at');
    });

    try {
        await knex.raw(`
            ALTER TABLE qa_runner_local_projects
            ADD CONSTRAINT fk_qa_runner_local_projects_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        `);
    } catch {}
    try {
        await knex.raw(`
            ALTER TABLE qa_runner_local_projects
            ADD CONSTRAINT fk_qa_runner_local_projects_created_by
            FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
        `);
    } catch {}
    try {
        await knex.raw(`
            ALTER TABLE qa_runner_local_projects
            ADD CONSTRAINT fk_qa_runner_local_projects_updated_by
            FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
        `);
    } catch {}
}

export async function down(knex) {
    try { await knex.raw('ALTER TABLE qa_runner_local_projects DROP FOREIGN KEY fk_qa_runner_local_projects_updated_by'); } catch {}
    try { await knex.raw('ALTER TABLE qa_runner_local_projects DROP FOREIGN KEY fk_qa_runner_local_projects_created_by'); } catch {}
    try { await knex.raw('ALTER TABLE qa_runner_local_projects DROP FOREIGN KEY fk_qa_runner_local_projects_user'); } catch {}

    const hasTable = await knex.schema.hasTable('qa_runner_local_projects');
    if (hasTable) {
        await knex.schema.dropTable('qa_runner_local_projects');
    }
}
