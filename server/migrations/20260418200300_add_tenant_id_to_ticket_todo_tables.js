/**
 * Phase 2 batch D — Add tenant_id to tickets, todos, teams, notifications tables:
 * tickets, ticket_comments, ticket_watchers, ticket_attachments, ticket_events,
 * ticket_feishu_groups, ticket_automation_module_watchers,
 * todos, todo_followups,
 * teams, notifications, chat_history, ai_chat_attachments,
 * saved_views, user_recent_items
 */

const TICKET_TODO_TABLES = [
    'tickets',
    'ticket_comments',
    'ticket_watchers',
    'ticket_attachments',
    'ticket_events',
    'ticket_feishu_groups',
    'ticket_automation_module_watchers',
    'todos',
    'todo_followups',
    'teams',
    'notifications',
    'chat_history',
    'ai_chat_attachments',
    'saved_views',
    'user_recent_items',
];

export const up = async function up(knex) {
    for (const tableName of TICKET_TODO_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (hasCol) continue;

        const hasId = await knex.schema.hasColumn(tableName, 'id');
        await knex.schema.alterTable(tableName, (table) => {
            const col = table.string('tenant_id', 36).nullable();
            if (hasId) col.after('id');
            table.index(['tenant_id'], `idx_${tableName}_tenant_id`);
        });
    }
};

export const down = async function down(knex) {
    for (const tableName of TICKET_TODO_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (!hasCol) continue;
        await knex.schema.alterTable(tableName, (table) => {
            table.dropIndex(['tenant_id'], `idx_${tableName}_tenant_id`);
            table.dropColumn('tenant_id');
        });
    }
};
