// server/migrations/20260418140007_create_skill_task_bindings.js
// V3.1: + tenant_id (binding scope per tenant; NULL = global default)
export function up(knex) {
    return knex.schema.createTable('skill_task_bindings', (t) => {
        t.bigIncrements('id');
        t.string('tenant_id', 36).nullable();           // V3.1: NULL = global default, otherwise tenant-specific override
        t.string('task_type', 64).notNullable();
        t.string('skill_id', 36).notNullable();
        t.enum('binding_kind', ['required', 'optional']).defaultTo('required');
        t.enum('scope', ['skill', 'plugin']).defaultTo('skill');
        t.integer('priority').defaultTo(0);
        t.tinyint('is_active').defaultTo(1);
        t.bigInteger('created_by').unsigned().notNullable();
        t.bigInteger('updated_by').unsigned().nullable();
        t.timestamps(true, true);
        // V3.1: unique within (tenant_id, task_type, skill_id) — same task_type+skill can be bound differently per tenant
        t.unique(['tenant_id', 'task_type', 'skill_id'], 'uq_skill_task_bindings_tenant_type_skill');
        t.index(['tenant_id'], 'idx_skill_task_bindings_tenant_id');     // V3.1
        t.index(['task_type', 'is_active']);
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('skill_task_bindings');
}
