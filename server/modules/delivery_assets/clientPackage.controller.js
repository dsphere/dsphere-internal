import clientPackageService from './clientPackage.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

class ClientPackageController {
    async getAll(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { asset_type, search, status, page, limit } = req.query;
            const result = await clientPackageService.getAll({
                assetType: asset_type,
                search,
                status,
                page: page ? parseInt(page) : 1,
                limit: limit ? parseInt(limit) : 20,
                tenantId,
                filterTenantId: tenantId
            });
            res.json(result);
        } catch (error) {
            console.error('Error fetching client packages:', error);
            res.status(500).json({ error: 'Failed to fetch client packages' });
        }
    }

    async getById(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await clientPackageService.getById(req.params.id, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Client package not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error fetching client package:', error);
            res.status(500).json({ error: 'Failed to fetch client package' });
        }
    }

    async create(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { asset_type, asset_name, version, file_url } = req.body;

            if (!asset_type || !asset_name || !version || !file_url) {
                return res.status(400).json({ error: 'asset_type, asset_name, version, and file_url are required' });
            }

            const item = await clientPackageService.create({
                ...req.body,
                created_by: userId,
                tenant_id: tenantId
            });
            res.status(201).json(item);
        } catch (error) {
            console.error('Error creating client package:', error);
            res.status(500).json({ error: 'Failed to create client package' });
        }
    }

    async update(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await clientPackageService.update(req.params.id, req.body, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Client package not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error updating client package:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Client package not found' });
            }
            res.status(500).json({ error: 'Failed to update client package' });
        }
    }

    async delete(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            await clientPackageService.delete(req.params.id, tenantId);
            res.status(204).send();
        } catch (error) {
            console.error('Error deleting client package:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Client package not found' });
            }
            res.status(500).json({ error: 'Failed to delete client package' });
        }
    }
}

export default new ClientPackageController();
