/**
 * Create ai_call_audit table for AI/Skill invocation audit (see document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md).
 * Used by Skills execution layer to log each skill call for observability.
 */
export const up = function (knex) {
  return knex.schema.createTable('ai_call_audit', (table) => {
    table.increments('id').primary();
    table.string('request_id', 64).nullable().index();
    table.string('skill_name', 128).notNullable();
    table.string('user_id', 50).nullable();
    table.string('user_name', 255).nullable();
    table.string('source', 32).nullable(); // e.g. feishu, api
    table.string('session_or_trace_id', 128).nullable();
    table.integer('duration_ms').unsigned().nullable();
    table.string('result_status', 64).nullable(); // ok, INVALID_ARGUMENT, FORBIDDEN, etc.
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });
};

export const down = function (knex) {
  return knex.schema.dropTableIfExists('ai_call_audit');
};
