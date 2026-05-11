export const up = async function (knex) {
  const exists = await knex.schema.hasTable('user_starred_entities');
  if (exists) return;

  await knex.schema.createTable('user_starred_entities', (table) => {
    table.increments('id').primary();
    table.integer('user_id').notNullable();
    table.string('entity_type', 32).notNullable();
    table.string('entity_id', 64).notNullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.unique(['user_id', 'entity_type', 'entity_id'], 'uniq_user_star_entity');
    table.index(['user_id', 'entity_type'], 'idx_user_starred_user_type');
    table.index(['entity_type', 'entity_id'], 'idx_user_starred_entity');
  });
};

export const down = async function (knex) {
  const exists = await knex.schema.hasTable('user_starred_entities');
  if (!exists) return;
  await knex.schema.dropTable('user_starred_entities');
};
