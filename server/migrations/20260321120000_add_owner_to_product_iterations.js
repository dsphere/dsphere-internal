/**
 * Add optional iteration owner (负责人) — single assignee, stored with denormalized name for list display.
 */
export const up = async function (knex) {
    const hasOwnerId = await knex.schema.hasColumn('product_iterations', 'owner_id');
    if (!hasOwnerId) {
        await knex.schema.alterTable('product_iterations', (table) => {
            table.string('owner_id', 64).nullable().comment('Primary responsible member id');
            table.string('owner_name', 255).nullable().comment('Owner display name snapshot');
        });
    }
};

export const down = async function (knex) {
    const hasOwnerId = await knex.schema.hasColumn('product_iterations', 'owner_id');
    if (hasOwnerId) {
        await knex.schema.alterTable('product_iterations', (table) => {
            table.dropColumn('owner_id');
            table.dropColumn('owner_name');
        });
    }
};
