// server/migrations/20260418140003_create_ao_task_messages.js
// V3.1: + tenant_id
export function up(knex) {
    return knex.schema.createTable('ao_task_messages', (t) => {
        t.bigIncrements('id');
        t.string('tenant_id', 36).nullable();           // V3.1
        t.string('task_id', 36).notNullable();
        t.string('run_id', 36).notNullable();
        t.integer('seq').notNullable();
        t.enum('msg_type', [
            'assistant', 'user', 'system', 'result',
            'tool_use', 'tool_result', 'progress'
        ]).notNullable();
        t.json('content_json').notNullable();
        t.datetime('created_at').defaultTo(knex.fn.now());
        t.index(['tenant_id'], 'idx_ao_task_messages_tenant_id');     // V3.1
        t.index(['task_id', 'seq']);
        t.index('run_id');
    });
}

export function down(knex) {
    return knex.schema.dropTableIfExists('ao_task_messages');
}
