/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  const hasColumn = await knex.schema.hasColumn('users', 'preferred_language');
  if (!hasColumn) {
    await knex.schema.alterTable('users', (table) => {
      table.string('preferred_language', 10).nullable().defaultTo('en');
    });
  }
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
  const hasColumn = await knex.schema.hasColumn('users', 'preferred_language');
  if (hasColumn) {
    await knex.schema.alterTable('users', (table) => {
      table.dropColumn('preferred_language');
    });
  }
}
