/**
 * Restored ghost migration to satisfy Knex integrity check.
 * Original migration potentially attempted to fix ID types but was later superseded
 * by 20260131233239_fix_announcements_schema.js which recreates the table entirely.
 */

export const up = async function (_knex) {
    // No-op: This migration is restored only to fix "corrupt migration directory" error.
    // The functionality is covered by subsequent migrations.
};

export const down = async function (_knex) {
    // No-op
};
