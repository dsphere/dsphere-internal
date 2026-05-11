/**
 * max_members is informational only; NULL means “unlimited” in product UI (e.g. subscription / operation platform).
 */

export const up = async function up(knex) {
    await knex.raw(`
        ALTER TABLE tenant_plans
        MODIFY COLUMN max_members int NULL DEFAULT NULL
        COMMENT 'Informational member cap for marketing; NULL = unlimited display'
    `);
};

export const down = async function down(knex) {
    await knex('tenant_plans').whereNull('max_members').update({ max_members: 10 });
    await knex.raw(`
        ALTER TABLE tenant_plans
        MODIFY COLUMN max_members int NOT NULL DEFAULT 10
    `);
};
