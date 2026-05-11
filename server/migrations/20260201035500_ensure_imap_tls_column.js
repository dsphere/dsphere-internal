/**
 * Migration: Ensure imap_tls column exists in recruitment_settings
 * Date: 2026-02-01
 * Description: Adds imap_tls column if it doesn't exist
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('recruitment_settings');
    if (hasTable) {
        const hasColumn = await knex.schema.hasColumn('recruitment_settings', 'imap_tls');
        if (!hasColumn) {
            await knex.schema.alterTable('recruitment_settings', (table) => {
                table.boolean('imap_tls').defaultTo(true).after('imap_password');
            });
            console.log('✅ Added imap_tls column to recruitment_settings');
        } else {
            console.log('ℹ️  imap_tls column already exists');
        }

        // Also ensure mail_monitor_enabled exists
        const hasMonitorColumn = await knex.schema.hasColumn('recruitment_settings', 'mail_monitor_enabled');
        if (!hasMonitorColumn) {
            await knex.schema.alterTable('recruitment_settings', (table) => {
                table.boolean('mail_monitor_enabled').defaultTo(false);
            });
            console.log('✅ Added mail_monitor_enabled column to recruitment_settings');
        } else {
            console.log('ℹ️  mail_monitor_enabled column already exists');
        }
    } else {
        console.log('⚠️  recruitment_settings table does not exist');
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('recruitment_settings');
    if (hasTable) {
        const hasColumn = await knex.schema.hasColumn('recruitment_settings', 'imap_tls');
        if (hasColumn) {
            await knex.schema.alterTable('recruitment_settings', (table) => {
                table.dropColumn('imap_tls');
            });
        }

        const hasMonitorColumn = await knex.schema.hasColumn('recruitment_settings', 'mail_monitor_enabled');
        if (hasMonitorColumn) {
            await knex.schema.alterTable('recruitment_settings', (table) => {
                table.dropColumn('mail_monitor_enabled');
            });
        }
    }
};
