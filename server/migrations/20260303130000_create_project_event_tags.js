// Create project_event_tags (tag definitions) and project_event_tag_links (junction)
// to support tagging project events for filtering and categorization.

export const up = async function (knex) {
  const hasTags = await knex.schema.hasTable('project_event_tags');
  if (!hasTags) {
    await knex.schema.createTable('project_event_tags', function (table) {
      table.increments('id').primary();
      table.string('name', 50).notNullable().unique();
      table.integer('usage_count').defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }

  const hasLinks = await knex.schema.hasTable('project_event_tag_links');
  if (!hasLinks) {
    await knex.schema.createTable('project_event_tag_links', function (table) {
      table.integer('event_id').notNullable()
        .references('id').inTable('project_events').onDelete('CASCADE');
      table.integer('tag_id').unsigned().notNullable()
        .references('id').inTable('project_event_tags').onDelete('CASCADE');
      table.primary(['event_id', 'tag_id']);
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('project_event_tag_links');
  await knex.schema.dropTableIfExists('project_event_tags');
};
