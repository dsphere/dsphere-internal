import express from 'express';
import * as ticketController from './ticket.controller.js';

const router = express.Router();

router.get('/count/open', ticketController.getOpenTicketCount);
router.get('/', ticketController.getTickets);
router.get('/v2/dashboard-stats', ticketController.getTicketsDashboardStats);
router.get('/v2/dashboard-linked-rd-tasks', ticketController.getTicketDashboardLinkedRdTasks);
router.get('/v2', ticketController.getTicketsV2);
router.get('/starred', ticketController.getStarredTickets);
router.get('/customer/:customerId', ticketController.getCustomerTickets);
if (typeof ticketController.getTicketById === 'function') {
    router.get('/:id', ticketController.getTicketById);
}
router.get('/:id/linked-tasks', ticketController.getLinkedTasks);
router.get('/:id/events', ticketController.getTicketEvents);
router.get('/:id/watchers', ticketController.getTicketWatchers);
router.post('/:id/watchers', ticketController.addTicketWatcher);
router.delete('/:id/watchers/:userId', ticketController.removeTicketWatcher);
router.post('/', ticketController.createTicket);
router.patch('/:id/status', ticketController.updateTicketStatus);
router.patch('/:id/assignment', ticketController.updateTicketAssignment);
router.patch('/:id/triage', ticketController.updateTicketTriage);
router.patch('/:id/resolution', ticketController.updateTicketResolution);
router.put('/:id/star', ticketController.setTicketStarred);
if (typeof ticketController.reopenTicket === 'function') {
    router.post('/:id/reopen', ticketController.reopenTicket);
}
router.put('/:id', ticketController.updateTicket);
router.delete('/:id', ticketController.deleteTicket);

export default router;
