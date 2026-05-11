/**
 * Create agentic_workspaces, agentic_workspace_tasks, and agentic_workspace_executions tables.
 * - agentic_workspaces: workspace definitions linked to CLI runtimes and product lines.
 * - agentic_workspace_tasks: task definitions (general or linked to an RD task).
 * - agentic_workspace_executions: each actual run of a task via the CLI relay.
 */
export const up = async function (knex) {
    const hasWorkspaces = await knex.schema.hasTable('agentic_workspaces');
    if (!hasWorkspaces) {
        await knex.schema.createTable('agentic_workspaces', (table) => {
            table.string('id', 36).primary();
            table.integer('user_id').notNullable().index('idx_agentic_workspaces_user_id');
            table.string('name', 255).notNullable();
            table.string('product_line_id', 36).nullable();
            table.string('runner_agent_id', 128).nullable();
            table.string('code_agent_id', 128).nullable();
            table.text('description').nullable();
            table.string('status', 32).notNullable().defaultTo('active');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['user_id', 'status'], 'idx_agentic_workspaces_user_status');
        });
    }

    const hasTasks = await knex.schema.hasTable('agentic_workspace_tasks');
    if (!hasTasks) {
        await knex.schema.createTable('agentic_workspace_tasks', (table) => {
            table.string('id', 36).primary();
            table.string('workspace_id', 36).notNullable();
            table.integer('user_id').notNullable();
            table.string('task_type', 32).notNullable().defaultTo('general');
            table.string('rd_task_id', 36).nullable();
            table.string('title', 255).notNullable();
            table.text('instruction').nullable();
            table.string('status', 32).notNullable().defaultTo('active');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table
                .foreign('workspace_id', 'agentic_workspace_tasks_workspace_fk')
                .references('id')
                .inTable('agentic_workspaces')
                .onDelete('CASCADE');
            table.index(['workspace_id', 'status'], 'idx_agentic_workspace_tasks_ws_status');
        });
    }

    const hasExecutions = await knex.schema.hasTable('agentic_workspace_executions');
    if (!hasExecutions) {
        await knex.schema.createTable('agentic_workspace_executions', (table) => {
            table.string('id', 36).primary();
            table.string('workspace_id', 36).notNullable();
            table.string('task_id', 36).nullable();
            table.integer('user_id').notNullable();
            table.string('relay_job_id', 36).nullable();
            table.string('client_request_id', 64).nullable();
            table.string('status', 32).notNullable().defaultTo('pending');
            table.mediumtext('running_log').nullable();
            table.text('error_message').nullable();
            table.text('notes').nullable();
            table.timestamp('started_at').nullable();
            table.timestamp('completed_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table
                .foreign('workspace_id', 'agentic_workspace_executions_workspace_fk')
                .references('id')
                .inTable('agentic_workspaces')
                .onDelete('CASCADE');
            table
                .foreign('task_id', 'agentic_workspace_executions_task_fk')
                .references('id')
                .inTable('agentic_workspace_tasks')
                .onDelete('SET NULL');
            table.index(['workspace_id', 'status'], 'idx_agentic_workspace_executions_ws_status');
            table.index(['task_id'], 'idx_agentic_workspace_executions_task_id');
            table.index(['workspace_id', 'created_at'], 'idx_agentic_workspace_executions_ws_created');
        });
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('agentic_workspace_executions');
    await knex.schema.dropTableIfExists('agentic_workspace_tasks');
    await knex.schema.dropTableIfExists('agentic_workspaces');
};
