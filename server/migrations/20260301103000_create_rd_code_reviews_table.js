export const up = async function (knex) {
  const exists = await knex.schema.hasTable('rd_code_reviews');
  if (exists) return;

  await knex.schema.createTable('rd_code_reviews', (table) => {
    table.increments('id').primary();
    table.string('requirement', 500).notNullable();
    table.integer('coder_id').nullable();
    table.text('prompt', 'longtext').nullable();
    table.text('ai_summary_notes', 'longtext').nullable();
    table.json('source_files').nullable();
    table.integer('reviewer_id').nullable();
    table.string('status', 20).notNullable().defaultTo('pending');
    table.text('evaluation_result', 'longtext').nullable();
    table.string('conversation_folder', 255).nullable();
    table.integer('created_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.index(['status'], 'idx_rd_code_reviews_status');
    table.index(['coder_id'], 'idx_rd_code_reviews_coder_id');
    table.index(['reviewer_id'], 'idx_rd_code_reviews_reviewer_id');
    table.index(['created_at'], 'idx_rd_code_reviews_created_at');

    table.foreign('coder_id').references('id').inTable('users').onDelete('SET NULL');
    table.foreign('reviewer_id').references('id').inTable('users').onDelete('SET NULL');
    table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
  });
};

export const down = async function (knex) {
  const exists = await knex.schema.hasTable('rd_code_reviews');
  if (!exists) return;
  await knex.schema.dropTable('rd_code_reviews');
};
