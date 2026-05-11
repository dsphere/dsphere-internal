/**
 * Migration: Add composite index for agentic_workspace_executions (task_id, created_at)
 * 
 * Optimizes the listExecutionsByTask query which filters by task_id and orders by created_at DESC.
 */
export const up = function(knex) {
    return knex.schema.alterTable('agentic_workspace_executions', (table) => {
        table.index(['task_id', 'created_at'], 'idx_agentic_workspace_executions_task_created');
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('agentic_workspace_executions', (table) => {
        table.dropIndex(['task_id', 'created_at'], 'idx_agentic_workspace_executions_task_created');
    });
};
