/**
 * Seed `expense` flow definition (manager chain depth 1 + Accountant) for milestone 3b.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('approval_flow_definitions');
    if (!hasTable) return;

    const existing = await knex('approval_flow_definitions')
        .where({ flow_key: 'expense', is_active: true })
        .first();
    if (existing) return;

    const steps = [
        { kind: 'supervisor_chain', maxDepth: 1 },
        { kind: 'role', roleKey: 'Accountant' }
    ];

    const maxRow = await knex('approval_flow_definitions').where('flow_key', 'expense').max('version as maxv').first();
    const nextVersion = (Number(maxRow?.maxv) || 0) + 1;

    await knex('approval_flow_definitions').insert({
        flow_key: 'expense',
        version: nextVersion,
        steps_json: JSON.stringify(steps),
        is_active: true,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now()
    });
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('approval_flow_definitions');
    if (!hasTable) return;
    await knex('approval_flow_definitions').where('flow_key', 'expense').delete();
}
