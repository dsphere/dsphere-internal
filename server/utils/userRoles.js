import knex from './db.js';

export const normalizeRoleName = (name) => String(name || '').trim().toLowerCase();

export const getUserRoleNames = async (userId) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) return [];
    const user = await knex('users').select('role_ids').where('id', uid).first();
    if (!user?.role_ids) return [];
    let ids = user.role_ids;
    try {
        ids = typeof ids === 'string' ? JSON.parse(ids) : ids;
    } catch {
        ids = [];
    }
    if (!Array.isArray(ids)) ids = typeof ids === 'number' ? [ids] : [];
    if (ids.length === 0) return [];
    const roles = await knex('roles').whereIn('id', ids).select('name');
    return roles.map((r) => String(r.name || '').trim()).filter(Boolean);
};

export const hasRoleName = (roleNames, roleName) => {
    const target = normalizeRoleName(roleName);
    if (!target) return false;
    return (Array.isArray(roleNames) ? roleNames : []).some((name) => normalizeRoleName(name) === target);
};
