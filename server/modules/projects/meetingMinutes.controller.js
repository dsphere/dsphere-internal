import * as meetingMinutesService from './meetingMinutes.service.js';
import { guardMeetingMinutesById, requireSalesProjectAccessOr404 } from './projectAccess.js';
import {
    createProjectEventEntry,
    getRequestActor,
    escapeHtml,
    truncateText
} from './projectEvent.helper.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

export const getMeetingMinutes = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const records = await meetingMinutesService.getMeetingMinutesByProject(projectId, tenantId);
        res.json(records);
    } catch (error) {
        console.error('Error fetching meeting minutes:', error);
        res.status(500).json({ error: 'Failed to fetch meeting minutes' });
    }
};

export const getMeetingMinutesById = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardMeetingMinutesById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const record = await meetingMinutesService.getMeetingMinutesById(id, tenantId);
        res.json(record);
    } catch (error) {
        console.error('Error fetching meeting minutes item:', error);
        if (error.message === 'Meeting minutes not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch meeting minutes item' });
    }
};

export const createMeetingMinutes = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const { subject, meetingDate } = req.body;
        if (!subject || !meetingDate) {
            return res.status(400).json({ error: 'subject and meetingDate are required' });
        }
        const tenantId = tenantIdFromReq(req);

        const record = await meetingMinutesService.createMeetingMinutes({
            ...req.body,
            projectId,
            tenantId
        });

        try {
            const actor = getRequestActor(req);
            const summary = [
                '<strong>Meeting Minutes Created</strong>',
                `<strong>Subject:</strong> ${escapeHtml(record.subject || '-')}`,
                `<strong>Date:</strong> ${escapeHtml(record.meetingDate || '-')}`,
                `<strong>Attendees:</strong> ${record.attendeeMemberNames?.length || 0}${record.attendeeMemberNames?.length ? ` (${escapeHtml(record.attendeeMemberNames.join(', '))})` : ''}`,
                `<strong>Customer Contacts:</strong> ${record.customerContactNames?.length || 0}${record.customerContactNames?.length ? ` (${escapeHtml(record.customerContactNames.join(', '))})` : ''}`,
                `<strong>Todo Items:</strong> ${record.todoItems?.length || 0}`,
                `<strong>Summary:</strong> ${escapeHtml(truncateText(record.summary || ''))}`
            ].join('<br/>');
            await createProjectEventEntry(projectId, {
                type: 'Meeting',
                description: summary,
                actor
            });
        } catch (eventError) {
            console.error('Failed to create project event for meeting minutes create:', eventError);
        }
        res.status(201).json(record);
    } catch (error) {
        console.error('Error creating meeting minutes:', error);
        res.status(500).json({ error: 'Failed to create meeting minutes' });
    }
};

export const updateMeetingMinutes = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardMeetingMinutesById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const record = await meetingMinutesService.updateMeetingMinutes(id, req.body, tenantId);
        res.json(record);
    } catch (error) {
        console.error('Error updating meeting minutes:', error);
        if (error.code === 'P2025') {
            return res.status(404).json({ error: 'Meeting minutes not found' });
        }
        res.status(500).json({ error: 'Failed to update meeting minutes' });
    }
};

export const deleteMeetingMinutes = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardMeetingMinutesById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const result = await meetingMinutesService.deleteMeetingMinutes(id, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error deleting meeting minutes:', error);
        if (error.code === 'P2025') {
            return res.status(404).json({ error: 'Meeting minutes not found' });
        }
        res.status(500).json({ error: 'Failed to delete meeting minutes' });
    }
};
