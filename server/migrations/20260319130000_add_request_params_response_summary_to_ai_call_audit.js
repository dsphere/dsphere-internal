/**
 * Add request_params and response_summary to ai_call_audit for internal system (Skill) call audit.
 * request_params: JSON of args passed to the skill; response_summary: brief response or error info.
 */
export const up = function (knex) {
  return knex.schema.alterTable('ai_call_audit', (table) => {
    table.text('request_params').nullable();
    table.text('response_summary').nullable();
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('ai_call_audit', (table) => {
    table.dropColumn('request_params');
    table.dropColumn('response_summary');
  });
};
