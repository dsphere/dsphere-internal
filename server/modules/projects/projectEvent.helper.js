import prisma from '../../utils/prisma.js';

export const stripHtml = (value = '') => String(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export const truncateText = (value = '', max = 180) => {
    const text = stripHtml(value);
    if (!text) return '-';
    return text.length > max ? `${text.slice(0, max)}...` : text;
};

export const escapeHtml = (value = '') =>
    String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

export const getRequestActor = (req) => {
    const raw = req?.headers?.['x-user-name'] || req?.headers?.['x-user-id'] || 'System';
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value) return 'System';
    try {
        return decodeURIComponent(String(value));
    } catch {
        return String(value);
    }
};

export const createProjectEventEntry = async (projectId, { type, description, actor }, tenantId) => {
    await prisma.$transaction(async (tx) => {
        await tx.project_events.create({
            data: {
                project_id: Number(projectId),
                type: type || 'Update',
                description,
                created_by: actor || 'System',
                tenant_id: tenantId
            }
        });

        await tx.projects.update({
            where: { id: Number(projectId), tenant_id: tenantId },
            data: { updated_at: new Date() }
        });
    });
};
