const TABLE = 'hr_employee_assurance';

export async function up(knex) {
  const exists = await knex.schema.hasTable(TABLE);
  if (exists) return;

  await knex.schema.createTable(TABLE, function (table) {
    table.string('id', 36).primary();
    table.text('pension_enc').notNullable();
    table.text('medical_enc').notNullable();
    table.text('unemployment_enc').notNullable();
    table.integer('created_by').nullable().references('id').inTable('users');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists(TABLE);
}
