// Add follower_ids JSON column to support multiple task followers.
export const up = async (knex) => {
    const hasFollowerIds = await knex.schema.hasColumn('rd_tasks', 'follower_ids');
    if (!hasFollowerIds) {
        await knex.schema.table('rd_tasks', (table) => {
            table.json('follower_ids').nullable().after('assigned_to');
        });
    }
};

export const down = async (knex) => {
    const hasFollowerIds = await knex.schema.hasColumn('rd_tasks', 'follower_ids');
    if (hasFollowerIds) {
        await knex.schema.table('rd_tasks', (table) => {
            table.dropColumn('follower_ids');
        });
    }
};
