import * as customerRequirementService from './customerRequirement.service.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getAllRequirements = async (req, res) => {
    try {
        const requirements = await customerRequirementService.getAllRequirements(tenantIdFromReq(req));
        res.json(requirements);
    } catch (error) {
        console.error('Error fetching customer requirements:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch customer requirements' });
    }
};

export const getRequirementById = async (req, res) => {
    try {
        const { id } = req.params;
        const requirement = await customerRequirementService.getRequirementById(id, tenantIdFromReq(req));
        if (!requirement) {
            return res.status(404).json({ error: 'Customer requirement not found' });
        }
        res.json(requirement);
    } catch (error) {
        console.error('Error fetching customer requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch customer requirement' });
    }
};

export const createRequirement = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || 'unknown';
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        const requirement = await customerRequirementService.createRequirement(userId, userName, req.body, tenantIdFromReq(req));
        res.status(201).json(requirement);
    } catch (error) {
        console.error('Error creating customer requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error?.code === 'TENANT_FORBIDDEN') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create customer requirement' });
    }
};

export const updateRequirement = async (req, res) => {
    try {
        const { id } = req.params;
        const requirement = await customerRequirementService.updateRequirement(id, req.body, tenantIdFromReq(req));
        res.json(requirement);
    } catch (error) {
        console.error('Error updating customer requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error?.code === 'TENANT_FORBIDDEN') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'Customer requirement not found') {
            return res.status(404).json({ error: 'Customer requirement not found' });
        }
        res.status(500).json({ error: 'Failed to update customer requirement' });
    }
};

export const deleteRequirement = async (req, res) => {
    try {
        const { id } = req.params;
        await customerRequirementService.deleteRequirement(id, tenantIdFromReq(req));
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting customer requirement:', error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'Customer requirement not found') {
            return res.status(404).json({ error: 'Customer requirement not found' });
        }
        res.status(500).json({ error: 'Failed to delete customer requirement' });
    }
};
