// Add notification_sent_at column to release_history for tracking whether
// a release notification email has been sent (one-time send protection).

export const up = function(knex) {
  return knex.schema.alterTable('release_history', (table) => {
    table.datetime('notification_sent_at').nullable().defaultTo(null);
  });
};

export const down = function(knex) {
  return knex.schema.alterTable('release_history', (table) => {
    table.dropColumn('notification_sent_at');
  });
};
