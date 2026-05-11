const TABLE = 'hr_salary_records';

const NEW_COLUMNS = [
  'fixed_salary_enc',
  'other_deduction_enc',
  'payable_salary_enc',
  'pension_enc',
  'medical_enc',
  'unemployment_enc',
  'housing_fund_enc',
  'pre_tax_salary_enc',
  'personal_tax_enc',
  'actual_salary_enc'
];

export async function up(knex) {
  const exists = await knex.schema.hasTable(TABLE);
  if (!exists) return;

  for (const column of NEW_COLUMNS) {
    const hasColumn = await knex.schema.hasColumn(TABLE, column);
    if (!hasColumn) {
      await knex.schema.alterTable(TABLE, (table) => {
        table.text(column).nullable();
      });
    }
  }
}

export async function down(knex) {
  const exists = await knex.schema.hasTable(TABLE);
  if (!exists) return;

  for (const column of NEW_COLUMNS) {
    const hasColumn = await knex.schema.hasColumn(TABLE, column);
    if (hasColumn) {
      await knex.schema.alterTable(TABLE, (table) => {
        table.dropColumn(column);
      });
    }
  }
}
