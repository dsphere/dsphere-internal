/**
 * Resource Type Controller for delivery_center module.
 * REST API routes:
 *   GET    /resource-types              - list
 *   GET    /resource-types/:id          - getOne
 *   POST   /resource-types              - create
 *   PUT    /resource-types/:id          - update
 *   DELETE /resource-types/:id          - remove
 */

import { resourceTypeService } from './resource-type.service.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const resourceTypeController = {
  async list(req, res) {
    const tenantId = getTenantId(req);
    try {
      const records = await resourceTypeService.findAll(tenantId);
      res.json({ code: 0, data: records });
    } catch (e) {
      console.error('[listResourceTypes]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async getOne(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    try {
      const record = await resourceTypeService.findOne(id, tenantId);
      if (!record) {
        return res.status(404).json({ code: 404, message: 'Resource type not found' });
      }
      res.json({ code: 0, data: record });
    } catch (e) {
      console.error('[getResourceType]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async create(req, res) {
    const tenantId = getTenantId(req);
    const { name, description, fields, category } = req.body;
    if (!name) {
      return res.status(400).json({ code: 400, message: 'name is required' });
    }
    try {
      const record = await resourceTypeService.create({ name, description, fields, category, tenantId });
      res.json({ code: 0, data: record });
    } catch (e) {
      console.error('[createResourceType]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async update(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const { name, description, fields, category } = req.body;
    try {
      const record = await resourceTypeService.update(id, { name, description, fields, category }, tenantId);
      res.json({ code: 0, data: record });
    } catch (e) {
      console.error('[updateResourceType]', e);
      res.status(500).json({ code: 500, message: e.message });
    }
  },

  async remove(req, res) {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    try {
      await resourceTypeService.delete(id, tenantId);
      res.json({ code: 0, data: { deleted: true } });
    } catch (e) {
      console.error('[deleteResourceType]', e);
      if (e.message === 'Cannot delete system resource type') {
        return res.status(403).json({ code: 403, message: e.message });
      }
      if (e.message === 'Resource type not found') {
        return res.status(404).json({ code: 404, message: e.message });
      }
      res.status(500).json({ code: 500, message: e.message });
    }
  },
};

export { resourceTypeController };
