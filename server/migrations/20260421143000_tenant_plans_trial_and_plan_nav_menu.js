/**
 * Plan trial metadata for free-plan templates and subscription UX copy.
 *
 * - trial_period_days: length of trial window for new tenants on this plan (e.g. free).
 * - trial_features_description: shown in ds-internal subscription settings during trial.
 */

export const up = async function up(knex) {
    const hasTrialDays = await knex.schema.hasColumn('tenant_plans', 'trial_period_days');
    if (!hasTrialDays) {
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.integer('trial_period_days').nullable()
                .comment('Days of trial for new subscriptions; null/0 = no trial window');
            table.text('trial_features_description').nullable()
                .comment('Marketing copy for trial/advanced features (subscription UI)');
        });
    }
};

export const down = async function down(knex) {
    const hasTrialDays = await knex.schema.hasColumn('tenant_plans', 'trial_period_days');
    if (hasTrialDays) {
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.dropColumn('trial_period_days');
            table.dropColumn('trial_features_description');
        });
    }
};
