/**
 * Migration: Add workspace_type column to agentic_workspaces table
 * 
 * Adds a workspace_type field to distinguish between 'rdtask' and 'generic' workspace types.
 * - 'rdtask': Allows linking RD tasks, requires product line and source project configuration
 * - 'generic': General purpose workspace for ad-hoc tasks
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('agentic_workspaces', 'workspace_type');
    if (!hasColumn) {
        await knex.schema.alterTable('agentic_workspaces', (table) => {
            table.string('workspace_type', 32).notNullable().defaultTo('generic').after('name');
        });
    }

    const [indexes] = await knex.raw(`SHOW INDEX FROM agentic_workspaces WHERE Key_name = 'idx_agentic_workspaces_type'`);
    if (!indexes || indexes.length === 0) {
        await knex.schema.alterTable('agentic_workspaces', (table) => {
            table.index('workspace_type', 'idx_agentic_workspaces_type');
        });
    }
};

export const down = async function (knex) {
    const [indexes] = await knex.raw(`SHOW INDEX FROM agentic_workspaces WHERE Key_name = 'idx_agentic_workspaces_type'`);
    if (indexes && indexes.length > 0) {
        await knex.schema.alterTable('agentic_workspaces', (table) => {
            table.dropIndex('workspace_type', 'idx_agentic_workspaces_type');
        });
    }

    const hasColumn = await knex.schema.hasColumn('agentic_workspaces', 'workspace_type');
    if (hasColumn) {
        await knex.schema.alterTable('agentic_workspaces', (table) => {
            table.dropColumn('workspace_type');
        });
    }
};
