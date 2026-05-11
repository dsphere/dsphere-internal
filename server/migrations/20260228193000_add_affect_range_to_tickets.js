export const up = async function (knex) {
  const hasTickets = await knex.schema.hasTable('tickets');
  if (!hasTickets) return;

  const hasColumn = await knex.schema.hasColumn('tickets', 'affect_range');
  if (!hasColumn) {
    await knex.schema.alterTable('tickets', (table) => {
      table.string('affect_range', 64).nullable();
    });
  }
};

export const down = async function (knex) {
  const hasTickets = await knex.schema.hasTable('tickets');
  if (!hasTickets) return;

  const hasColumn = await knex.schema.hasColumn('tickets', 'affect_range');
  if (hasColumn) {
    await knex.schema.alterTable('tickets', (table) => {
      table.dropColumn('affect_range');
    });
  }
};
