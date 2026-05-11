/**
 * Create LLM Gateway tables for DLP policies, request logs, and DLP detection logs.
 * These tables support the centralized LLM Gateway module with tenant isolation.
 */

export async function up(knex) {
    if (!(await knex.schema.hasTable('llm_gateway_policies'))) {
        await knex.schema.createTable('llm_gateway_policies', (table) => {
            table.increments('id').primary();
            table.string('tenant_id', 36).notNullable();
            table.string('name', 100).notNullable();
            table.string('type', 50).notNullable();
            table.json('config').notNullable();
            table.integer('priority').defaultTo(0);
            table.boolean('enabled').defaultTo(true);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_llm_gateway_policies_tenant_id');
            table.index(['tenant_id', 'enabled'], 'idx_llm_gateway_policies_tenant_enabled');
            table.index(['type'], 'idx_llm_gateway_policies_type');

            table.foreign('tenant_id')
                .references('id')
                .inTable('tenants')
                .onDelete('CASCADE');
        });
    }

    if (!(await knex.schema.hasTable('llm_gateway_requests'))) {
        await knex.schema.createTable('llm_gateway_requests', (table) => {
            table.bigIncrements('id').primary();
            table.string('tenant_id', 36).notNullable();
            table.string('request_id', 36).notNullable();
            table.string('user_id', 50).notNullable();
            table.string('model', 100).notNullable();
            table.string('provider', 50).notNullable();
            table.string('operation', 50).nullable();
            table.integer('input_tokens').defaultTo(0);
            table.integer('output_tokens').defaultTo(0);
            table.integer('estimated_tokens').nullable();
            table.decimal('cost_usd', 10, 6).nullable();
            table.integer('latency_ms').nullable();
            table.string('status', 20).notNullable();
            table.string('error_code', 50).nullable();
            table.json('dlp_findings').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_llm_gateway_requests_tenant_id');
            table.index(['tenant_id', 'created_at'], 'idx_llm_gateway_requests_tenant_created');
            table.index(['user_id'], 'idx_llm_gateway_requests_user_id');
            table.index(['request_id'], 'idx_llm_gateway_requests_request_id');
            table.index(['created_at'], 'idx_llm_gateway_requests_created_at');
            table.index(['model'], 'idx_llm_gateway_requests_model');
            table.index(['status'], 'idx_llm_gateway_requests_status');

            table.foreign('tenant_id')
                .references('id')
                .inTable('tenants')
                .onDelete('CASCADE');
        });
    }

    if (!(await knex.schema.hasTable('llm_gateway_dlp_logs'))) {
        await knex.schema.createTable('llm_gateway_dlp_logs', (table) => {
            table.bigIncrements('id').primary();
            table.string('tenant_id', 36).notNullable();
            table.string('request_id', 36).notNullable();
            table.string('user_id', 50).notNullable();
            table.integer('policy_id').unsigned().nullable();
            table.string('detector_type', 50).notNullable();
            table.string('action_taken', 20).notNullable();
            table.integer('findings_count').defaultTo(0);
            table.text('sample_masked').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_llm_gateway_dlp_logs_tenant_id');
            table.index(['tenant_id', 'created_at'], 'idx_llm_gateway_dlp_logs_tenant_created');
            table.index(['request_id'], 'idx_llm_gateway_dlp_logs_request_id');
            table.index(['policy_id'], 'idx_llm_gateway_dlp_logs_policy_id');
            table.index(['created_at'], 'idx_llm_gateway_dlp_logs_created_at');
            table.index(['detector_type'], 'idx_llm_gateway_dlp_logs_detector_type');

            table.foreign('tenant_id')
                .references('id')
                .inTable('tenants')
                .onDelete('CASCADE');
            table.foreign('policy_id')
                .references('id')
                .inTable('llm_gateway_policies')
                .onDelete('SET NULL');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('llm_gateway_dlp_logs');
    await knex.schema.dropTableIfExists('llm_gateway_requests');
    await knex.schema.dropTableIfExists('llm_gateway_policies');
}
