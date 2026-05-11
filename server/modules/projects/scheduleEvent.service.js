import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

/**
 * Project Schedule Events Service
 * Manages calendar events and milestones for sales projects
 */

const formatScheduleEvent = (event) => {
    return {
        id: event.id.toString(),
        projectId: event.project_id.toString(),
        title: event.title,
        type: event.type,
        start_date: event.start_date ? event.start_date.toISOString().split('T')[0] : null,
        end_date: event.end_date ? event.end_date.toISOString().split('T')[0] : null,
        description: event.description || '',
        createdAt: event.created_at,
        updatedAt: event.updated_at
    };
};

/**
 * Get all schedule events for a specific project
 */
export const getScheduleEventsByProject = async (projectId, tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'getScheduleEventsByProject');
    const events = await prisma.project_schedule_events.findMany({
        where: { project_id: parseInt(projectId), tenant_id: safeTenantId },
        orderBy: [
            { start_date: 'asc' },
            { created_at: 'desc' }
        ]
    });

    return events.map(formatScheduleEvent);
};

/**
 * Get a single schedule event by ID
 */
export const getScheduleEventById = async (id, tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'getScheduleEventById');
    const event = await prisma.project_schedule_events.findUnique({
        where: { id: parseInt(id), tenant_id: safeTenantId }
    });

    if (!event) {
        throw new Error('Schedule event not found');
    }

    return formatScheduleEvent(event);
};

/**
 * Create a new schedule event
 */
export const createScheduleEvent = async (data, tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'createScheduleEvent');
    const { projectId, title, type, start_date, end_date, description } = data;

    const event = await prisma.project_schedule_events.create({
        data: {
            project_id: parseInt(projectId),
            tenant_id: safeTenantId,
            title: title,
            type: type || 'Other',
            start_date: new Date(start_date),
            end_date: end_date ? new Date(end_date) : null,
            description: description || ''
        }
    });

    return formatScheduleEvent(event);
};

/**
 * Update an existing schedule event
 */
export const updateScheduleEvent = async (id, data, tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'updateScheduleEvent');
    const { title, type, start_date, end_date, description } = data;

    const updateData = {};

    if (title !== undefined) {
        updateData.title = title;
    }
    if (type !== undefined) {
        updateData.type = type;
    }
    if (start_date !== undefined) {
        updateData.start_date = new Date(start_date);
    }
    if (end_date !== undefined) {
        updateData.end_date = end_date ? new Date(end_date) : null;
    }
    if (description !== undefined) {
        updateData.description = description || '';
    }

    const event = await prisma.project_schedule_events.update({
        where: { id: parseInt(id), tenant_id: safeTenantId },
        data: updateData
    });

    return formatScheduleEvent(event);
};

/**
 * Delete a schedule event
 */
export const deleteScheduleEvent = async (id, tenantId) => {
    const safeTenantId = requireTenantId(tenantId, 'deleteScheduleEvent');
    const event = await prisma.project_schedule_events.findUnique({
        where: { id: parseInt(id), tenant_id: safeTenantId }
    });

    if (!event) {
        throw new Error('Schedule event not found');
    }

    await prisma.project_schedule_events.delete({
        where: { id: parseInt(id), tenant_id: safeTenantId }
    });

    return { message: 'Schedule event deleted successfully' };
};
