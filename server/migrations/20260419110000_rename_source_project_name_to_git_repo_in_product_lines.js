/**
 * Rename product_lines.source_project_name to git_repo.
 * This field now stores the product Git repository URL/address.
 */
export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasGitRepo = await knex.schema.hasColumn('product_lines', 'git_repo');
    const hasSourceProjectName = await knex.schema.hasColumn('product_lines', 'source_project_name');

    if (!hasGitRepo) {
        await knex.schema.alterTable('product_lines', (table) => {
            table.string('git_repo', 500).nullable();
        });
    }

    if (hasSourceProjectName) {
        await knex.raw(`
            UPDATE product_lines
            SET git_repo = COALESCE(NULLIF(git_repo, ''), source_project_name)
            WHERE source_project_name IS NOT NULL
        `);
        await knex.schema.alterTable('product_lines', (table) => {
            table.dropColumn('source_project_name');
        });
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('product_lines');
    if (!hasTable) return;

    const hasGitRepo = await knex.schema.hasColumn('product_lines', 'git_repo');
    const hasSourceProjectName = await knex.schema.hasColumn('product_lines', 'source_project_name');

    if (!hasSourceProjectName) {
        await knex.schema.alterTable('product_lines', (table) => {
            table.string('source_project_name', 255).nullable();
        });
    }

    if (hasGitRepo) {
        await knex.raw(`
            UPDATE product_lines
            SET source_project_name = COALESCE(NULLIF(source_project_name, ''), git_repo)
            WHERE git_repo IS NOT NULL
        `);
        await knex.schema.alterTable('product_lines', (table) => {
            table.dropColumn('git_repo');
        });
    }
};
