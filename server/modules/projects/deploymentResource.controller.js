import * as deploymentResourceService from './deploymentResource.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getDeploymentResources = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const records = await deploymentResourceService.getDeploymentResources();
        res.json(records);
    } catch (error) {
        console.error('Error fetching deployment resources:', error);
        res.status(500).json({ error: 'Failed to fetch deployment resources' });
    }
};

export const createDeploymentResource = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { customerId, productLineId, resourceType } = req.body || {};
        if (!customerId || !productLineId || !resourceType) {
            return res.status(400).json({ error: 'customerId, productLineId and resourceType are required' });
        }
        const record = await deploymentResourceService.createDeploymentResource(req.body || {});
        res.status(201).json(record);
    } catch (error) {
        console.error('Error creating deployment resource:', error);
        res.status(500).json({ error: 'Failed to create deployment resource' });
    }
};

export const updateDeploymentResource = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ error: 'id is required' });
        }
        const record = await deploymentResourceService.updateDeploymentResource(id, req.body || {});
        res.json(record);
    } catch (error) {
        console.error('Error updating deployment resource:', error);
        res.status(500).json({ error: 'Failed to update deployment resource' });
    }
};

export const deleteDeploymentResource = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        const result = await deploymentResourceService.deleteDeploymentResource(id);
        res.json(result);
    } catch (error) {
        console.error('Error deleting deployment resource:', error);
        res.status(500).json({ error: 'Failed to delete deployment resource' });
    }
};
