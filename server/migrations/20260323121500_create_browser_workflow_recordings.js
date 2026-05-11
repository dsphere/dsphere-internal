/**
 * Browser extension workflow recordings: one row per completed session plus ordered steps (URL, description, screenshot OSS key).
 */
export async function up(knex) {
    const hasParent = await knex.schema.hasTable('browser_workflow_recordings');
    if (hasParent) return;

    await knex.schema.createTable('browser_workflow_recordings', (table) => {
        table.string('id', 36).primary();
        table.integer('user_id').notNullable();
        table.string('workspace_id', 255).nullable();
        table.string('extension_session_id', 64).nullable();
        table.text('task_description').notNullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['user_id'], 'idx_browser_workflow_recordings_user_id');
        table.index(['created_at'], 'idx_browser_workflow_recordings_created_at');
    });

    await knex.schema.createTable('browser_workflow_steps', (table) => {
        table.bigIncrements('id').primary();
        table.string('recording_id', 36).notNullable();
        table.integer('step_order').notNullable();
        table.text('page_url').notNullable();
        table.text('step_description').notNullable();
        table.string('screenshot_oss_key', 1024).nullable();
        table.json('payload_json').nullable();
        table.timestamp('recorded_at').nullable();

        table.index(['recording_id', 'step_order'], 'idx_browser_workflow_steps_recording_order');
    });

    try {
        await knex.raw(`
            ALTER TABLE browser_workflow_recordings
            ADD CONSTRAINT fk_browser_workflow_recordings_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        `);
    } catch {}

    try {
        await knex.raw(`
            ALTER TABLE browser_workflow_steps
            ADD CONSTRAINT fk_browser_workflow_steps_recording
            FOREIGN KEY (recording_id) REFERENCES browser_workflow_recordings(id) ON DELETE CASCADE
        `);
    } catch {}
}

export async function down(knex) {
    try {
        await knex.raw('ALTER TABLE browser_workflow_steps DROP FOREIGN KEY fk_browser_workflow_steps_recording');
    } catch {}
    try {
        await knex.raw('ALTER TABLE browser_workflow_recordings DROP FOREIGN KEY fk_browser_workflow_recordings_user');
    } catch {}

    const hasSteps = await knex.schema.hasTable('browser_workflow_steps');
    if (hasSteps) {
        await knex.schema.dropTable('browser_workflow_steps');
    }
    const hasParent = await knex.schema.hasTable('browser_workflow_recordings');
    if (hasParent) {
        await knex.schema.dropTable('browser_workflow_recordings');
    }
}
