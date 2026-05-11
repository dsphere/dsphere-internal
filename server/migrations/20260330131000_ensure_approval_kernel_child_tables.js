/**
 * 若库中仅有 `approval_instances`（例如手工建表、从部分 SQL 导入），迁移 `20260329183000` 会整段跳过，
 * 导致缺少 `approval_tasks` / `approval_task_actions` / `approval_domain_bindings`，Prisma 报 P2021。
 *
 * 本迁移在 `approval_instances` 已存在的前提下，按表逐个 `hasTable` 补建缺失子表，结构与
 * `20260329183000_create_approval_kernel_tables.js` 及 `init_v5.sql` 一致。
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    const hasInstances = await knex.schema.hasTable('approval_instances');
    if (!hasInstances) {
        return;
    }

    if (!(await knex.schema.hasTable('approval_tasks'))) {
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
    }

    if (!(await knex.schema.hasTable('approval_task_actions'))) {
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
    }

    if (!(await knex.schema.hasTable('approval_domain_bindings'))) {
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
}

/**
 * 无法区分「本迁移新建」与「原本就有」的表，回滚不删表，避免误删生产数据。
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(_knex) {
    // no-op
}
