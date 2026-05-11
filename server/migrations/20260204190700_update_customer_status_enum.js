/**
 * Migration: Update customer status enum
 * Date: 2026-02-04 19:07:00
 * Description: Adds Competitor and Misleads to customer status enum
 */

export const up = function (knex) {
    return knex.schema.alterTable('customers', function (table) {
        table.enum('status', ['New', 'Active', 'Prospect', 'Churned', 'InActive', 'Competitor', 'Misleads'])
            .defaultTo('New')
            .alter();
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('customers', function (table) {
        table.enum('status', ['New', 'Active', 'Prospect', 'Churned', 'InActive'])
            .defaultTo('New')
            .alter();
    });
};
