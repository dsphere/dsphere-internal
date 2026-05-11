/**
 * Remove nav_ui:* restrictions from the free plan to grant full product access.
 *
 * Context: The original seed migration inserted a subset of nav_ui:* rows for the
 * free plan, restricting menus. For open-source deployment, the free plan should
 * have unrestricted access to all product menus (planNavRestricted = false).
 *
 * This migration removes any existing nav_ui:* and trial_nav_ui:* rows from the
 * free plan. When no nav_ui:* rows exist, all menus are accessible by default.
 *
 * Idempotent: safe to run on fresh deployments where no rows exist.
 */

export const up = async function up(knex) {
    const [free] = await knex('tenant_plans').where('name', 'free').select('id').limit(1);
    if (!free) return;

    // Remove any nav_ui:* and trial_nav_ui:* rows to make the free plan unrestricted
    await knex('tenant_plan_features')
        .where('plan_id', free.id)
        .where((qb) => {
            qb.where('feature_key', 'like', 'nav_ui:%')
              .orWhere('feature_key', 'like', 'trial_nav_ui:%');
        })
        .delete();
};

export const down = async function down(_knex) {
    // Intentionally a no-op: re-adding restrictions would need the original BASE_NAV_KEYS
    // and TRIAL_NAV_KEYS which may have changed. Operators should use the admin UI to
    // configure menu restrictions if needed.
};
