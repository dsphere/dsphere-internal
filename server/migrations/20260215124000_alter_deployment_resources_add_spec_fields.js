/**
 * Migration: Align deployment_resources fields with deployment resource matrix
 * Date: 2026-02-15 12:40:00
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_resources');
    if (!hasTable) return;

    const hasResourceCategory = await knex.schema.hasColumn('deployment_resources', 'resource_category');
    const hasRequiredLevel = await knex.schema.hasColumn('deployment_resources', 'required_level');
    const hasCategoryPurpose = await knex.schema.hasColumn('deployment_resources', 'category_purpose');
    const hasItemNo = await knex.schema.hasColumn('deployment_resources', 'item_no');
    const hasQuantity = await knex.schema.hasColumn('deployment_resources', 'quantity');
    const hasConfiguration = await knex.schema.hasColumn('deployment_resources', 'configuration');
    const hasUsageDescription = await knex.schema.hasColumn('deployment_resources', 'usage_description');

    await knex.schema.alterTable('deployment_resources', (table) => {
        if (!hasResourceCategory) table.string('resource_category', 100).notNullable().defaultTo('Server Resources');
        if (!hasRequiredLevel) table.enum('required_level', ['Required', 'Optional']).notNullable().defaultTo('Required');
        if (!hasCategoryPurpose) table.text('category_purpose', 'longtext').nullable();
        if (!hasItemNo) table.integer('item_no').nullable();
        if (!hasQuantity) table.string('quantity', 100).nullable();
        if (!hasConfiguration) table.text('configuration', 'longtext').nullable();
        if (!hasUsageDescription) table.text('usage_description', 'longtext').nullable();
    });

    const hasDescription = await knex.schema.hasColumn('deployment_resources', 'description');
    if (hasDescription && !hasUsageDescription) {
        await knex('deployment_resources')
            .whereNull('usage_description')
            .orWhere('usage_description', '')
            .update({ usage_description: knex.ref('description') });
    }

};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_resources');
    if (!hasTable) return;

    const hasResourceCategory = await knex.schema.hasColumn('deployment_resources', 'resource_category');
    const hasRequiredLevel = await knex.schema.hasColumn('deployment_resources', 'required_level');
    const hasCategoryPurpose = await knex.schema.hasColumn('deployment_resources', 'category_purpose');
    const hasItemNo = await knex.schema.hasColumn('deployment_resources', 'item_no');
    const hasQuantity = await knex.schema.hasColumn('deployment_resources', 'quantity');
    const hasConfiguration = await knex.schema.hasColumn('deployment_resources', 'configuration');
    const hasUsageDescription = await knex.schema.hasColumn('deployment_resources', 'usage_description');

    await knex.schema.alterTable('deployment_resources', (table) => {
        if (hasUsageDescription) table.dropColumn('usage_description');
        if (hasConfiguration) table.dropColumn('configuration');
        if (hasQuantity) table.dropColumn('quantity');
        if (hasItemNo) table.dropColumn('item_no');
        if (hasCategoryPurpose) table.dropColumn('category_purpose');
        if (hasRequiredLevel) table.dropColumn('required_level');
        if (hasResourceCategory) table.dropColumn('resource_category');
    });
};
