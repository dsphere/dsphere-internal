/**
 * AI Model Endpoints JSON — Slice 1 Task 1.1
 *
 * Adds `endpoints` JSON column to `ai_model_configs`. Each row's existing
 * `base_url` is seeded as a single default endpoint tagged dialect='openai'.
 * The legacy `base_url` column is retained: it mirrors the default endpoint's
 * URL so old SQL callers and legacy code paths stay alive during cutover.
 *
 * Spec: docs/superpowers/specs/2026-04-22-ai-model-endpoints-json-design.md §2.4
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

export async function down(knex) {
    const hasColumn = await knex.schema.hasColumn('ai_model_configs', 'endpoints');
    if (hasColumn) {
        await knex.schema.alterTable('ai_model_configs', (t) => {
            t.dropColumn('endpoints');
        });
    }
}
