/**
 * Human-task approval flow definitions (versioned JSON steps).
 * Runtime instances snapshot definition version; edits apply to new instances only.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  await knex.schema.createTable('approval_flow_definitions', function (table) {
    table.increments('id').primary();
    table.string('flow_key', 64).notNullable();
    table.integer('version').notNullable().defaultTo(1);
    table.json('steps_json').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.datetime('created_at').defaultTo(knex.fn.now());
    table.datetime('updated_at').defaultTo(knex.fn.now());

    table.unique(['flow_key', 'version'], 'uq_approval_flow_definitions_key_version');
    table.index(['flow_key', 'is_active'], 'idx_approval_flow_definitions_key_active');
  });

  const defaultSteps = [
    { kind: 'supervisor_chain', maxDepth: 10 },
    { kind: 'role', roleKey: 'Accountant' },
    { kind: 'role', roleKey: 'Admin' }
  ];

  await knex('approval_flow_definitions').insert({
    flow_key: 'leave',
    version: 1,
    steps_json: JSON.stringify(defaultSteps),
    is_active: true,
    created_at: knex.fn.now(),
    updated_at: knex.fn.now()
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('approval_flow_definitions');
}
