import serviceImageService from './serviceImage.service.js';
import express from 'express';

const router = express.Router();
const getTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

class ServiceImageController {
    async getAll(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { service_name, search, page, limit } = req.query;
            const result = await serviceImageService.getAll({
                serviceName: service_name,
                search,
                page: page ? parseInt(page) : 1,
                limit: limit ? parseInt(limit) : 20,
                tenantId,
                filterTenantId: tenantId
            });
            res.json(result);
        } catch (error) {
            console.error('Error fetching service images:', error);
            res.status(500).json({ error: 'Failed to fetch service images' });
        }
    }

    async getById(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await serviceImageService.getById(req.params.id, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Service image not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error fetching service image:', error);
            res.status(500).json({ error: 'Failed to fetch service image' });
        }
    }

    async create(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const { service_name, image_tag } = req.body;

            if (!service_name || !image_tag) {
                return res.status(400).json({ error: 'service_name and image_tag are required' });
            }

            const item = await serviceImageService.create({
                ...req.body,
                created_by: userId,
                tenant_id: tenantId
            });
            res.status(201).json(item);
        } catch (error) {
            console.error('Error creating service image:', error);
            res.status(500).json({ error: 'Failed to create service image' });
        }
    }

    async update(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            const item = await serviceImageService.update(req.params.id, req.body, tenantId);
            if (!item) {
                return res.status(404).json({ error: 'Service image not found' });
            }
            res.json(item);
        } catch (error) {
            console.error('Error updating service image:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Service image not found' });
            }
            res.status(500).json({ error: 'Failed to update service image' });
        }
    }

    async delete(req, res) {
        try {
            const userId = req.headers['x-user-id'];
            if (!userId) return res.status(401).json({ error: 'Unauthorized' });
            const tenantId = getTenantId(req);
            await serviceImageService.delete(req.params.id, tenantId);
            res.status(204).send();
        } catch (error) {
            console.error('Error deleting service image:', error);
            if (error.code === 'P2025') {
                return res.status(404).json({ error: 'Service image not found' });
            }
            res.status(500).json({ error: 'Failed to delete service image' });
        }
    }
}

export default new ServiceImageController();

router.get('/delivery/assets/service-images', (req, res) => new ServiceImageController().getAll(req, res));
router.get('/delivery/assets/service-images/:id', (req, res) => new ServiceImageController().getById(req, res));
router.post('/delivery/assets/service-images', (req, res) => new ServiceImageController().create(req, res));
router.put('/delivery/assets/service-images/:id', (req, res) => new ServiceImageController().update(req, res));
router.delete('/delivery/assets/service-images/:id', (req, res) => new ServiceImageController().delete(req, res));
