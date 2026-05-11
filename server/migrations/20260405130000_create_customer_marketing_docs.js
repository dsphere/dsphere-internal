/**
 * Create `customer_marketing_docs` table for the Marketing Docs tab on the customers page.
 * Stores uploaded files and URL links — same pattern as `project_documents`.
 */

export const up = async function (knex) {
  await knex.schema.createTable('customer_marketing_docs', (table) => {
    table.increments('id').primary();
    table.integer('customer_id').unsigned().nullable();
    table.string('name', 255).notNullable();
    table.enum('type', ['Brochure', 'Datasheet', 'Whitepaper', 'CaseStudy', 'Presentation', 'Video', 'Other']).defaultTo('Other').notNullable();
    table.enum('source_type', ['Upload', 'URL']).defaultTo('Upload').notNullable();
    table.string('file_path', 500).nullable();
    table.string('url', 1000).nullable();
    table.string('file_type', 50).nullable();
    table.bigInteger('file_size').nullable();
    table.text('comments', 'longtext').nullable();
    table.string('uploaded_by', 255).nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.index(['customer_id'], 'idx_customer_marketing_docs_customer_id');
    table.index(['type'], 'idx_customer_marketing_docs_type');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('customer_marketing_docs');
};
