/**
 * operation_platform_admin_audit_log — platform admin API / page activity audit
 * operation_platform_action_confirm_codes — email OTP for DELETE and plan PUT
 */

export const up = async function up(knex) {
    const hasAudit = await knex.schema.hasTable('operation_platform_admin_audit_log');
    if (!hasAudit) {
        await knex.schema.createTable('operation_platform_admin_audit_log', (t) => {
            t.increments('id').unsigned().primary();
            t.integer('op_user_id')
                .unsigned()
                .nullable()
                .references('id')
                .inTable('operation_platform_users')
                .onDelete('SET NULL');
            t.string('actor_display_name', 255).nullable();
            t.string('source', 16).notNullable().defaultTo('http');
            t.string('action_label', 160).nullable();
            t.string('summary', 512).nullable();
            t.string('http_method', 8).nullable();
            t.string('path', 512).notNullable();
            t.text('query_string', 'longtext').nullable();
            t.specificType('status_code', 'smallint unsigned').nullable();
            t.integer('duration_ms').unsigned().nullable();
            t.string('ip', 45).nullable();
            t.string('user_agent', 512).nullable();
            t.string('request_id', 64).nullable();
            t.text('details_json', 'longtext').nullable();
            // knex.fn.now() => CURRENT_TIMESTAMP without (3) — invalid default for datetime(3) on MySQL
            t.dateTime('created_at', { precision: 3 })
                .notNullable()
                .defaultTo(knex.raw('CURRENT_TIMESTAMP(3)'));
        });
        await knex.schema.alterTable('operation_platform_admin_audit_log', (t) => {
            t.index(['created_at'], 'idx_op_admin_audit_created_at');
            t.index(['op_user_id', 'created_at'], 'idx_op_admin_audit_op_user_created');
        });
    }

    const hasCodes = await knex.schema.hasTable('operation_platform_action_confirm_codes');
    if (!hasCodes) {
        await knex.schema.createTable('operation_platform_action_confirm_codes', (t) => {
            t.increments('id').unsigned().primary();
            t.integer('op_user_id')
                .unsigned()
                .notNullable()
                .references('id')
                .inTable('operation_platform_users')
                .onDelete('CASCADE');
            t.string('action_kind', 20).notNullable();
            t.string('target_type', 32).notNullable();
            t.string('target_id', 128).notNullable();
            t.string('code', 12).notNullable();
            t.integer('remaining_uses').unsigned().notNullable().defaultTo(1);
            t.dateTime('expires_at', { precision: 3 }).notNullable();
            t.dateTime('created_at', { precision: 3 })
                .notNullable()
                .defaultTo(knex.raw('CURRENT_TIMESTAMP(3)'));
        });
        await knex.schema.alterTable('operation_platform_action_confirm_codes', (t) => {
            t.index(['op_user_id', 'action_kind', 'target_type', 'target_id'], 'idx_op_action_confirm_lookup');
        });
    }
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('operation_platform_action_confirm_codes');
    await knex.schema.dropTableIfExists('operation_platform_admin_audit_log');
};
