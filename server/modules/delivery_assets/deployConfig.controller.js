import deployConfigService from './deployConfig.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

class DeployConfigController {
    async getAll(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { config_type, environment, search, status, page, limit } = req.query;
            const result = await deployConfigService.getAll({
                configType: config_type,
                environment,
                search,
                status,
                page: page ? parseInt(page) : 1,
                limit: limit ? parseInt(limit) : 20,
                tenantId,
                filterTenantId: tenantId
            });
            res.json(result);
        } catch (error) {
            console.error('Error fetching deployment configs:', error);
            res.status(500).json({ error: 'Failed to fetch deployment configs' });
        }
    }

    /**
     * GET /active?config_type=Nacos&environment=Prod
     */
    async getActive(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { config_type, environment } = req.query;
            const data = await deployConfigService.getActiveConfigs({
                configType: config_type,
                environment,
                tenantId
            });
            res.json(data);
        } catch (error) {
            console.error('Error fetching active configs:', error);
            res.status(500).json({ error: 'Failed to fetch active configs' });
        }
    }

    async getById(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await deployConfigService.getById(req.params.id, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Deployment config not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error fetching deployment config:', error);
            res.status(500).json({ error: 'Failed to fetch deployment config' });
        }
    }

    async create(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { config_type, environment, config_name, content } = req.body;

            if (!config_type || !environment || !config_name || !content) {
                return res.status(400).json({ error: 'config_type, environment, config_name, and content are required' });
            }

            const item = await deployConfigService.create({
                ...req.body,
                created_by: userId,
                tenant_id: tenantId
            });
            res.status(201).json(item);
        } catch (error) {
            console.error('Error creating deployment config:', error);
            res.status(500).json({ error: 'Failed to create deployment config' });
        }
    }

    async update(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await deployConfigService.update(req.params.id, req.body, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Deployment config not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error updating deployment config:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Deployment config not found' });
            }
            res.status(500).json({ error: 'Failed to update deployment config' });
        }
    }

    async delete(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            await deployConfigService.delete(req.params.id, tenantId);
            res.status(204).send();
        } catch (error) {
            console.error('Error deleting deployment config:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Deployment config not found' });
            }
            res.status(500).json({ error: 'Failed to delete deployment config' });
        }
    }
}

export default new DeployConfigController();
