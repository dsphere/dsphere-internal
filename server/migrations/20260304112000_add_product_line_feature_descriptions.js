/**
 * Add new optional description fields for product line features.
 * This keeps feature metadata in the same table without changing existing APIs.
 */
export const up = async function (knex) {
    const hasProductPageDescription = await knex.schema.hasColumn('product_line_features', 'product_page_description');
    if (!hasProductPageDescription) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.text('product_page_description').nullable().comment('Product page description');
        });
    }

    const hasSubMenu = await knex.schema.hasColumn('product_line_features', 'sub_menu');
    if (!hasSubMenu) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.string('sub_menu', 255).nullable().comment('Sub menu name');
        });
    }

    const hasSubMenuDescription = await knex.schema.hasColumn('product_line_features', 'sub_menu_description');
    if (!hasSubMenuDescription) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.text('sub_menu_description').nullable().comment('Sub menu description');
        });
    }
};

export const down = async function (knex) {
    const hasSubMenuDescription = await knex.schema.hasColumn('product_line_features', 'sub_menu_description');
    if (hasSubMenuDescription) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.dropColumn('sub_menu_description');
        });
    }

    const hasSubMenu = await knex.schema.hasColumn('product_line_features', 'sub_menu');
    if (hasSubMenu) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.dropColumn('sub_menu');
        });
    }

    const hasProductPageDescription = await knex.schema.hasColumn('product_line_features', 'product_page_description');
    if (hasProductPageDescription) {
        await knex.schema.alterTable('product_line_features', function (table) {
            table.dropColumn('product_page_description');
        });
    }
};
