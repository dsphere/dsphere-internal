/**
 * Create ai_chat_suggestions and ai_chat_suggestion_clicks tables
 */
export async function up(knex) {
  await knex.schema.dropTableIfExists('ai_chat_suggestion_clicks');
  await knex.schema.dropTableIfExists('ai_chat_suggestions');

  await knex.schema.createTable('ai_chat_suggestions', (table) => {
    table.increments('id').primary();
    table.string('tenant_id', 36).nullable().index();
    table.string('text', 500).notNullable();
    table.string('module', 50).notNullable();
    table.string('language', 10).defaultTo('zh');
    table.integer('weight').defaultTo(0);
    table.integer('click_count').defaultTo(0);
    table.boolean('is_active').defaultTo(true);
    table.timestamp('created_at', { useTz: false }).defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: false }).nullable();

    table.index(['is_active', 'weight', 'click_count'], 'idx_ai_chat_suggestions_active_weight');
  });

  await knex.schema.createTable('ai_chat_suggestion_clicks', (table) => {
    table.increments('id').primary();
    table.string('tenant_id', 36).nullable();
    table.integer('user_id').notNullable();
    table.integer('suggestion_id').unsigned().notNullable()
      .references('id')
      .inTable('ai_chat_suggestions')
      .onDelete('CASCADE');
    table.timestamp('created_at', { useTz: false }).defaultTo(knex.fn.now());

    table.index(['suggestion_id'], 'idx_ai_chat_suggestion_clicks_suggestion_id');
    table.index(['tenant_id', 'user_id'], 'idx_ai_chat_suggestion_clicks_tenant_user');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('ai_chat_suggestion_clicks');
  await knex.schema.dropTableIfExists('ai_chat_suggestions');
}
