/**
 * Create qa_test_case_archives (archive metadata) and
 * qa_test_case_archive_items (full case snapshots per archive).
 */

export const up = async function (knex) {
  await knex.schema.createTable('qa_test_case_archives', (table) => {
    table.string('id', 36).notNullable().primary();
    table.string('product_line_id', 36).defaultTo(null);
    table.string('iteration_id', 36).defaultTo(null);
    table.string('version', 100).defaultTo(null);
    table.text('remark').defaultTo(null);
    table.integer('archived_by').defaultTo(null);
    table.timestamp('archived_at').defaultTo(knex.fn.now());
    table.integer('case_count').unsigned().defaultTo(0);
    table.timestamp('created_at').defaultTo(knex.fn.now());

    table.index(['product_line_id'], 'idx_qa_archives_product_line_id');
    table.index(['iteration_id'], 'idx_qa_archives_iteration_id');
    table.index(['archived_at'], 'idx_qa_archives_archived_at');
  });

  await knex.schema.createTable('qa_test_case_archive_items', (table) => {
    table.string('id', 36).notNullable().primary();
    table.string('archive_id', 36).notNullable();
    table.string('original_case_id', 36).defaultTo(null);
    table.integer('case_no').unsigned().defaultTo(null);
    table.string('title', 500).notNullable();
    table.text('expections').defaultTo(null);
    table.string('priority', 20).notNullable().defaultTo('Level 3');
    table.string('case_status', 30).defaultTo('PendingReview');
    table.string('product_line_id', 36).defaultTo(null);
    table.string('qa_module_id', 36).defaultTo(null);
    table.string('test_case_type', 50).notNullable().defaultTo('Unit Testing');
    table.text('applicable_phase').defaultTo(null);
    table.text('preconditions').defaultTo(null);
    table.json('test_steps').defaultTo(null);
    table.json('automation_script').defaultTo(null);
    table.json('tags').defaultTo(null);
    table.json('linked_product_requirement_ids').defaultTo(null);
    table.json('linked_rd_task_ids').defaultTo(null);
    table.json('linked_ticket_ids').defaultTo(null);
    table.integer('created_by').defaultTo(null);
    table.integer('owner_id').defaultTo(null);
    table.timestamp('created_at').defaultTo(null);
    table.timestamp('updated_at').defaultTo(null);

    table.index(['archive_id'], 'idx_qa_archive_items_archive_id');
    table.index(['original_case_id'], 'idx_qa_archive_items_original_case_id');

    table.foreign('archive_id')
      .references('id')
      .inTable('qa_test_case_archives')
      .onDelete('CASCADE');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('qa_test_case_archive_items');
  await knex.schema.dropTableIfExists('qa_test_case_archives');
};
