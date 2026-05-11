import * as ticketRequirementService from './ticketRequirement.service.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';

/**
 * Ticket Requirement Controller
 * REST API routes:
 *   router.get('/ticket/:ticketId', getTicketRequirements)  // req.auth, tenantId filter
 *   router.post('/', createTicketRequirement)
 *   router.put('/:id', updateTicketRequirement)
 *   router.delete('/:id', deleteTicketRequirement)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getTicketRequirements = async (req, res) => {
    try {
        const { ticketId } = req.params;
        const requirements = await ticketRequirementService.getTicketRequirements(ticketId, tenantIdFromReq(req));
        res.json(requirements);
    } catch (error) {
        console.error('Error fetching ticket requirements:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch ticket requirements' });
    }
};

export const createTicketRequirement = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        const requirement = await ticketRequirementService.createTicketRequirement(userId, userName, req.body, tenantIdFromReq(req));
        res.status(201).json(requirement);
    } catch (error) {
        console.error('Error creating ticket requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create ticket requirement' });
    }
};

export const updateTicketRequirement = async (req, res) => {
    try {
        const { id } = req.params;
        const requirement = await ticketRequirementService.updateTicketRequirement(id, req.body, tenantIdFromReq(req));
        res.json(requirement);
    } catch (error) {
        console.error('Error updating ticket requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'Ticket requirement not found') {
            return res.status(404).json({ error: 'Ticket requirement not found' });
        }
        res.status(500).json({ error: 'Failed to update ticket requirement' });
    }
};

export const deleteTicketRequirement = async (req, res) => {
    try {
        const { id } = req.params;
        await ticketRequirementService.deleteTicketRequirement(id, tenantIdFromReq(req));
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting ticket requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'Ticket requirement not found') {
            return res.status(404).json({ error: 'Ticket requirement not found' });
        }
        res.status(500).json({ error: 'Failed to delete ticket requirement' });
    }
};
