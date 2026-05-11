export async function up(knex) {
    const hasTable = await knex.schema.hasTable('forum_posts');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('forum_posts', 'view_count');
    if (!hasColumn) {
        await knex.schema.alterTable('forum_posts', function (table) {
            table.integer('view_count').notNullable().defaultTo(0);
            table.index(['view_count'], 'idx_forum_posts_view_count');
        });
    }
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('forum_posts');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('forum_posts', 'view_count');
    if (hasColumn) {
        await knex.schema.alterTable('forum_posts', function (table) {
            table.dropIndex(['view_count'], 'idx_forum_posts_view_count');
            table.dropColumn('view_count');
        });
    }
}
