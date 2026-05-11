/**
 * Migration: Add Paused to tickets.status enum
 * Date: 2026-03-18 12:00:00
 * Description: Adds Paused status for tickets (暂停). Pause reason is recorded in ticket_events/progress.
 */

export const up = function (knex) {
  return knex.schema.alterTable('tickets', function (table) {
    table
      .enum('status', ['Open', 'In Progress', 'Pending Customer', 'Resolved', 'Closed', 'Paused'])
      .defaultTo('Open')
      .alter();
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('tickets', function (table) {
    table
      .enum('status', ['Open', 'In Progress', 'Pending Customer', 'Resolved', 'Closed'])
      .defaultTo('Open')
      .alter();
  });
};
