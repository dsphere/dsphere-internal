/**
 * Migration: Create invoices table
 * Date: 2026-02-02 12:00:00
 * Description: Creates a dedicated table for user invoice file management
 */

export const up = async function (knex) {
    const exists = await knex.schema.hasTable('invoices');
    if (!exists) {
        await knex.schema.createTable('invoices', function (table) {
            table.increments('id').primary();
            table.integer('user_id').notNullable().comment('User who uploaded the invoice');
            table.string('file_name', 255).notNullable().comment('Original filename');
            table.string('file_path', 500).notNullable().comment('OSS file path');
            table.string('file_url', 1000).comment('Permanent OSS URL');
            table.string('file_type', 100).comment('MIME type');
            table.integer('file_size').comment('File size in bytes');
            table.string('md5', 64).comment('MD5 hash for deduplication');

            // Parsed invoice data
            table.decimal('amount', 10, 2).comment('Invoice amount');
            table.date('invoice_date').comment('Invoice date');
            table.string('invoice_number', 255).comment('Invoice number');
            table.string('seller', 255).comment('Seller/vendor name');
            table.string('invoice_type', 100).comment('Invoice type');
            table.string('city', 100).comment('City');
            table.string('category', 100).comment('Expense category');
            table.boolean('parse_failed').defaultTo(false).comment('Whether parsing failed');
            table.text('notes').comment('User notes');

            // Linking to expense claims
            table.integer('expense_claim_id').comment('Linked expense claim ID');
            table.boolean('is_used').defaultTo(false).comment('Whether invoice is used in a claim');

            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            // Indexes
            table.index('user_id', 'idx_user_id');
            table.index('invoice_date', 'idx_invoice_date');
            table.index('is_used', 'idx_is_used');
            table.index('expense_claim_id', 'idx_expense_claim_id');
            table.index('created_at', 'idx_created_at');
        });
    }
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('invoices');
};
