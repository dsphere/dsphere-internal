import * as scheduleEventService from './scheduleEvent.service.js';
import { guardScheduleEventById, requireSalesProjectAccessOr404 } from './projectAccess.js';
import {
    createProjectEventEntry,
    getRequestActor,
    escapeHtml,
    truncateText
} from './projectEvent.helper.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

/**
 * Get all schedule events for a project
 */
export const getScheduleEvents = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!req.auth?.userId && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const events = await scheduleEventService.getScheduleEventsByProject(projectId, tenantId);
        res.json(events);
    } catch (error) {
        console.error('Error fetching schedule events:', error);
        res.status(500).json({ error: 'Failed to fetch schedule events' });
    }
};

/**
 * Get a single schedule event
 */
export const getScheduleEvent = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardScheduleEventById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const event = await scheduleEventService.getScheduleEventById(id, tenantId);
        res.json(event);
    } catch (error) {
        console.error('Error fetching schedule event:', error);
        if (error.message === 'Schedule event not found') {
            res.status(404).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to fetch schedule event' });
        }
    }
};

/**
 * Create a new schedule event
 */
export const createScheduleEvent = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const { title, start_date } = req.body;
        if (!title || !start_date) {
            return res.status(400).json({ error: 'title and start_date are required' });
        }
        const data = { ...req.body, projectId, tenantId };

        const event = await scheduleEventService.createScheduleEvent(data);
        try {
            const actor = getRequestActor(req);
            const summary = [
                '<strong>Schedule Event Created</strong>',
                `<strong>Title:</strong> ${escapeHtml(event.title || '-')}`,
                `<strong>Type:</strong> ${escapeHtml(event.type || '-')}`,
                `<strong>Start Date:</strong> ${escapeHtml(event.start_date || '-')}`,
                `<strong>End Date:</strong> ${escapeHtml(event.end_date || '-')}`,
                `<strong>Description:</strong> ${escapeHtml(truncateText(event.description || ''))}`
            ].join('<br/>');
            await createProjectEventEntry(projectId, {
                type: 'Schedule',
                description: summary,
                actor
            });
        } catch (eventError) {
            console.error('Failed to create project event for schedule create:', eventError);
        }
        res.status(201).json(event);
    } catch (error) {
        console.error('Error creating schedule event:', error);
        res.status(500).json({ error: 'Failed to create schedule event' });
    }
};

/**
 * Update a schedule event
 */
export const updateScheduleEvent = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardScheduleEventById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const event = await scheduleEventService.updateScheduleEvent(id, req.body, tenantId);
        res.json(event);
    } catch (error) {
        console.error('Error updating schedule event:', error);
        if (error.message === 'Schedule event not found') {
            res.status(404).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to update schedule event' });
        }
    }
};

/**
 * Delete a schedule event
 */
export const deleteScheduleEvent = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardScheduleEventById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const result = await scheduleEventService.deleteScheduleEvent(id, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error deleting schedule event:', error);
        if (error.message === 'Schedule event not found') {
            res.status(404).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to delete schedule event' });
        }
    }
};
