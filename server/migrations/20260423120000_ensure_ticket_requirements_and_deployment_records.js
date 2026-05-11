/**
 * Ensures ticket_requirements (ticket-scoped requirement rows) and deployment_records
 * (per–sales-project deployment log) exist. Baseline init_v5 includes both; existing
 * databases may lack them due to earlier drift (ticket_requirements never migrated;
 * deployment_records dropped in 20260215190000).
 */

export const up = async function (knex) {
  const hasTicketReq = await knex.schema.hasTable('ticket_requirements');
  if (!hasTicketReq) {
    await knex.schema.createTable('ticket_requirements', (table) => {
      table.string('id', 36).primary();
      table.integer('ticket_id').notNullable();
      table.string('title', 500).notNullable();
      table.text('description').nullable();
      table.string('priority', 20).notNullable().defaultTo('Medium');
      table.string('status', 50).notNullable().defaultTo('Pending');
      table.json('customer_ids').nullable();
      table.date('expected_delivery_date').nullable();
      table.json('product_line_ids').nullable();
      table.json('product_requirement_ids').nullable();
      table.integer('created_by').nullable();
      table.string('created_by_name', 100).nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.foreign('ticket_id').references('id').inTable('tickets').onDelete('CASCADE');
      table.index(['ticket_id'], 'idx_ticket_requirements_ticket_id');
      table.index(['status'], 'idx_ticket_requirements_status');
      table.index(['priority'], 'idx_ticket_requirements_priority');
      table.index(['created_at'], 'idx_ticket_requirements_created_at');
    });
  }

  const hasDeploy = await knex.schema.hasTable('deployment_records');
  if (!hasDeploy) {
    await knex.schema.createTable('deployment_records', (table) => {
      table.increments('id').primary();
      table.integer('project_id').notNullable();
      table
        .enum('environment', ['Customized_IDC', 'Aliyun', 'AWS', 'Tencent_Cloud', 'Baidu_Cloud'])
        .notNullable();
      table.date('date').nullable();
      table.json('members').nullable();
      table.text('comments', 'longtext').nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.foreign('project_id').references('id').inTable('sales_project').onDelete('CASCADE');
      table.index(['project_id'], 'idx_deployment_records_project_id');
      table.index(['environment'], 'idx_deployment_records_environment');
      table.index(['date'], 'idx_deployment_records_date');
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('ticket_requirements');
  await knex.schema.dropTableIfExists('deployment_records');
};
