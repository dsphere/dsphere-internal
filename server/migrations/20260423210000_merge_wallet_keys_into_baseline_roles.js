/**
 * Wallet module: merge UI + page + API keys into built-in roles so the user menu, /wallet, and
 * role editor (when plan menu allows) match server/config/permissions.js catalog. LoggedInUser is
 * merged for all sessions; Admin keeps full API verbs.
 */

import {
    buildApiPermissionKey,
    LOGGED_IN_USER_ROLE_NAME,
    mergePermissionSets,
    PAGE_WALLET_ACCESS,
} from '../config/permissions.js';

const WALLET_KEYS_LOGGED_IN = [
    'UI_NAV_WALLET',
    PAGE_WALLET_ACCESS,
    buildApiPermissionKey('WALLET', 'READ'),
    buildApiPermissionKey('WALLET', 'EDIT'),
];

const mergeRole = async (knex, roleName, keys) => {
    const row = await knex('roles').where({ name: roleName }).first();
    if (!row) return;
    let perms = [];
    try {
        perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
    } catch {
        perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const merged = mergePermissionSets(perms, keys);
    await knex('roles')
        .where({ name: roleName })
        .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};

export const up = async function up(knex) {
    const adminKeys = mergePermissionSets(WALLET_KEYS_LOGGED_IN, [
        buildApiPermissionKey('WALLET', 'DELETE'),
    ]);
    await mergeRole(knex, 'Admin', adminKeys);
    await mergeRole(knex, LOGGED_IN_USER_ROLE_NAME, WALLET_KEYS_LOGGED_IN);
};

export const down = async function down() {
    // Intentional no-op: cannot safely strip without a snapshot of prior role JSON.
};
