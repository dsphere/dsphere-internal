// server/migrations/20260418140001_create_ao_tasks.js
export function up(knex) {
    return knex.schema.createTable('ao_tasks', (t) => {
        t.string('id', 36).primary();
        t.string('tenant_id', 36).nullable();           // V3.1: multi-tenant scope (NULL = no tenant context)
        t.string('workflow_instance_id', 36).nullable();
        t.string('parent_task_id', 36).nullable();
        t.bigInteger('user_id').unsigned().notNullable();
        t.string('task_type', 64).notNullable();
        t.string('title', 256).notNullable();
        t.json('spec_json').notNullable();
        t.enum('status', [
            'pending', 'preparing', 'agent_running',
            'agent_exited', 'archived', 'cancelled', 'failed'
        ]).defaultTo('pending');
        t.string('current_run_id', 36).nullable();
        t.string('workspace_path', 512).nullable();
        t.enum('interaction_mode', ['web', 'terminal']).defaultTo('web');
        t.enum('runner_location', ['local', 'remote_ssh', 'managed_container']).defaultTo('local');
        t.string('runner_ref', 256).defaultTo('local');
        t.json('workspace_spec_json').nullable();
        t.string('environment_ref', 64).nullable();
        t.timestamps(true, true);
        t.index(['tenant_id'], 'idx_ao_tasks_tenant_id');   // V3.1
        t.index(['status', 'created_at']);
        t.index(['user_id', 'task_type']);
        t.index('parent_task_id');
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('ao_tasks');
}
