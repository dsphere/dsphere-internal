/**
 * Migration: Create purchase_request_approvals table
 * Date: 2026-02-01
 * Description: Creates the purchase_request_approvals table for managing the multi-step approval workflow
 */

export async function up(knex) {
    if (!(await knex.schema.hasTable('purchase_request_approvals'))) {
        return knex.schema.createTable('purchase_request_approvals', function (table) {
            table.increments('id').primary();

            // Foreign Key identifiers (No SQL constraints to avoid type mismatch issues)
            table.integer('request_id').notNullable();
            // table.foreign('request_id').references('purchase_requests.id').onDelete('CASCADE');

            table.integer('approver_id').nullable();
            // table.foreign('approver_id').references('users.id').onDelete('SET NULL');

            table.string('approver_role', 50).nullable(); // e.g., 'Accountant'

            // Workflow details
            table.integer('step_order').notNullable(); // 1, 2, 3...
            table.enum('status', ['Pending', 'Approved', 'Rejected', 'Skipped']).defaultTo('Pending');
            table.text('comments');

            // Timestamps
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.timestamp('acted_at').nullable();

            // Indexes
            table.index('request_id');
            table.index('approver_id');
            table.index(['request_id', 'step_order']);
        });
    }
};

export async function down(knex) {
    return knex.schema.dropTableIfExists('purchase_request_approvals');
};
