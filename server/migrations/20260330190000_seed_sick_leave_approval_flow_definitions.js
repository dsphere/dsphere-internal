/**
 * Sick leave uses the same human-task chain shape as annual leave (supervisor_chain → role steps).
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('approval_flow_definitions');
    if (!hasTable) return;

    const existing = await knex('approval_flow_definitions')
        .where({ flow_key: 'sick_leave', is_active: true })
        .first();
    if (existing) return;

    const leaveRow = await knex('approval_flow_definitions')
        .where({ flow_key: 'leave', is_active: true })
        .orderBy('version', 'desc')
        .first();

    const steps = leaveRow?.steps_json
        ? typeof leaveRow.steps_json === 'string'
            ? leaveRow.steps_json
            : JSON.stringify(leaveRow.steps_json)
        : JSON.stringify([
              { kind: 'supervisor_chain', maxDepth: 10 },
              { kind: 'role', roleKey: 'Accountant' },
              { kind: 'role', roleKey: 'Admin' }
          ]);

    const maxRow = await knex('approval_flow_definitions').where('flow_key', 'sick_leave').max('version as maxv').first();
    const nextVersion = (Number(maxRow?.maxv) || 0) + 1;

    await knex('approval_flow_definitions').insert({
        flow_key: 'sick_leave',
        version: nextVersion,
        steps_json: steps,
        is_active: true,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now()
    });
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('approval_flow_definitions');
    if (!hasTable) return;
    await knex('approval_flow_definitions').where('flow_key', 'sick_leave').delete();
}
