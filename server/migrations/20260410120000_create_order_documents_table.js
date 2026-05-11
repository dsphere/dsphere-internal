// Create order_documents table for AES-encrypted document storage per order
export const up = function (knex) {
  return knex.schema.createTable('order_documents', (table) => {
    table.increments('id').primary();
    table.integer('order_id').notNullable();
    table.string('name', 255).notNullable();
    table
      .enum('type', ['Quote', 'Invoice', 'Contract', 'License', 'Other'])
      .notNullable()
      .defaultTo('Other');
    table
      .enum('source_type', ['Upload', 'URL'])
      .notNullable()
      .defaultTo('Upload');
    table.string('file_path', 500).nullable();
    table.string('url', 1000).nullable();
    table.string('file_type', 50).nullable();
    table.bigInteger('file_size').nullable();
    table.text('comments', 'longtext').nullable();
    table.string('uploaded_by', 255).nullable();
    table.boolean('encrypted').notNullable().defaultTo(false);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.index('order_id', 'idx_order_documents_order_id');
    table.index('type', 'idx_order_documents_type');

    table
      .foreign('order_id')
      .references('id')
      .inTable('orders')
      .onDelete('CASCADE');
  });
};

export const down = function (knex) {
  return knex.schema.dropTableIfExists('order_documents');
};
