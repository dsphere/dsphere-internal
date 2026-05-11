/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  // Drop existing announcements table (it has 0 rows and wrong schema)
  await knex.schema.dropTableIfExists('announcements');

  // Recreate with correct schema matching Prisma and init_v2.sql
  await knex.schema.createTable('announcements', (table) => {
    table.increments('id').primary();
    table.string('title', 255).notNullable();
    table.text('content').notNullable();
    table.enum('type', ['info', 'warning', 'success', 'error']).defaultTo('info');
    table.boolean('isActive').defaultTo(true);
    table.timestamp('startDate').nullable();
    table.timestamp('endDate').nullable();
    table.string('createdBy', 36).nullable();
    table.timestamp('createdAt').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updatedAt').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    
    table.index('isActive', 'idx_isActive');
    table.index('startDate', 'idx_startDate');
    table.index('endDate', 'idx_endDate');
  });
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
  // Revert to v1 schema (UUID id)
  await knex.schema.dropTableIfExists('announcements');

  await knex.schema.createTable('announcements', (table) => {
    table.string('id', 36).primary(); // UUID
    table.string('title', 255).notNullable();
    table.text('content').notNullable();
    table.enum('type', ['info', 'warning', 'success', 'error']).defaultTo('info');
    table.boolean('isActive').defaultTo(true);
    table.timestamp('startDate').nullable();
    table.timestamp('endDate').nullable();
    table.string('createdBy', 36).nullable();
    table.timestamp('createdAt').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updatedAt').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    
    table.index('isActive', 'idx_isActive');
    table.index('startDate', 'idx_startDate');
    table.index('endDate', 'idx_endDate');
  });
}
