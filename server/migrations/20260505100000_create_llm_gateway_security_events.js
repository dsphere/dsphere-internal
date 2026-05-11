/**
 * Migration: Create llm_gateway_security_events table
 * Stores prompt injection, jailbreak, and UEBA-detected security events
 */

export const up = function(knex) {
    return knex.schema.createTable('llm_gateway_security_events', (table) => {
        table.bigIncrements('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.string('request_id', 64).nullable();
        table.string('user_id', 50).nullable();
        table.string('event_type', 50).notNullable();
        table.string('severity', 20).notNullable();
        table.string('action_taken', 20).notNullable();
        table.string('pattern_matched', 255).nullable();
        table.text('sample_text').nullable();
        table.float('threat_score').nullable();
        table.json('metadata').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.index(['tenant_id', 'created_at'], 'idx_llm_gateway_security_events_tenant_created');
        table.index(['tenant_id', 'event_type'], 'idx_llm_gateway_security_events_tenant_type');
        table.index(['tenant_id', 'severity'], 'idx_llm_gateway_security_events_tenant_severity');

        table.foreign('tenant_id', 'fk_llm_gateway_security_events_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('CASCADE');
    });
};

export const down = function(knex) {
    return knex.schema.dropTableIfExists('llm_gateway_security_events');
};
