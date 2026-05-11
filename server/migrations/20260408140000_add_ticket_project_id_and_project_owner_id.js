/**
 * PRD 055 v1.1: optional link from tickets to sales projects; project owner (项目负责人) on projects.
 * FK types match referenced columns (signed INT for users.id / projects.id).
 */

export const up = async function (knex) {
    const hasOwner = await knex.schema.hasColumn('projects', 'owner_id');
    if (!hasOwner) {
        await knex.schema.alterTable('projects', (table) => {
            table.integer('owner_id').nullable().comment('Sales project owner / 项目负责人 (PRD 055 v1.1)');
            table.index(['owner_id'], 'idx_projects_owner_id');
            table
                .foreign('owner_id', 'projects_owner_id_fk')
                .references('id')
                .inTable('users')
                .onDelete('SET NULL');
        });
    }

    const hasProjectId = await knex.schema.hasColumn('tickets', 'project_id');
    if (!hasProjectId) {
        await knex.schema.alterTable('tickets', (table) => {
            table.integer('project_id').nullable().comment('Optional sales project; must match customer (app validation)');
            table.index(['project_id'], 'idx_tickets_project_id');
            table.index(['project_id', 'status'], 'idx_tickets_project_id_status');
            table.index(['customer_id', 'project_id'], 'idx_tickets_customer_project_id');
            table
                .foreign('project_id', 'tickets_project_id_fk')
                .references('id')
                .inTable('projects')
                .onDelete('SET NULL');
        });
    }
};

export const down = async function (knex) {
    if (await knex.schema.hasColumn('tickets', 'project_id')) {
        await knex.schema.alterTable('tickets', (table) => {
            table.dropForeign(['project_id'], 'tickets_project_id_fk');
            table.dropIndex(['customer_id', 'project_id'], 'idx_tickets_customer_project_id');
            table.dropIndex(['project_id', 'status'], 'idx_tickets_project_id_status');
            table.dropIndex(['project_id'], 'idx_tickets_project_id');
            table.dropColumn('project_id');
        });
    }
    if (await knex.schema.hasColumn('projects', 'owner_id')) {
        await knex.schema.alterTable('projects', (table) => {
            table.dropForeign(['owner_id'], 'projects_owner_id_fk');
            table.dropIndex(['owner_id'], 'idx_projects_owner_id');
            table.dropColumn('owner_id');
        });
    }
};
