/**
 * Retire legacy approval flow storage. BPM definitions are the sole source of truth.
 */
export const up = async function up(knex) {
    await knex.schema.dropTableIfExists('approval_flow_definitions');
};

export const down = async function down(knex) {
    const exists = await knex.schema.hasTable('approval_flow_definitions');
    if (exists) return;
    await knex.schema.createTable('approval_flow_definitions', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).nullable().index('idx_approval_flow_definitions_tenant_id');
        table.string('flow_key', 64).notNullable();
        table.integer('version').notNullable().defaultTo(1);
        table.json('steps_json').notNullable();
        table.boolean('is_active').notNullable().defaultTo(true);
        table.integer('published_by_user_id').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.unique(['flow_key', 'version'], { indexName: 'uq_approval_flow_definitions_key_version' });
        table.index(['flow_key', 'is_active'], 'idx_approval_flow_definitions_key_active');
        table
            .foreign('published_by_user_id', 'approval_flow_definitions_published_by_user_fk')
            .references('users.id')
            .onDelete('SET NULL');
    });
};
