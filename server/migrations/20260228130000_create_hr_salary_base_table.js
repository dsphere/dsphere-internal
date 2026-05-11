const TABLE = 'hr_salary_base';

export async function up(knex) {
  const exists = await knex.schema.hasTable(TABLE);
  if (exists) return;

  await knex.schema.createTable(TABLE, function (table) {
    table.string('id', 36).primary();
    table.integer('employee_id').notNullable().references('id').inTable('users');
    table.date('effective_date').notNullable();
    table.text('base_salary_enc').notNullable();
    table.text('bonus_enc').notNullable();
    table.text('allowance_enc').notNullable();
    table.text('house_funding_base_enc').notNullable();
    table.text('pension_enc').notNullable();
    table.text('medical_enc').notNullable();
    table.text('unemployment_enc').notNullable();
    table.text('allowance_description').nullable();
    table.integer('created_by').nullable().references('id').inTable('users');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['employee_id', 'effective_date'], 'idx_hr_salary_base_employee_effective');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists(TABLE);
}
