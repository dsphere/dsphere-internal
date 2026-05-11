/**
 * 容量评估：保存为独立快照（客户 + 备注 + 评估输入与结果）。
 * 三向同步：本文件 + init_v5.sql + prisma/schema.prisma
 */

export const up = async function (knex) {
  if (await knex.schema.hasTable('cap_saved_assessments')) return;
  await knex.schema.createTable('cap_saved_assessments', (table) => {
    table.bigIncrements('id').primary();
    table.integer('customer_id').notNullable();
    table.string('remark', 2048).notNullable();
    table.string('template_code', 64).notNullable();
    table.json('evaluate_input').notNullable();
    table.json('evaluate_result').notNullable();
    table.integer('created_by').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['customer_id'], 'idx_cap_saved_assessments_customer_id');
    table.index(['created_at'], 'idx_cap_saved_assessments_created_at');
    table.foreign('customer_id', 'cap_saved_assessments_customer_id_foreign').references('id').inTable('customers');
    table.foreign('created_by', 'cap_saved_assessments_created_by_foreign').references('id').inTable('users').onDelete('SET NULL');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('cap_saved_assessments');
};
