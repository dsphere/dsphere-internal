/**
 * Create tenant_subscriptions table — tracks the active billing subscription
 * for each tenant, including trial periods and external billing references.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenant_subscriptions');
    if (exists) return;

    await knex.schema.createTable('tenant_subscriptions', (table) => {
        table.string('id', 36).notNullable().primary().comment('UUID');
        table.string('tenant_id', 36).notNullable();
        table.integer('plan_id').unsigned().notNullable();
        table.enum('status', ['active', 'past_due', 'cancelled', 'trial']).defaultTo('trial').notNullable();
        table.enum('billing_cycle', ['monthly', 'yearly']).defaultTo('monthly').notNullable();
        table.dateTime('trial_ends_at').nullable();
        table.dateTime('current_period_start').nullable();
        table.dateTime('current_period_end').nullable();
        table.string('external_billing_id', 255).nullable().comment('Stripe subscription ID or equivalent');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['tenant_id'], 'idx_tenant_subscriptions_tenant_id');
        table.index(['status'], 'idx_tenant_subscriptions_status');

        table
            .foreign('tenant_id', 'fk_tenant_subscriptions_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('CASCADE');
        table
            .foreign('plan_id', 'fk_tenant_subscriptions_plan_id')
            .references('id')
            .inTable('tenant_plans')
            .onDelete('RESTRICT');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_subscriptions');
};
