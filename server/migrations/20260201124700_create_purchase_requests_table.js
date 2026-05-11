/**
 * Migration: Create purchase_requests table
 * Date: 2026-02-01 12:47:00
 * Description: Creates the purchase_requests table for managing employee purchase requests
 * with supplier bank account information, attachments, and approval workflow
 */

export async function up(knex) {
    if (!(await knex.schema.hasTable('purchase_requests'))) {
        return knex.schema.createTable('purchase_requests', function (table) {
            table.increments('id').primary();

            // Product Information
            table.string('product_name', 255).notNullable();
            table.text('description');
            table.string('purchase_url', 500);

            // Quantity & Pricing
            table.integer('quantity').notNullable().defaultTo(1);
            table.decimal('estimated_price', 15, 2).notNullable().defaultTo(0);
            table.string('currency', 10).defaultTo('USD');

            // Priority & Status
            table.enum('urgency', ['Low', 'Medium', 'High']).defaultTo('Medium');
            table.enum('status', ['Draft', 'Pending', 'Approved', 'Rejected', 'Purchased']).defaultTo('Draft');

            // Notes & Attachments
            table.text('notes');
            table.json('attachments');

            // Supplier Bank Account Information
            table.string('supplier_name', 255);
            table.string('bank_name', 255);
            table.string('account_number', 100);
            table.string('account_holder_name', 255);

            // Request Information
            table.integer('requested_by').notNullable();
            table.timestamp('request_date').defaultTo(knex.fn.now());

            // Approval Information
            table.integer('approved_by');
            table.string('approved_by_name', 255);
            table.timestamp('approval_date');
            table.text('rejection_reason');

            // Timestamps
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            // Indexes
            table.index('requested_by', 'idx_requested_by');
            table.index('status', 'idx_status');
            table.index('urgency', 'idx_urgency');
            table.index('request_date', 'idx_request_date');

            // Foreign Keys
            table.foreign('requested_by').references('users.id').onDelete('CASCADE');
            table.foreign('approved_by').references('users.id').onDelete('SET NULL');
        });
    }
};

export async function down(knex) {
    return knex.schema.dropTableIfExists('purchase_requests');
};
