import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';

const prisma = new PrismaClient();
const normalizeStringArray = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value.map((v) => String(v)).filter(Boolean);
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
        } catch {
            return value ? [value] : [];
        }
    }
    return [];
};

const parseJsonValue = (value, fallback) => {
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return fallback;
        }
    }
    return value;
};

const normalizeTechnicalDetails = (value) => {
    const parsed = parseJsonValue(value, {});
    const data = parsed && typeof parsed === 'object' ? parsed : {};
    return {
        backendBranch: String(data.backendBranch || ''),
        frontendBranch: String(data.frontendBranch || ''),
        gatewayVersion: String(data.gatewayVersion || ''),
        serverImageVersion: String(data.serverImageVersion || '')
    };
};

const normalizeBrowserClients = (value) => {
    const parsed = parseJsonValue(value, []);
    if (!Array.isArray(parsed)) return [];
    return parsed
        .map((item, index) => {
            if (!item || typeof item !== 'object') return null;
            return {
                id: String(item.id || `browser-${index + 1}`),
                version: String(item.version || ''),
                platform: ['Windows', 'Mac', 'Linux'].includes(item.platform) ? item.platform : 'Windows',
                clientFile: String(item.clientFile || '')
            };
        })
        .filter(Boolean);
};

const normalizeExtensions = (value) => {
    const parsed = parseJsonValue(value, []);
    if (!Array.isArray(parsed)) return [];
    return parsed
        .map((item, index) => {
            if (!item || typeof item !== 'object') return null;
            return {
                id: String(item.id || `extension-${index + 1}`),
                category: ['Biz Extension', 'Base Extension'].includes(item.category) ? item.category : 'Biz Extension',
                version: String(item.version || ''),
                gitlabBranch: String(item.gitlabBranch || ''),
                packageFile: String(item.packageFile || '')
            };
        })
        .filter(Boolean);
};

const normalizeReleaseTeam = (value) => {
    const parsed = parseJsonValue(value, {});
    const data = parsed && typeof parsed === 'object' ? parsed : {};
    return {
        member_ids: Array.isArray(data.member_ids) ? data.member_ids.map(String).filter(Boolean) : [],
        pm_ids: Array.isArray(data.pm_ids) ? data.pm_ids.map(Number).filter(Boolean) : [],
        frontend_ids: Array.isArray(data.frontend_ids) ? data.frontend_ids.map(Number).filter(Boolean) : [],
        backend_ids: Array.isArray(data.backend_ids) ? data.backend_ids.map(Number).filter(Boolean) : [],
        qa_ids: Array.isArray(data.qa_ids) ? data.qa_ids.map(Number).filter(Boolean) : [],
        ops_ids: Array.isArray(data.ops_ids) ? data.ops_ids.map(Number).filter(Boolean) : []
    };
};

const formatRelease = (release) => {
    if (!release) return release;
    return {
        ...release,
        legacy_issue_task_ids: normalizeStringArray(release.legacy_issue_task_ids),
        technical_details: normalizeTechnicalDetails(release.technical_details),
        browser_clients: normalizeBrowserClients(release.browser_clients),
        extensions: normalizeExtensions(release.extensions),
        deployment_nacos_config: release.deployment_nacos_config || '',
        deployment_nginx_config: release.deployment_nginx_config || '',
        release_team: normalizeReleaseTeam(release.release_team),
        iteration_id: release.iteration_id || null,
        status: release.status || 'planned',
        release_status: release.status || 'planned',
    };
};

// Get all release history records
export const getAllReleases = async (tenantId = null) => {
    const releases = await prisma.release_history.findMany({
        where: { tenant_id: tenantId },
        orderBy: {
            release_date: 'desc'
        }
    });
    return releases.map(formatRelease);
};

// Get release by ID
export const getReleaseById = async (id, tenantId = null) => {
    const release = await prisma.release_history.findUnique({
        where: { id, tenant_id: tenantId }
    });
    return formatRelease(release);
};

// Create new release
export const createRelease = async (data, _tenantId = null) => {
    const id = uuidv4();
    const sanitizedData = {
        ...data,
        release_date: data.release_date ? new Date(data.release_date) : undefined,
        manager_id: data.manager_id ? parseInt(data.manager_id, 10) : null,
        customer_ids: normalizeStringArray(data.customer_ids),
        prd_ids: normalizeStringArray(data.prd_ids),
        legacy_issue_task_ids: normalizeStringArray(data.legacy_issue_task_ids),
        technical_details: normalizeTechnicalDetails(data.technical_details),
        browser_clients: normalizeBrowserClients(data.browser_clients),
        extensions: normalizeExtensions(data.extensions),
        deployment_nacos_config: data.deployment_nacos_config || '',
        deployment_nginx_config: data.deployment_nginx_config || '',
        release_team: data.release_team ? normalizeReleaseTeam(data.release_team) : undefined
    };

    const created = await prisma.release_history.create({
        data: {
            id,
            ...sanitizedData,
            created_at: new Date()
        }
    });
    return formatRelease(created);
};

// Update release
export const updateRelease = async (id, data, _tenantId = null) => {
    const updateData = { ...data };

    if (data.release_date) {
        updateData.release_date = new Date(data.release_date);
    }

    if (data.manager_id !== undefined) {
        updateData.manager_id = data.manager_id ? parseInt(data.manager_id, 10) : null;
    }
    if (data.customer_ids !== undefined) {
        updateData.customer_ids = normalizeStringArray(data.customer_ids);
    }
    if (data.prd_ids !== undefined) {
        updateData.prd_ids = normalizeStringArray(data.prd_ids);
    }
    if (data.legacy_issue_task_ids !== undefined) {
        updateData.legacy_issue_task_ids = normalizeStringArray(data.legacy_issue_task_ids);
    }
    if (data.technical_details !== undefined) {
        updateData.technical_details = normalizeTechnicalDetails(data.technical_details);
    }
    if (data.browser_clients !== undefined) {
        updateData.browser_clients = normalizeBrowserClients(data.browser_clients);
    }
    if (data.extensions !== undefined) {
        updateData.extensions = normalizeExtensions(data.extensions);
    }
    if (data.deployment_nacos_config !== undefined) {
        updateData.deployment_nacos_config = data.deployment_nacos_config || '';
    }
    if (data.deployment_nginx_config !== undefined) {
        updateData.deployment_nginx_config = data.deployment_nginx_config || '';
    }
    if (data.release_team !== undefined) {
        updateData.release_team = normalizeReleaseTeam(data.release_team);
    }

    const updated = await prisma.release_history.update({
        where: { id },
        data: {
            ...updateData,
            updated_at: new Date()
        }
    });
    return formatRelease(updated);
};

// Delete release
export const deleteRelease = async (id, _tenantId = null) => {
    return await prisma.release_history.delete({
        where: { id }
    });
};

// Mark notification as sent
export const markNotificationSent = async (id, _tenantId = null) => {
    return await prisma.release_history.update({
        where: { id },
        data: { notification_sent_at: new Date() }
    });
};

// Search releases
export const searchReleases = async (searchTerm, tenantId = null) => {
    const releases = await prisma.release_history.findMany({
        where: {
            tenant_id: tenantId,
            OR: [
                { product_name: { contains: searchTerm } },
                { module_name: { contains: searchTerm } },
                { version: { contains: searchTerm } },
                { manager_name: { contains: searchTerm } },
                { release_notes: { contains: searchTerm } }
            ]
        },
        orderBy: {
            release_date: 'desc'
        }
    });
    return releases.map(formatRelease);
};
