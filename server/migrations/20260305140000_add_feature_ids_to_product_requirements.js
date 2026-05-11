/**
 * Migration: Add feature_ids to product_requirements
 * Description: Store product line feature IDs (involved features) for the requirement.
 * Options come from features of the requirement's selected product lines.
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('product_requirements', 'feature_ids');

    if (!hasColumn) {
        await knex.schema.table('product_requirements', function (table) {
            table.json('feature_ids').nullable().comment('Array of product_line_features.id for involved features');
        });
    }
};

export const down = function (knex) {
    return knex.schema.table('product_requirements', function (table) {
        table.dropColumn('feature_ids');
    });
};
