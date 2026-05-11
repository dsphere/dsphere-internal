const TABLE = 'hr_employee_assurance';
const LEGACY_INDEX = 'idx_hr_employee_assurance_employee_effective';

export async function up(knex) {
  const exists = await knex.schema.hasTable(TABLE);
  if (!exists) return;

  const hasEmployeeId = await knex.schema.hasColumn(TABLE, 'employee_id');
  const hasEffectiveDate = await knex.schema.hasColumn(TABLE, 'effective_date');

  if (hasEmployeeId || hasEffectiveDate) {
    if (hasEmployeeId) {
      const [fkRows] = await knex.raw(
        `SELECT CONSTRAINT_NAME
         FROM information_schema.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND COLUMN_NAME = 'employee_id'
           AND REFERENCED_TABLE_NAME IS NOT NULL`,
        [TABLE]
      );
      const constraintName = fkRows?.[0]?.CONSTRAINT_NAME;
      if (constraintName) {
        await knex.raw(`ALTER TABLE \`${TABLE}\` DROP FOREIGN KEY \`${constraintName}\``);
      }
    }

    await knex.schema.alterTable(TABLE, (table) => {
      try {
        table.dropIndex(['employee_id', 'effective_date'], LEGACY_INDEX);
      } catch {
        // no-op: index may not exist in some environments
      }
      if (hasEmployeeId) table.dropColumn('employee_id');
      if (hasEffectiveDate) table.dropColumn('effective_date');
    });
  }
}

export async function down(knex) {
  const exists = await knex.schema.hasTable(TABLE);
  if (!exists) return;

  const hasEmployeeId = await knex.schema.hasColumn(TABLE, 'employee_id');
  const hasEffectiveDate = await knex.schema.hasColumn(TABLE, 'effective_date');

  await knex.schema.alterTable(TABLE, (table) => {
    if (!hasEmployeeId) table.integer('employee_id').nullable().references('id').inTable('users');
    if (!hasEffectiveDate) table.date('effective_date').nullable();
  });
}
