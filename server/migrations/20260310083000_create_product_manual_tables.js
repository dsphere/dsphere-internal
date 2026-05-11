/**
 * Create product manual documents and async generation jobs.
 * This provides product-line scoped manual storage and queue processing.
 */
export const up = async function (knex) {
    const hasDocuments = await knex.schema.hasTable('product_manual_documents');
    if (!hasDocuments) {
        await knex.schema.createTable('product_manual_documents', (table) => {
            table.string('id', 36).primary();
            table.string('product_line_id', 36).notNullable();
            table.string('product_line_name', 255).notNullable();
            table.string('title', 255).notNullable();
            table.text('manual_markdown', 'longtext').nullable();
            table.json('manual_context_json').nullable();
            table.string('status', 32).notNullable().defaultTo('draft');
            table.integer('version').notNullable().defaultTo(1);
            table.string('source_project_name', 255).nullable();
            table.string('source_project_path', 1024).nullable();
            table.integer('generated_by').nullable();
            table.string('generated_by_name', 255).nullable();
            table.timestamp('generated_at').nullable();
            table.timestamp('approved_at').nullable();
            table.integer('approved_by').nullable();
            table.string('approved_by_name', 255).nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['product_line_id'], 'idx_product_manual_documents_product_line_id');
            table.index(['status'], 'idx_product_manual_documents_status');
            table.index(['updated_at'], 'idx_product_manual_documents_updated_at');
        });
    }

    const hasJobs = await knex.schema.hasTable('product_manual_jobs');
    if (!hasJobs) {
        await knex.schema.createTable('product_manual_jobs', (table) => {
            table.string('id', 36).primary();
            table.string('product_line_id', 36).notNullable();
            table.string('product_line_name', 255).notNullable();
            table.string('project_name', 255).nullable();
            table.string('project_path', 1024).nullable();
            table.string('status', 32).notNullable().defaultTo('queued');
            table.string('mode', 32).notNullable().defaultTo('queue');
            table.integer('triggered_by').nullable();
            table.string('triggered_by_name', 255).nullable();
            table.string('runner_agent_id', 36).nullable();
            table.string('runner_machine_name', 255).nullable();
            table.integer('progress_percent').notNullable().defaultTo(0);
            table.text('message').nullable();
            table.string('manual_id', 36).nullable();
            table.string('result_markdown_path', 1024).nullable();
            table.string('result_context_path', 1024).nullable();
            table.integer('cursor_pid').nullable();
            table.string('cursor_command', 2048).nullable();
            table.timestamp('started_at').nullable();
            table.timestamp('finished_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['status'], 'idx_product_manual_jobs_status');
            table.index(['product_line_id'], 'idx_product_manual_jobs_product_line_id');
            table.index(['created_at'], 'idx_product_manual_jobs_created_at');
            table.index(['updated_at'], 'idx_product_manual_jobs_updated_at');
        });
    }
};

export const down = async function (knex) {
    const hasJobs = await knex.schema.hasTable('product_manual_jobs');
    if (hasJobs) {
        await knex.schema.dropTable('product_manual_jobs');
    }
    const hasDocuments = await knex.schema.hasTable('product_manual_documents');
    if (hasDocuments) {
        await knex.schema.dropTable('product_manual_documents');
    }
};
