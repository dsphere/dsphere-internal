// Add notification_sent_at to product_iterations for tracking iteration release notification status
export const up = function(knex) {
    return knex.schema.alterTable('product_iterations', (table) => {
        table.datetime('notification_sent_at').nullable().defaultTo(null);
    });
};

export const down = function(knex) {
    return knex.schema.alterTable('product_iterations', (table) => {
        table.dropColumn('notification_sent_at');
    });
};
