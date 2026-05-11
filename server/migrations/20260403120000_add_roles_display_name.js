/**
 * Optional user-visible label for roles. Canonical `roles.name` remains fixed for system roles
 * (e.g. LoggedInUser) while `display_name` can be edited for lists and member assignment UI.
 */

export const up = async function (knex) {
  await knex.schema.alterTable('roles', (table) => {
    table.string('display_name', 100).nullable();
  });
};

export const down = async function (knex) {
  await knex.schema.alterTable('roles', (table) => {
    table.dropColumn('display_name');
  });
};
