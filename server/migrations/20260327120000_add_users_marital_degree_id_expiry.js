/**
 * HRM: persist marital status, academic degree, and Chinese ID card expiry on users.
 */
export const up = async function (knex) {
    if (!(await knex.schema.hasTable('users'))) return;

    if (!(await knex.schema.hasColumn('users', 'marital_status'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('marital_status', 100).nullable();
        });
    }
    if (!(await knex.schema.hasColumn('users', 'degree'))) {
        await knex.schema.alterTable('users', (table) => {
            table.string('degree', 100).nullable();
        });
    }
    if (!(await knex.schema.hasColumn('users', 'id_expiry_date'))) {
        await knex.schema.alterTable('users', (table) => {
            table.date('id_expiry_date').nullable();
        });
    }
};

export const down = async function (knex) {
    if (!(await knex.schema.hasTable('users'))) return;

    if (await knex.schema.hasColumn('users', 'id_expiry_date')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('id_expiry_date');
        });
    }
    if (await knex.schema.hasColumn('users', 'degree')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('degree');
        });
    }
    if (await knex.schema.hasColumn('users', 'marital_status')) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('marital_status');
        });
    }
};
