/**
 * Add portal_type to product_line_features for tab-level partitioning.
 */
export const up = async function (knex) {
    const hasPortalType = await knex.schema.hasColumn('product_line_features', 'portal_type');
    if (!hasPortalType) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.string('portal_type', 32).nullable().defaultTo('WORK_PORTAL').comment('Feature portal tab type');
        });

        await knex('product_line_features')
            .whereNull('portal_type')
            .update({ portal_type: 'WORK_PORTAL' });
    }
};

export const down = async function (knex) {
    const hasPortalType = await knex.schema.hasColumn('product_line_features', 'portal_type');
    if (hasPortalType) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.dropColumn('portal_type');
        });
    }
};
