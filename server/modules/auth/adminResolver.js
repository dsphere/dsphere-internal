import prisma from '../../utils/prisma.js';

const normalizeRoleIds = (roleIds) => {
    if (!roleIds) return [];
    if (Array.isArray(roleIds)) return roleIds.map((id) => Number(id)).filter(Boolean);
    if (typeof roleIds === 'number') return [roleIds];
    if (typeof roleIds === 'string') {
        try {
            const parsed = JSON.parse(roleIds);
            if (Array.isArray(parsed)) return parsed.map((id) => Number(id)).filter(Boolean);
        } catch {
            return [];
        }
    }
    return [];
};

/**
 * Role names for the user from DB.
 */
export const getUserRoleNames = async (userId) => {
    const id = Number(userId);
    if (!id) return [];
    const user = await prisma.users.findUnique({
        where: { id },
        select: { role_ids: true }
    });
    if (!user) return [];

    const roleIds = normalizeRoleIds(user.role_ids);
    if (roleIds.length === 0) return [];

    const roles = await prisma.roles.findMany({
        where: { id: { in: roleIds } },
        select: { name: true }
    });
    return roles.map((r) => r.name);
};
