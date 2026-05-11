/**
 * Create operation-platform independent auth tables.
 *
 * Tables:
 *   operation_platform_config       – DB-backed key/value config store (holds AES key)
 *   operation_platform_users        – platform admin users with AES-encrypted email
 *   operation_platform_login_codes  – transient email verification codes for login
 *
 * The AES-256 key is auto-generated and stored in operation_platform_config.
 */

import crypto from 'crypto';

// ── Migration ─────────────────────────────────────────────────────────────────

export const up = async function up(knex) {
    // 1. Create config store
    const hasConfig = await knex.schema.hasTable('operation_platform_config');
    if (!hasConfig) {
        await knex.schema.createTable('operation_platform_config', (table) => {
            table.increments('id').unsigned().primary();
            table.string('key_name', 100).notNullable().unique();
            table.text('value').notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
        });
    }

    // 2. Create users table
    const hasUsers = await knex.schema.hasTable('operation_platform_users');
    if (!hasUsers) {
        await knex.schema.createTable('operation_platform_users', (table) => {
            table.increments('id').unsigned().primary();
            // AES-256-CBC of normalized email — deterministic, used as lookup key
            table.string('email_encrypted', 512).notNullable().unique();
            table.string('display_name', 255).nullable();
            table.boolean('is_admin').notNullable().defaultTo(false);
            table.enum('status', ['active', 'inactive']).notNullable().defaultTo('active');
            table.string('password_hash', 255).nullable();
            table.string('salt', 255).nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
        });
    }

    // 3. Create login codes table
    const hasCodes = await knex.schema.hasTable('operation_platform_login_codes');
    if (!hasCodes) {
        await knex.schema.createTable('operation_platform_login_codes', (table) => {
            // Keyed by deterministic encrypted email — one active code per user
            table.string('email_encrypted', 512).primary();
            table.string('code', 10).notNullable();
            table.dateTime('expires_at').notNullable();
        });
    }

    // 4. Generate AES key if not present, store in config
    const existing = await knex('operation_platform_config').where({ key_name: 'email_aes_key' }).first();
    let aesKeyHex;
    if (existing) {
        aesKeyHex = existing.value;
    } else {
        aesKeyHex = crypto.randomBytes(32).toString('hex');
        await knex('operation_platform_config').insert({ key_name: 'email_aes_key', value: aesKeyHex });
    }
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('operation_platform_login_codes');
    await knex.schema.dropTableIfExists('operation_platform_users');
    await knex.schema.dropTableIfExists('operation_platform_config');
};
