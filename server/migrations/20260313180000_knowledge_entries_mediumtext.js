/**
 * Knowledge entries: extend problem_description and solution to MEDIUMTEXT.
 * - Prevents save failures when content exceeds TEXT limit (~64KB).
 * - Existing data is preserved (MODIFY COLUMN does not truncate when enlarging).
 * - knowledge_versions columns aligned for version history.
 */

export const up = async function (knex) {
    try {
        await knex.raw('ALTER TABLE `knowledge_entries` DROP INDEX ft_knowledge_content');
    } catch (e) {
        if (e.code !== 'ER_CANT_DROP_FIELD_OR_KEY' && !/Unknown index/.test(e.message)) throw e;
    }

    await knex.raw(`
        ALTER TABLE \`knowledge_entries\`
        MODIFY COLUMN \`problem_description\` MEDIUMTEXT NULL,
        MODIFY COLUMN \`solution\` MEDIUMTEXT NULL
    `);

    await knex.raw(`
        CREATE FULLTEXT INDEX ft_knowledge_content
        ON knowledge_entries(title, problem_description, solution)
        WITH PARSER ngram
    `);

    await knex.raw(`
        ALTER TABLE \`knowledge_versions\`
        MODIFY COLUMN \`problem_description\` MEDIUMTEXT NULL,
        MODIFY COLUMN \`solution\` MEDIUMTEXT NULL,
        MODIFY COLUMN \`change_reason\` MEDIUMTEXT NULL
    `);
};

export const down = async function (knex) {
    try {
        await knex.raw('ALTER TABLE `knowledge_entries` DROP INDEX ft_knowledge_content');
    } catch (e) {
        if (e.code !== 'ER_CANT_DROP_FIELD_OR_KEY' && !/Unknown index/.test(e.message)) throw e;
    }

    await knex.raw(`
        ALTER TABLE \`knowledge_entries\`
        MODIFY COLUMN \`problem_description\` TEXT NULL,
        MODIFY COLUMN \`solution\` TEXT NULL
    `);

    await knex.raw(`
        CREATE FULLTEXT INDEX ft_knowledge_content
        ON knowledge_entries(title, problem_description, solution)
        WITH PARSER ngram
    `);

    await knex.raw(`
        ALTER TABLE \`knowledge_versions\`
        MODIFY COLUMN \`problem_description\` TEXT NULL,
        MODIFY COLUMN \`solution\` TEXT NULL,
        MODIFY COLUMN \`change_reason\` TEXT NULL
    `);
};
