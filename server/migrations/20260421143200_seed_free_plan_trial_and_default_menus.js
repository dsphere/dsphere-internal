/**
 * Default free plan template: trial metadata only.
 *
 * NOTE: For open-source deployment, the free plan does NOT insert any nav_ui:*
 * rows, meaning planNavRestricted = false and ALL product menus are accessible.
 * Operators can configure menu restrictions via the admin UI if needed.
 *
 * Does not run if tenant_plans.trial_period_days column is missing (migration order).
 */

export const up = async function up(knex) {
    const hasTrialCol = await knex.schema.hasColumn('tenant_plans', 'trial_period_days');
    if (!hasTrialCol) return;

    const [free] = await knex('tenant_plans').where('name', 'free').select('id').limit(1);
    if (!free) return;

    // Set trial metadata (informational only - does not restrict menus)
    await knex('tenant_plans')
        .where('id', free.id)
        .update({
            trial_period_days: 14,
            trial_features_description:
                'Your workspace includes full access to all product areas on the free plan.',
            updated_at: knex.fn.now(),
        });

    // NOTE: We intentionally do NOT insert nav_ui:* rows here.
    // When no nav_ui:* rows exist, planNavRestricted = false and all menus are accessible.
    // This ensures first-time open-source deployments have full product access on the free plan.
};

export const down = async function down(knex) {
    const [free] = await knex('tenant_plans').where('name', 'free').select('id').limit(1);
    if (!free) return;

    // Clear trial metadata only (no nav_ui:* rows to delete)
    await knex('tenant_plans').where('id', free.id).update({
        trial_period_days: null,
        trial_features_description: null,
        updated_at: knex.fn.now(),
    });
};
