/**
 * P1 统一审批内核表：instances / tasks / actions / domain_bindings
 * 与 document-prd/modules/approval/technical-design.md §4.1 对齐。
 *
 * 若 `approval_instances` 已存在（手工建表、从 init_v5 导入或重复执行），则整段 `up` 跳过，避免
 * "Table 'approval_instances' already exists"。结构差异请用后续迁移或手工对齐。
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    if (await knex.schema.hasTable('approval_instances')) {
        return;
    }

    await knex.schema.createTable('approval_instances', (table) => {
        table.string('id', 36).primary();
        table.string('domain_type', 64).notNullable();
        table.string('domain_id', 128).notNullable();
        table.string('title', 512).nullable();
        table.integer('applicant_user_id').notNullable();
        table
            .enu('status', ['RUNNING', 'APPROVED', 'REJECTED', 'CANCELLED'])
            .notNullable()
            .defaultTo('RUNNING');
        table.integer('current_step_no').unsigned().notNullable().defaultTo(0);
        table.datetime('created_at').defaultTo(knex.fn.now());
        table.datetime('updated_at').defaultTo(knex.fn.now());

        table.unique(['domain_type', 'domain_id'], 'uq_approval_instances_domain');
        table.index(['domain_type', 'status'], 'idx_approval_instances_domain_status');
        table.index(['applicant_user_id'], 'idx_approval_instances_applicant');
        table.foreign('applicant_user_id').references('id').inTable('users').onDelete('RESTRICT');
    });

    await knex.schema.createTable('approval_tasks', (table) => {
        table.string('id', 36).primary();
        table.string('instance_id', 36).notNullable();
        table.integer('step_no').unsigned().notNullable();
        table.string('step_key', 64).notNullable();
        table.integer('assignee_user_id').nullable();
        table.string('assignee_role', 128).nullable();
        table
            .enu('status', ['PENDING', 'APPROVED', 'REJECTED', 'SKIPPED', 'WITHDRAWN'])
            .notNullable()
            .defaultTo('PENDING');
        table.datetime('due_at').nullable();
        table.datetime('created_at').defaultTo(knex.fn.now());
        table.datetime('updated_at').defaultTo(knex.fn.now());

        table.foreign('instance_id').references('id').inTable('approval_instances').onDelete('CASCADE');
        table.foreign('assignee_user_id').references('id').inTable('users').onDelete('SET NULL');
        table.index(['instance_id'], 'idx_approval_tasks_instance');
        table.index(['status', 'assignee_user_id', 'assignee_role', 'created_at'], 'idx_approval_tasks_inbox');
    });

    await knex.schema.createTable('approval_task_actions', (table) => {
        table.string('id', 36).primary();
        table.string('task_id', 36).notNullable();
        table.string('action_key', 32).notNullable();
        table.integer('actor_user_id').notNullable();
        table.text('comment').nullable();
        table.json('payload_json').nullable();
        table.string('idempotency_key', 128).nullable();
        table.datetime('created_at').defaultTo(knex.fn.now());

        table.foreign('task_id').references('id').inTable('approval_tasks').onDelete('CASCADE');
        table.foreign('actor_user_id').references('id').inTable('users').onDelete('RESTRICT');
        table.unique(['task_id', 'idempotency_key'], 'uq_approval_task_actions_idempotent');
        table.index(['task_id', 'created_at'], 'idx_approval_task_actions_task_time');
    });

    await knex.schema.createTable('approval_domain_bindings', (table) => {
        table.string('id', 36).primary();
        table.string('domain_type', 64).notNullable();
        table.string('domain_status_pending', 64).nullable();
        table.string('domain_status_approved', 64).nullable();
        table.string('domain_status_rejected', 64).nullable();
        table.string('finalize_hook', 128).nullable();
        table.datetime('created_at').defaultTo(knex.fn.now());
        table.datetime('updated_at').defaultTo(knex.fn.now());

        table.unique(['domain_type'], 'uq_approval_domain_bindings_type');
    });
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('approval_domain_bindings');
    await knex.schema.dropTableIfExists('approval_task_actions');
    await knex.schema.dropTableIfExists('approval_tasks');
    await knex.schema.dropTableIfExists('approval_instances');
}
