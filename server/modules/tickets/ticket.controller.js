import * as ticketService from './ticket.service.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';

/**
 * Ticket Controller
 * REST API routes:
 *   router.get('/', getTickets)
 *   router.get('/count/open', getOpenTicketCount)
 *   router.get('/v2', getTicketsV2)
 *   router.get('/v2/dashboard-stats', getTicketsDashboardStats)
 *   router.get('/v2/dashboard-linked-rd-tasks', getTicketDashboardLinkedRdTasks)
 *   router.get('/starred', getStarredTickets)
 *   router.get('/customer/:customerId', getCustomerTickets)
 *   router.get('/:id', getTicketById)
 *   router.get('/:id/linked-tasks', getLinkedTasks)
 *   router.get('/:id/events', getTicketEvents)
 *   router.get('/:id/watchers', getTicketWatchers)
 *   router.post('/', createTicket)
 *   router.post('/:id/watchers', addTicketWatcher)
 *   router.post('/:id/reopen', reopenTicket)
 *   router.put('/:id', updateTicket)
 *   router.put('/:id/star', setTicketStarred)
 *   router.delete('/:id', deleteTicket)
 *   router.delete('/:id/watchers/:userId', removeTicketWatcher)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const _filterTenantId = (req) => { const t = tenantIdFromReq(req); return t; };

// Tickets
export const getTickets = async (req, res) => {
    try {
        const tenantId = tenantIdFromReq(req);
        const page = parseInt(String(req.query.page || ''), 10);
        const pageSize = parseInt(String(req.query.pageSize || ''), 10);
        const hasPaging = Number.isFinite(page) || Number.isFinite(pageSize);
        if (hasPaging && typeof ticketService.getTicketsPaged === 'function') {
            const result = await ticketService.getTicketsPaged({
                page: Number.isFinite(page) ? page : 1,
                pageSize: Number.isFinite(pageSize) ? pageSize : 20
            }, tenantId);
            return res.json(result);
        }
        const tickets = await ticketService.getTickets(null, tenantId);
        res.json(tickets);
    } catch (error) {
        console.error('Error fetching tickets:', error);
        res.status(500).json({ error: 'Failed to fetch tickets' });
    }
};

export const getOpenTicketCount = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const tenantId = tenantIdFromReq(req);
        const count = await ticketService.getOpenTicketCount(userId, tenantId);
        res.json({ count });
    } catch (error) {
        console.error('Error fetching open ticket count:', error);
        res.status(500).json({ error: 'Failed to fetch open ticket count' });
    }
};

const splitTicketQueryCsv = (value) => (value ? String(value).split(',').map((v) => v.trim()).filter(Boolean) : []);

export const getTicketsV2 = async (req, res) => {
    try {
        const tenantId = tenantIdFromReq(req);
        const result = await ticketService.getTicketsV2({
            customerId: req.query.customerId,
            customerIds: splitTicketQueryCsv(req.query.customerIds),
            projectId: req.query.projectId,
            q: req.query.q,
            statuses: splitTicketQueryCsv(req.query.statuses),
            priorities: splitTicketQueryCsv(req.query.priorities),
            assigneeIds: splitTicketQueryCsv(req.query.assigneeIds),
            createdByIds: splitTicketQueryCsv(req.query.createdByIds),
            ticketIds: splitTicketQueryCsv(req.query.ids),
            page: req.query.page,
            pageSize: req.query.pageSize,
            sortBy: req.query.sortBy,
            sortDir: req.query.sortDir
        }, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error fetching tickets v2:', error);
        res.status(500).json({ error: 'Failed to fetch tickets' });
    }
};

export const getTicketsDashboardStats = async (req, res) => {
    try {
        const tenantId = tenantIdFromReq(req);
        const stats = await ticketService.getTicketsDashboardStats({
            customerId: req.query.customerId,
            customerIds: splitTicketQueryCsv(req.query.customerIds),
            projectId: req.query.projectId,
            q: req.query.q,
            statuses: splitTicketQueryCsv(req.query.statuses),
            priorities: splitTicketQueryCsv(req.query.priorities),
            assigneeIds: splitTicketQueryCsv(req.query.assigneeIds),
            createdByIds: splitTicketQueryCsv(req.query.createdByIds),
            ticketIds: splitTicketQueryCsv(req.query.ids)
        }, tenantId);
        res.json(stats);
    } catch (error) {
        console.error('Error fetching ticket dashboard stats:', error);
        res.status(500).json({ error: 'Failed to fetch ticket dashboard stats' });
    }
};

export const getTicketDashboardLinkedRdTasks = async (req, res) => {
    try {
        const tenantId = tenantIdFromReq(req);
        const tasks = await ticketService.getTicketDashboardLinkedRdTasks({
            customerId: req.query.customerId,
            customerIds: splitTicketQueryCsv(req.query.customerIds),
            projectId: req.query.projectId,
            q: req.query.q,
            statuses: splitTicketQueryCsv(req.query.statuses),
            priorities: splitTicketQueryCsv(req.query.priorities),
            assigneeIds: splitTicketQueryCsv(req.query.assigneeIds),
            createdByIds: splitTicketQueryCsv(req.query.createdByIds),
            ticketIds: splitTicketQueryCsv(req.query.ids)
        }, tenantId);
        res.json(tasks);
    } catch (error) {
        console.error('Error fetching ticket dashboard linked RD tasks:', error);
        res.status(500).json({ error: 'Failed to fetch linked RD tasks' });
    }
};

export const getStarredTickets = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = tenantIdFromReq(req);
        const ticketIds = await ticketService.getStarredTicketIds(userId, tenantId);
        res.json({ ticketIds });
    } catch (error) {
        console.error('Error fetching starred tickets:', error);
        res.status(500).json({ error: 'Failed to fetch starred tickets' });
    }
};

export const setTicketStarred = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { id } = req.params;
        const starred = req.body?.starred !== false;
        const tenantId = tenantIdFromReq(req);
        const result = await ticketService.setTicketStarred(userId, id, starred, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error updating ticket star:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        if (error.message === 'Invalid ticket id') return res.status(400).json({ error: 'Invalid ticket id' });
        if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
        res.status(500).json({ error: 'Failed to update ticket star' });
    }
};

export const getCustomerTickets = async (req, res) => {
    try {
        const { customerId } = req.params;
        const tenantId = tenantIdFromReq(req);
        const tickets = await ticketService.getTickets(customerId, tenantId);
        res.json(tickets);
    } catch (error) {
        console.error('Error fetching customer tickets:', error);
        res.status(500).json({ error: 'Failed to fetch customer tickets' });
    }
};

export const getTicketById = async (req, res) => {
    try {
        const { id } = req.params;
        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.getTicketById(id, tenantId);
        if (!ticket) {
            return res.status(404).json({ error: 'Ticket not found' });
        }
        res.json(ticket);
    } catch (error) {
        console.error('Error fetching ticket by id:', error);
        if (error.message === 'Ticket not found') {
            return res.status(404).json({ error: 'Ticket not found' });
        }
        res.status(500).json({ error: 'Failed to fetch ticket' });
    }
};

export const getLinkedTasks = async (req, res) => {
    try {
        const { id } = req.params;
        const tenantId = tenantIdFromReq(req);
        const tasks = await ticketService.getLinkedTasks(id, tenantId);
        res.json(tasks);
    } catch (error) {
        console.error('Error fetching linked tasks:', error);
        res.status(500).json({ error: 'Failed to fetch linked tasks' });
    }
};

export const getTicketEvents = async (req, res) => {
    try {
        const { id } = req.params;
        const tenantId = tenantIdFromReq(req);
        const events = await ticketService.getTicketEvents(id, tenantId);
        res.json(events);
    } catch (error) {
        console.error('Error fetching ticket events:', error);
        res.status(500).json({ error: 'Failed to fetch ticket events' });
    }
};

export const createTicket = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';

        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.createTicket(userId, userName, ipAddress, req.body, tenantId);
        res.status(201).json(ticket);
    } catch (error) {
        console.error('Error creating ticket:', error);
        if (error.message === 'customerId is required') {
            return res.status(400).json({ error: 'customerId is required' });
        }
        if (
            error.message === 'Invalid projectId' ||
            error.message === 'Project not found' ||
            error.message === 'projectId must belong to the same customer as the ticket'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create ticket' });
    }
};

export const updateTicket = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';

        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.updateTicket(id, userId, userName, ipAddress, req.body, tenantId);
        res.json(ticket);
    } catch (error) {
        console.error('Error updating ticket:', error);
        if (error.message === 'Ticket not found') {
            return res.status(404).json({ error: 'Ticket not found' });
        }
        if (error.message === 'Pause reason is required when pausing a ticket') {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'customerId is required') {
            return res.status(400).json({ error: error.message });
        }
        if (
            error.message === 'Invalid projectId' ||
            error.message === 'Project not found' ||
            error.message === 'projectId must belong to the same customer as the ticket'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to update ticket' });
    }
};

export const updateTicketStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.updateTicketStatus(id, userId, userName, ipAddress, req.body, tenantId);
        res.json(ticket);
    } catch (error) {
        console.error('Error updating ticket status:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        if (error.message === 'toStatus is required') return res.status(400).json({ error: error.message });
        if (error.message === 'Invalid status transition') return res.status(400).json({ error: error.message });
        if (error.message === 'Assignee is required before moving to In Progress') return res.status(400).json({ error: error.message });
        if (error.message === 'Resolution summary is required before moving to Resolved') return res.status(400).json({ error: error.message });
        if (error.message === 'Pause reason is required when pausing a ticket') return res.status(400).json({ error: error.message });
        if (error.message === 'Use reopen endpoint to move a closed ticket back to Open') return res.status(400).json({ error: error.message });
        if (error.message === 'Ticket version conflict') return res.status(409).json({ error: error.message });
        res.status(500).json({ error: 'Failed to update ticket status' });
    }
};

export const updateTicketAssignment = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.updateTicketAssignment(id, userId, userName, ipAddress, req.body, tenantId);
        res.json(ticket);
    } catch (error) {
        console.error('Error updating ticket assignment:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        if (error.message === 'Ticket version conflict') return res.status(409).json({ error: error.message });
        res.status(500).json({ error: 'Failed to update ticket assignment' });
    }
};

export const updateTicketTriage = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.updateTicketTriage(id, userId, userName, ipAddress, req.body, tenantId);
        res.json(ticket);
    } catch (error) {
        console.error('Error updating ticket triage:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        res.status(500).json({ error: 'Failed to update ticket triage' });
    }
};

export const updateTicketResolution = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.updateTicketResolution(id, userId, userName, ipAddress, req.body, tenantId);
        res.json(ticket);
    } catch (error) {
        console.error('Error updating ticket resolution:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        if (error.message === 'Resolution summary is required before closing ticket') return res.status(400).json({ error: error.message });
        if (error.message === 'Ticket version conflict') return res.status(409).json({ error: error.message });
        res.status(500).json({ error: 'Failed to update ticket resolution' });
    }
};

export const reopenTicket = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const tenantId = tenantIdFromReq(req);
        const ticket = await ticketService.reopenTicket(id, userId, userName, ipAddress, req.body || {}, tenantId);
        res.json(ticket);
    } catch (error) {
        console.error('Error reopening ticket:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        if (error.message === 'Only closed tickets can be reopened') return res.status(400).json({ error: error.message });
        if (error.message === 'reopenReason is required') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to reopen ticket' });
    }
};

export const deleteTicket = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';

        const tenantId = tenantIdFromReq(req);
        await ticketService.deleteTicket(id, userId, userName, ipAddress, tenantId);
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting ticket:', error);
        if (error.message === 'Ticket not found') {
            return res.status(404).json({ error: 'Ticket not found' });
        }
        if (error.message === 'Only tickets in Open status can be deleted') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to delete ticket' });
    }
};

// Comments
export const getComments = async (req, res) => {
    try {
        const { ticketId } = req.params;
        const tenantId = tenantIdFromReq(req);
        const comments = await ticketService.getComments(ticketId, tenantId);
        res.json(comments);
    } catch (error) {
        console.error('Error fetching ticket comments:', error);
        res.status(500).json({ error: 'Failed to fetch ticket comments' });
    }
};

export const createComment = async (req, res) => {
    try {
        const { ticketId, userId, content } = req.body;
        if (!ticketId || !userId || !content) {
            return res.status(400).json({ error: 'ticketId, userId, and content are required' });
        }
        const tenantId = tenantIdFromReq(req);
        const comment = await ticketService.createComment(ticketId, userId, content, tenantId);
        res.status(201).json(comment);
    } catch (error) {
        console.error('Error creating ticket comment:', error);
        res.status(500).json({ error: 'Failed to create ticket comment' });
    }
};

export const updateComment = async (req, res) => {
    try {
        const { id } = req.params;
        const { content } = req.body;
        if (!content) {
            return res.status(400).json({ error: 'content is required' });
        }
        const comment = await ticketService.updateComment(id, content);
        res.json(comment);
    } catch (error) {
        console.error('Error updating ticket comment:', error);
        res.status(500).json({ error: 'Failed to update ticket comment' });
    }
};

export const deleteComment = async (req, res) => {
    try {
        const { id } = req.params;
        await ticketService.deleteComment(id);
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting ticket comment:', error);
        res.status(500).json({ error: 'Failed to delete ticket comment' });
    }
};

// Watchers
export const getTicketWatchers = async (req, res) => {
    try {
        const { id } = req.params;
        const watchers = await ticketService.getTicketWatchers(id);
        res.json(watchers);
    } catch (error) {
        console.error('Error fetching ticket watchers:', error);
        res.status(500).json({ error: 'Failed to fetch ticket watchers' });
    }
};

export const addTicketWatcher = async (req, res) => {
    try {
        const { id } = req.params;
        const { userId } = req.body;
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const tenantId = tenantIdFromReq(req);
        const result = await ticketService.addTicketWatcher(id, userId, tenantId);
        res.status(result.alreadyWatching ? 200 : 201).json(result);
    } catch (error) {
        console.error('Error adding ticket watcher:', error);
        if (error.message === 'Ticket not found') return res.status(404).json({ error: 'Ticket not found' });
        if (error.message === 'Invalid ticket id') return res.status(400).json({ error: error.message });
        if (error.message === 'Invalid user id') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to add ticket watcher' });
    }
};

export const removeTicketWatcher = async (req, res) => {
    try {
        const { id, userId } = req.params;
        await ticketService.removeTicketWatcher(id, userId);
        res.status(204).send();
    } catch (error) {
        console.error('Error removing ticket watcher:', error);
        if (error.message === 'Watcher not found') return res.status(404).json({ error: 'Watcher not found' });
        if (error.message === 'Invalid ticket id') return res.status(400).json({ error: error.message });
        if (error.message === 'Invalid user id') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to remove ticket watcher' });
    }
};

// Attachments
export const getAttachments = async (req, res) => {
    try {
        const { ticketId } = req.params;
        const attachments = await ticketService.getAttachments(ticketId);
        res.json(attachments);
    } catch (error) {
        console.error('Error fetching attachments:', error);
        res.status(500).json({ error: 'Failed to fetch attachments' });
    }
};

export const createAttachment = async (req, res) => {
    try {
        const { ticketId, fileName, filePath } = req.body;
        const userId = req.headers['x-user-id'];

        if (!ticketId || !fileName || !filePath) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const attachment = await ticketService.createAttachment(ticketId, userId, req.body);
        res.json(attachment);
    } catch (error) {
        console.error('Error creating attachment:', error);
        res.status(500).json({ error: 'Failed to create attachment' });
    }
};

export const deleteAttachment = async (req, res) => {
    try {
        const { id } = req.params;
        await ticketService.deleteAttachment(id);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting attachment:', error);
        res.status(500).json({ error: 'Failed to delete attachment' });
    }
};
