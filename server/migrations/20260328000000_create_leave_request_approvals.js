/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  await knex.schema.createTable('leave_request_approvals', function(table) {
    table.string('id', 36).primary();
    table.string('request_id', 36).notNullable();
    table.integer('approver_id').nullable();
    table.string('approver_role', 50).nullable();
    table.integer('step_order').notNullable();
    table.enu('status', ['PENDING', 'APPROVED', 'REJECTED']).defaultTo('PENDING');
    table.text('comments').nullable();
    table.datetime('acted_at').nullable();
    table.datetime('created_at').defaultTo(knex.fn.now());
    table.datetime('updated_at').defaultTo(knex.fn.now());

    table.index('request_id');
    table.index('approver_id');
    table.index('status');

    table.foreign('request_id').references('id').inTable('leave_requests').onDelete('CASCADE');
    table.foreign('approver_id').references('id').inTable('users').onDelete('SET NULL');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('leave_request_approvals');
}
