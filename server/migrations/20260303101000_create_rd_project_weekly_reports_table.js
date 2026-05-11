const TABLE_NAME = 'rd_project_weekly_reports';

const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);

export async function up(knex) {
  if (await hasTable(knex, TABLE_NAME)) return;

  await knex.schema.createTable(TABLE_NAME, (table) => {
    table.string('id', 36).primary();
    // Using string(36) to match rd_projects.id UUID format and collation
    table.string('project_id', 36).notNullable().collate('utf8mb4_unicode_ci').index('idx_rd_project_weekly_reports_project_id');
    table.date('period_start').nullable();
    table.date('period_end').nullable();
    table.text('content').nullable();
    table.json('rows_json').nullable();
    table.json('stats_json').nullable();
    table.integer('generated_by').nullable().index('idx_rd_project_weekly_reports_generated_by');
    table.timestamp('created_at').defaultTo(knex.fn.now()).index('idx_rd_project_weekly_reports_created_at');
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table
      .foreign('project_id', 'rd_project_weekly_reports_ibfk_1')
      .references('id')
      .inTable('rd_projects')
      .onDelete('CASCADE');
    table
      .foreign('generated_by', 'rd_project_weekly_reports_ibfk_2')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL');
  });
}

export async function down(knex) {
  if (!(await hasTable(knex, TABLE_NAME))) return;
  await knex.schema.dropTable(TABLE_NAME);
}
