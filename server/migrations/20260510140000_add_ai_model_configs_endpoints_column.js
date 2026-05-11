/**
 * Add `endpoints` JSON column to `ai_model_configs` if it doesn't exist.
 * Safe to run multiple times — uses hasColumn check.
 *
 * Each existing row's endpoints will be seeded as a single default
 * endpoint tagged dialect='openai' using the legacy base_url.
 */

export async function up(knex) {
    const hasColumn = await knex.schema.hasColumn('ai_model_configs', 'endpoints');
    if (!hasColumn) {
        await knex.schema.alterTable('ai_model_configs', (t) => {
            t.json('endpoints')
                .nullable()
                .comment('Array of {dialect, base_url, is_default}. Consumers select by dialect.');
        });
    }

    // Seed existing rows that have no endpoints
    const [rows] = await knex.raw(`
        SELECT COUNT(*) as cnt
        FROM ai_model_configs
        WHERE endpoints IS NULL
    `);
    if (rows[0]?.cnt > 0) {
        await knex.raw(`
            UPDATE ai_model_configs
            SET endpoints = JSON_ARRAY(
                JSON_OBJECT(
                    'dialect', 'openai',
                    'base_url', COALESCE(base_url, ''),
                    'is_default', TRUE
                )
            )
            WHERE endpoints IS NULL
        `);
    }
}

export async function down(knex) {
    const hasColumn = await knex.schema.hasColumn('ai_model_configs', 'endpoints');
    if (hasColumn) {
        await knex.schema.alterTable('ai_model_configs', (t) => {
            t.dropColumn('endpoints');
        });
    }
}
