import prisma from '../../utils/prisma.js';

/**
 * Deployment Records Service
 * Manages deployment records for sales projects
 */

const formatDeploymentRecord = (record) => {
    return {
        id: record.id.toString(),
        projectId: record.project_id.toString(),
        environment: record.environment,
        date: record.date ? record.date.toISOString().split('T')[0] : null,
        members: record.members || [],
        comments: record.comments || '',
        createdAt: record.created_at,
        updatedAt: record.updated_at
    };
};

/**
 * Get all deployment records for a specific project
 */
export const getDeploymentRecordsByProject = async (projectId, _tenantId) => {
    const project = await prisma.projects.findUnique({
        where: { id: parseInt(projectId, 10) },
        select: { tenant_id: true }
    });
    if (!project) return [];

    const records = await prisma.deployment_records.findMany({
        where: {
            project_id: parseInt(projectId, 10),
            tenant_id: project.tenant_id
        },
        orderBy: [
            { date: 'desc' },
            { created_at: 'desc' }
        ]
    });

    return records.map(formatDeploymentRecord);
};

/**
 * Get a single deployment record by ID
 */
export const getDeploymentRecordById = async (id, tenantId) => {
    const record = await prisma.deployment_records.findUnique({
        where: { id: parseInt(id), tenant_id: tenantId }
    });

    if (!record) {
        throw new Error('Deployment record not found');
    }

    return formatDeploymentRecord(record);
};

/**
 * Create a new deployment record
 */
export const createDeploymentRecord = async (data) => {
    const { projectId, environment, date, members, comments } = data;

    const record = await prisma.deployment_records.create({
        data: {
            project_id: parseInt(projectId),
            environment: environment,
            date: date ? new Date(date) : null,
            members: members || [],
            comments: comments || ''
        }
    });

    return formatDeploymentRecord(record);
};

/**
 * Update an existing deployment record
 */
export const updateDeploymentRecord = async (id, data) => {
    const { environment, date, members, comments } = data;

    const updateData = {};

    if (environment !== undefined) {
        updateData.environment = environment;
    }
    if (date !== undefined) {
        updateData.date = date ? new Date(date) : null;
    }
    if (members !== undefined) {
        updateData.members = members || [];
    }
    if (comments !== undefined) {
        updateData.comments = comments || '';
    }

    const record = await prisma.deployment_records.update({
        where: { id: parseInt(id) },
        data: updateData
    });

    return formatDeploymentRecord(record);
};

/**
 * Delete a deployment record
 */
export const deleteDeploymentRecord = async (id, tenantId) => {
    const record = await prisma.deployment_records.findUnique({
        where: { id: parseInt(id), tenant_id: tenantId }
    });

    if (!record) {
        throw new Error('Deployment record not found');
    }

    await prisma.deployment_records.delete({
        where: { id: parseInt(id), tenant_id: tenantId }
    });

    return { message: 'Deployment record deleted successfully' };
};
