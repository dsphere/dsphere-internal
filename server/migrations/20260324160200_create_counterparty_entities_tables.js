/**
 * Counterparty entities + accounts (053); FKs on employee_loan_advances.
 * Grants API_COUNTERPARTY_* to Admin and Accountant roles.
 */

import { buildApiPermissionKey, generateFullApiPermissionCatalog } from '../config/permissions.js';

const COUNTERPARTY_KEYS = ['READ', 'EDIT', 'DELETE'].map((v) => buildApiPermissionKey('COUNTERPARTY', v));

async function mergeRolePermissions(knex, roleName, keysToAdd) {
    const row = await knex('roles').where({ name: roleName }).first();
    if (!row) return;
    let perms = row.permissions;
    try {
        perms = typeof perms === 'string' ? JSON.parse(perms) : perms || [];
    } catch {
        perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const merged = [...new Set([...perms.map((x) => String(x)), ...keysToAdd])];
    await knex('roles')
        .where({ name: roleName })
        .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
}

export async function up(knex) {
    if (!(await knex.schema.hasTable('counterparty_entities'))) {
        await knex.schema.createTable('counterparty_entities', (table) => {
            table.increments('id').primary();
            table.string('entity_type', 32).notNullable().index();
            table.string('name', 255).notNullable();
            table.text('remark').notNullable();
            table.integer('created_by_user_id').notNullable().index();
            table.boolean('is_active').notNullable().defaultTo(true).index();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.foreign('created_by_user_id').references('id').inTable('users').onDelete('CASCADE');
        });
    }

    if (!(await knex.schema.hasTable('counterparty_accounts'))) {
        await knex.schema.createTable('counterparty_accounts', (table) => {
            table.increments('id').primary();
            // Must match UNSIGNED `counterparty_entities.id` from `increments()` (MySQL FK compatibility).
            table.integer('counterparty_entity_id').unsigned().notNullable().index();
            table.string('account_type', 16).notNullable();
            table.boolean('is_default').notNullable().defaultTo(false);
            table.boolean('is_active').notNullable().defaultTo(true);
            table.string('account_holder', 255).nullable();
            table.string('bank_name', 255).nullable();
            table.string('account_number', 255).nullable();
            table.string('alipay_logon_id', 255).nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table
                .foreign('counterparty_entity_id')
                .references('id')
                .inTable('counterparty_entities')
                .onDelete('RESTRICT');
            table.index(['counterparty_entity_id', 'is_active'], 'idx_cp_accounts_entity_active');
        });
    }

    const advTable = 'employee_loan_advances';
    const hasEntityCol = await knex.schema.hasColumn(advTable, 'counterparty_entity_id');
    if (!hasEntityCol) {
        await knex.schema.table(advTable, (table) => {
            table.integer('counterparty_entity_id').unsigned().nullable().index();
            table.integer('counterparty_account_id').unsigned().nullable().index();
        });
        await knex.schema.table(advTable, (table) => {
            table.foreign('counterparty_entity_id').references('id').inTable('counterparty_entities').onDelete('RESTRICT');
            table.foreign('counterparty_account_id').references('id').inTable('counterparty_accounts').onDelete('RESTRICT');
        });
    }

    // Ensure Admin has full API catalog (includes COUNTERPARTY from permissions.js).
    const admin = await knex('roles').where({ name: 'Admin' }).first();
    if (admin) {
        let perms = admin.permissions;
        try {
            perms = typeof perms === 'string' ? JSON.parse(perms) : perms || [];
        } catch {
            perms = [];
        }
        if (!Array.isArray(perms)) perms = [];
        const full = [...new Set([...perms.map((x) => String(x)), ...generateFullApiPermissionCatalog()])];
        await knex('roles').where({ name: 'Admin' }).update({
            permissions: JSON.stringify(full),
            updated_at: knex.fn.now()
        });
    }

    await mergeRolePermissions(knex, 'Accountant', COUNTERPARTY_KEYS);
}

export async function down(knex) {
    const advTable = 'employee_loan_advances';
    const hasEntityCol = await knex.schema.hasColumn(advTable, 'counterparty_entity_id');
    if (hasEntityCol) {
        await knex.schema.table(advTable, (table) => {
            table.dropForeign(['counterparty_entity_id']);
            table.dropForeign(['counterparty_account_id']);
        });
        await knex.schema.table(advTable, (table) => {
            table.dropColumn('counterparty_entity_id');
            table.dropColumn('counterparty_account_id');
        });
    }
    await knex.schema.dropTableIfExists('counterparty_accounts');
    await knex.schema.dropTableIfExists('counterparty_entities');
}
