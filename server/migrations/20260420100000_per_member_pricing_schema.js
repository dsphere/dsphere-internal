/**
 * Per-member pricing schema migration.
 *
 * Changes to tenant_plans:
 *  - Add unit_price_monthly (per-seat monthly price, decimal 10,2)
 *  - Add unit_price_yearly  (per-seat yearly price, decimal 10,2)
 *  - Drop max_storage_gb    (hard drop — storage cap removed from billing model)
 *
 * Changes to tenant_subscriptions:
 *  - Add seat_count (number of billed seats, default 1)
 *
 * New table: subscription_invoice_requests
 *  - tenant-initiated invoice requests; admin uploads file; tenant downloads.
 */

export const up = async function up(knex) {
    // --- tenant_plans: add unit_price columns ---------------------------------
    const hasUnitPriceMonthly = await knex.schema.hasColumn('tenant_plans', 'unit_price_monthly');
    if (!hasUnitPriceMonthly) {
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.decimal('unit_price_monthly', 10, 2).defaultTo(0).notNullable()
                .comment('Per-seat monthly price');
            table.decimal('unit_price_yearly', 10, 2).defaultTo(0).notNullable()
                .comment('Per-seat yearly price');
        });
    }

    // --- tenant_plans: drop max_storage_gb (hard drop) -----------------------
    const hasMaxStorageGb = await knex.schema.hasColumn('tenant_plans', 'max_storage_gb');
    if (hasMaxStorageGb) {
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.dropColumn('max_storage_gb');
        });
    }

    // --- tenant_subscriptions: add seat_count --------------------------------
    const hasSeatCount = await knex.schema.hasColumn('tenant_subscriptions', 'seat_count');
    if (!hasSeatCount) {
        await knex.schema.alterTable('tenant_subscriptions', (table) => {
            table.integer('seat_count').defaultTo(1).notNullable()
                .comment('Number of billed seats for this subscription');
        });
    }

    // --- subscription_invoice_requests table ---------------------------------
    const invoiceTableExists = await knex.schema.hasTable('subscription_invoice_requests');
    if (!invoiceTableExists) {
        await knex.schema.createTable('subscription_invoice_requests', (table) => {
            table.increments('id').primary();
            table.string('tenant_id', 36).notNullable();
            table.string('subscription_id', 36).nullable()
                .comment('Reference to tenant_subscriptions.id at request time');
            // Invoice billing details
            table.string('invoice_title', 255).notNullable()
                .comment('Company/individual name for invoice header');
            table.string('tax_number', 100).nullable()
                .comment('Tax registration number (税号)');
            table.decimal('amount_snapshot', 12, 2).notNullable()
                .comment('Total amount at time of request; immutable after creation');
            table.text('notes').nullable();
            // State machine: requested → approved → issued | rejected | void
            table.enum('status', ['requested', 'approved', 'issued', 'rejected', 'void'])
                .defaultTo('requested').notNullable();
            table.string('invoice_file_key', 500).nullable()
                .comment('Storage key for admin-uploaded invoice file');
            table.string('invoice_file_name', 255).nullable()
                .comment('Original file name for download presentation');
            table.string('rejected_reason', 500).nullable();
            table.string('handled_by', 36).nullable()
                .comment('Admin user id who approved/rejected');
            table.timestamp('handled_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['tenant_id'], 'idx_invoice_req_tenant_id');
            table.index(['status'], 'idx_invoice_req_status');

            table
                .foreign('tenant_id', 'fk_invoice_req_tenant_id')
                .references('id')
                .inTable('tenants')
                .onDelete('CASCADE');
        });
    }
};

export const down = async function down(knex) {
    // Drop invoice table
    await knex.schema.dropTableIfExists('subscription_invoice_requests');

    // Restore max_storage_gb to tenant_plans
    const hasMaxStorageGb = await knex.schema.hasColumn('tenant_plans', 'max_storage_gb');
    if (!hasMaxStorageGb) {
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.integer('max_storage_gb').defaultTo(5).notNullable();
        });
    }

    // Drop unit_price columns from tenant_plans
    const hasUnitPriceMonthly = await knex.schema.hasColumn('tenant_plans', 'unit_price_monthly');
    if (hasUnitPriceMonthly) {
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.dropColumn('unit_price_monthly');
            table.dropColumn('unit_price_yearly');
        });
    }

    // Drop seat_count from tenant_subscriptions
    const hasSeatCount = await knex.schema.hasColumn('tenant_subscriptions', 'seat_count');
    if (hasSeatCount) {
        await knex.schema.alterTable('tenant_subscriptions', (table) => {
            table.dropColumn('seat_count');
        });
    }
};
