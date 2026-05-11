/**
 * Migration: Add preferences column to users
 * Date: 2026-02-20
 */

export async function up(knex) {
  const hasTable = await knex.schema.hasTable('users');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('users', 'preferences');
  if (!hasColumn) {
    await knex.schema.alterTable('users', (table) => {
      table.json('preferences').nullable();
    });
  }
}

export async function down(knex) {
  const hasTable = await knex.schema.hasTable('users');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('users', 'preferences');
  if (hasColumn) {
    await knex.schema.alterTable('users', (table) => {
      table.dropColumn('preferences');
    });
  }
}

