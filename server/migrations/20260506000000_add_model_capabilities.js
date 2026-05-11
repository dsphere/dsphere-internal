/**
 * Migration: Add model_capabilities table
 * Purpose: Store per-model capability overrides (context window, max tokens, etc.)
 * These values override the hardcoded defaults in providerCapabilities.js
 */

export const up = function(knex) {
    return knex.schema.createTable('model_capabilities', (table) => {
        table.increments('id').primary();
        table.string('provider', 50).notNullable();
        table.string('model_name', 100).notNullable();
        table.integer('context_window_tokens').nullable();
        table.integer('max_input_tokens').nullable();
        table.integer('max_output_tokens').nullable();
        table.integer('max_thinking_tokens').nullable();
        table.integer('max_tool_rounds').nullable();
        table.integer('tpm').nullable();
        table.integer('rpm').nullable();
        table.integer('max_context_turns').nullable();
        table.boolean('supports_temperature_zero').defaultTo(true);
        table.boolean('requires_max_tokens').defaultTo(false);
        table.boolean('supports_multiple_system_msgs').defaultTo(true);
        table.string('model_name_normalization', 32).nullable();
        table.string('supports_tools', 32).nullable();
        table.boolean('requires_tools_fallback').defaultTo(false);
        table.timestamp('created_at').nullable().defaultTo(knex.fn.now());
        table.timestamp('updated_at').nullable().defaultTo(knex.fn.now());

        table.unique(['provider', 'model_name'], { indexName: 'uq_model_capabilities_provider_model' });
        table.index(['provider'], 'idx_model_capabilities_provider');
    });
};

export const down = function(knex) {
    return knex.schema.dropTableIfExists('model_capabilities');
};
