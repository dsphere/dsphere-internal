/**
 * Add user_input and ai_output to ai_call_audit for AI call audit (user message + model reply).
 * Used by chat-turn audit from Feishu and web chat; skill invocations leave these null.
 */
export const up = function (knex) {
  return knex.schema.alterTable('ai_call_audit', (table) => {
    table.text('user_input').nullable();
    table.text('ai_output').nullable();
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('ai_call_audit', (table) => {
    table.dropColumn('user_input');
    table.dropColumn('ai_output');
  });
};
