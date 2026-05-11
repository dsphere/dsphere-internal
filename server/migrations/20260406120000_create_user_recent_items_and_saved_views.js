/**
 * Creates user_recent_items (Stream 1b: universal search recent items) and
 * saved_views (Stream 3b: generic saved filter views for list pages).
 */

export const up = async function (knex) {
  await knex.schema.createTable('user_recent_items', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable();
    table.string('entity_type', 50).notNullable();
    table.string('entity_id', 100).notNullable();
    table.string('title', 500).notNullable().defaultTo('');
    table.string('url', 500).notNullable().defaultTo('');
    table.timestamp('visited_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['user_id', 'entity_type', 'entity_id'], { indexName: 'uq_recent_user_entity' });
    table.index(['user_id', 'visited_at'], 'idx_recent_user_visited');
    table.foreign('user_id').references('users.id').onDelete('CASCADE');
  });

  await knex.schema.createTable('saved_views', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable();
    table.string('page_key', 100).notNullable();
    table.string('label', 255).notNullable();
    table.json('filter_snapshot').notNullable();
    table.boolean('is_default').notNullable().defaultTo(false);
    table.integer('position').notNullable().defaultTo(0);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['user_id', 'page_key'], 'idx_saved_views_user_page');
    table.foreign('user_id').references('users.id').onDelete('CASCADE');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('saved_views');
  await knex.schema.dropTableIfExists('user_recent_items');
};
