import prisma from '../../utils/prisma.js';
import config from '../../config.js';

export const HR_ROLE_NAMES = new Set(['Admin', 'HR', 'HR_ADMIN', 'HR_MANAGER']);

export const parseRoleIds = (value) => {
    if (!value) return [];
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        if (Array.isArray(parsed)) {
            return parsed
                .map((item) => Number(item))
                .filter((item) => Number.isFinite(item));
        }
        return [];
    } catch {
        return [];
    }
};

export const dedupeByEmail = (items) => {
    const seen = new Set();
    const result = [];
    for (const item of items) {
        const email = String(item?.email || '').trim().toLowerCase();
        if (!email || seen.has(email)) continue;
        seen.add(email);
        result.push(item);
    }
    return result;
};

export const getHrmLink = () => `${config.appUrl}/hrm`;

export const listAdminAndHrRecipients = async () => {
    const [allUsers, roles] = await Promise.all([
        prisma.users.findMany({
            select: { id: true, name: true, email: true, role_ids: true }
        }),
        prisma.roles.findMany({
            where: { name: { in: Array.from(HR_ROLE_NAMES) } },
            select: { id: true, name: true }
        })
    ]);

    const hrRoleIds = new Set(
        roles
            .map((role) => Number(role.id))
            .filter((id) => Number.isFinite(id))
    );

    return allUsers.filter((user) => {
        const userRoleIds = parseRoleIds(user.role_ids);
        return userRoleIds.some((roleId) => hrRoleIds.has(roleId));
    });
};

export { prisma };
