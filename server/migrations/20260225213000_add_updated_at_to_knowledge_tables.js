export async function up(knex) {
    const hasCategoriesUpdatedAt = await knex.schema.hasColumn('knowledge_categories', 'updated_at');
    if (!hasCategoriesUpdatedAt) {
        await knex.schema.alterTable('knowledge_categories', function (table) {
            table.timestamp('updated_at').defaultTo(knex.fn.now());
        });
    }

    const hasTagsUpdatedAt = await knex.schema.hasColumn('knowledge_tags', 'updated_at');
    if (!hasTagsUpdatedAt) {
        await knex.schema.alterTable('knowledge_tags', function (table) {
            table.timestamp('updated_at').defaultTo(knex.fn.now());
        });
    }
}

export async function down(knex) {
    const hasCategoriesUpdatedAt = await knex.schema.hasColumn('knowledge_categories', 'updated_at');
    if (hasCategoriesUpdatedAt) {
        await knex.schema.alterTable('knowledge_categories', function (table) {
            table.dropColumn('updated_at');
        });
    }

    const hasTagsUpdatedAt = await knex.schema.hasColumn('knowledge_tags', 'updated_at');
    if (hasTagsUpdatedAt) {
        await knex.schema.alterTable('knowledge_tags', function (table) {
            table.dropColumn('updated_at');
        });
    }
}
