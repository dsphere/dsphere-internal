/**
 * Migration: Create ai_tool_call_memory table for semantic tool selection memory.
 * Stores learned tool selections for fast-path lookups and confidence learning.
 */

export const up = async function (knex) {
  const exists = await knex.schema.hasTable('ai_tool_call_memory');
  if (exists) {
    return;
  }

  await knex.schema.createTable('ai_tool_call_memory', (table) => {
    table.increments('id').primary();
    table.string('tenant_id', 36).notNullable().comment('Tenant scope (UUID)');
    table.integer('user_id').unsigned().nullable().comment('Optional user scope for user-specific memory');
    table.string('query_hash', 64).notNullable().comment('SHA256 hash of normalized query');
    table.string('query_embedding_ref', 255).nullable().comment('Reference to stored embedding for similarity search');
    table.text('query_text').notNullable().comment('Original query text for debugging');
    table.json('selected_tools').notNullable().comment('Array of tool names that were selected');
    table.integer('success_count').unsigned().defaultTo(0).comment('Number of successful tool calls');
    table.integer('failure_count').unsigned().defaultTo(0).comment('Number of failed tool calls');
    table.decimal('confidence_score', 5, 4).defaultTo(0.5).comment('Learned confidence score 0-1');
    table.datetime('disabled_until').nullable().comment('Temporarily disabled until this timestamp');
    table.string('disable_reason', 100).nullable().comment('Reason for temporary disable');
    table.datetime('last_used_at').defaultTo(knex.fn.now()).comment('Last time this memory was used');
    table.datetime('created_at').defaultTo(knex.fn.now());
    table.datetime('updated_at').defaultTo(knex.fn.now());

    table.unique(['tenant_id', 'query_hash'], { indexName: 'uk_ai_tool_memory_tenant_query' });
    table.index(['tenant_id', 'user_id', 'query_hash'], 'idx_ai_tool_memory_user_query');
    table.index(['tenant_id', 'confidence_score'], 'idx_ai_tool_memory_confidence');
    table.index(['last_used_at'], 'idx_ai_tool_memory_last_used');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('ai_tool_call_memory');
};
