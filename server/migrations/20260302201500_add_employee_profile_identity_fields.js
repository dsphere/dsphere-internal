const TABLE_NAME = 'users';

const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);
const hasColumn = async (knex, tableName, columnName) => knex.schema.hasColumn(tableName, columnName);

const addColumnIfMissing = async (knex, columnName, alterCallback) => {
  if (!(await hasTable(knex, TABLE_NAME))) return;
  if (await hasColumn(knex, TABLE_NAME, columnName)) return;
  await knex.schema.alterTable(TABLE_NAME, (table) => {
    alterCallback(table);
  });
};

const dropColumnIfExists = async (knex, columnName) => {
  if (!(await hasTable(knex, TABLE_NAME))) return;
  if (!(await hasColumn(knex, TABLE_NAME, columnName))) return;
  await knex.schema.alterTable(TABLE_NAME, (table) => {
    table.dropColumn(columnName);
  });
};

export async function up(knex) {
  await addColumnIfMissing(knex, 'personal_email', (table) => table.string('personal_email', 255).nullable());
  await addColumnIfMissing(knex, 'employment_type', (table) => table.string('employment_type', 64).nullable());
  await addColumnIfMissing(knex, 'registered_residence_city', (table) => table.string('registered_residence_city', 100).nullable());
  await addColumnIfMissing(knex, 'registered_residence_full_address', (table) => table.string('registered_residence_full_address', 500).nullable());
  await addColumnIfMissing(knex, 'nation', (table) => table.string('nation', 100).nullable());
  await addColumnIfMissing(knex, 'chinese_nationality', (table) => table.string('chinese_nationality', 100).nullable());
  await addColumnIfMissing(knex, 'politics_status', (table) => table.string('politics_status', 100).nullable());
}

export async function down(knex) {
  await dropColumnIfExists(knex, 'politics_status');
  await dropColumnIfExists(knex, 'chinese_nationality');
  await dropColumnIfExists(knex, 'nation');
  await dropColumnIfExists(knex, 'registered_residence_full_address');
  await dropColumnIfExists(knex, 'registered_residence_city');
  await dropColumnIfExists(knex, 'employment_type');
  await dropColumnIfExists(knex, 'personal_email');
}
