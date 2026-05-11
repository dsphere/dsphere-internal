/**
 * Add product_line_git_repos to support multiple Git repos per product line.
 * Backfills existing product_lines.git_repo into the new child table.
 */
export const up = async function (knex) {
    const hasProductLines = await knex.schema.hasTable('product_lines');
    if (!hasProductLines) return;

    const hasGitRepoTable = await knex.schema.hasTable('product_line_git_repos');
    if (!hasGitRepoTable) {
        await knex.schema.createTable('product_line_git_repos', (table) => {
            table.bigIncrements('id').primary();
            table.string('product_line_id', 36).notNullable().index('idx_product_line_git_repos_product_line_id');
            table.string('git_repo', 500).notNullable();
            table.text('description').nullable();
            table.integer('sort_order').notNullable().defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.foreign('product_line_id', 'product_line_git_repos_product_line_fk').references('id').inTable('product_lines').onDelete('CASCADE');
            table.index(['product_line_id', 'sort_order'], 'idx_product_line_git_repos_sort_order');
        });
    }

    await knex.raw(`
        INSERT INTO product_line_git_repos (product_line_id, git_repo, description, sort_order, created_at, updated_at)
        SELECT pl.id, pl.git_repo, NULL, 0, NOW(), NOW()
        FROM product_lines pl
        LEFT JOIN product_line_git_repos plgr
            ON plgr.product_line_id = pl.id
           AND plgr.sort_order = 0
        WHERE pl.git_repo IS NOT NULL
          AND TRIM(pl.git_repo) <> ''
          AND plgr.id IS NULL
    `);
};

export const down = async function (knex) {
    const hasProductLines = await knex.schema.hasTable('product_lines');
    const hasGitRepoTable = await knex.schema.hasTable('product_line_git_repos');
    if (!hasGitRepoTable) return;

    if (hasProductLines) {
        const hasGitRepoColumn = await knex.schema.hasColumn('product_lines', 'git_repo');
        if (hasGitRepoColumn) {
            await knex.raw(`
                UPDATE product_lines pl
                LEFT JOIN (
                    SELECT ranked.product_line_id, ranked.git_repo
                    FROM product_line_git_repos ranked
                    INNER JOIN (
                        SELECT product_line_id, MIN(sort_order) AS min_sort_order
                        FROM product_line_git_repos
                        GROUP BY product_line_id
                    ) so
                        ON so.product_line_id = ranked.product_line_id
                       AND so.min_sort_order = ranked.sort_order
                    INNER JOIN (
                        SELECT product_line_id, sort_order, MIN(id) AS min_id
                        FROM product_line_git_repos
                        GROUP BY product_line_id, sort_order
                    ) mi
                        ON mi.product_line_id = ranked.product_line_id
                       AND mi.sort_order = ranked.sort_order
                       AND mi.min_id = ranked.id
                ) first_repo
                    ON first_repo.product_line_id = pl.id
                SET pl.git_repo = first_repo.git_repo
            `);
        }
    }

    await knex.schema.dropTableIfExists('product_line_git_repos');
};
