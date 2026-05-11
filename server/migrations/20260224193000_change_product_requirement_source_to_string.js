export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('product_requirements');
    if (!hasTable) return;

    await knex.schema.alterTable('product_requirements', (table) => {
        table.string('source', 255).notNullable().defaultTo('Internal').alter();
    });
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('product_requirements');
    if (!hasTable) return;

    await knex.schema.alterTable('product_requirements', (table) => {
        table.enu('source', ['Sales Project', 'Ticket', 'Internal']).notNullable().defaultTo('Internal').alter();
    });
};
