/**
 * Add ao_tasks.agent_type so the orchestrator runtime can dispatch to
 * different code-agent backends (claude_code, cursor, ...).
 *
 * Column is VARCHAR(64) nullable with default 'claude_code'; the UPDATE
 * backfills any pre-existing row so the leasing poller treats legacy tasks
 * as Claude (matches pre-iteration behavior, see iteration plan risk 3).
 */

export async function up(knex) {
    const hasColumn = await knex.schema.hasColumn('ao_tasks', 'agent_type');
    if (!hasColumn) {
        await knex.schema.alterTable('ao_tasks', (t) => {
            t.string('agent_type', 64).nullable().defaultTo('claude_code');
        });
    }
    await knex('ao_tasks')
        .whereNull('agent_type')
        .update({ agent_type: 'claude_code' });
}

export async function down(knex) {
    const hasColumn = await knex.schema.hasColumn('ao_tasks', 'agent_type');
    if (hasColumn) {
        await knex.schema.alterTable('ao_tasks', (t) => {
            t.dropColumn('agent_type');
        });
    }
}
