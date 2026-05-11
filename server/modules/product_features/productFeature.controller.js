import * as productFeatureService from './productFeature.service.js';
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getAllProductFeatures = async (req, res) => {
  try {
    const features = await productFeatureService.getAllProductFeatures(tenantIdFromReq(req));
    res.json(features);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to fetch features' });
  }
};

export const createProductFeature = async (req, res) => {
  const { name } = req.body;
  const userId = '0'; // Default system ID or from auth if available
  const userName = req.headers['x-user-name'] || 'System';

  if (!name) return res.status(400).json({ error: 'Name is required' });

  try {
    const newFeature = await productFeatureService.createProductFeature(req.body, userId, userName, tenantIdFromReq(req));
    res.status(201).json(newFeature);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    if (error?.code === 'PRODUCT_LINE_REQUIRED') {
      return res.status(400).json({ error: error.message });
    }
    if (error?.code === 'PRODUCT_LINE_FORBIDDEN') {
      return res.status(403).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to create feature' });
  }
};

export const updateProductFeature = async (req, res) => {
  const { id } = req.params;
  const userId = '0';
  const userName = req.headers['x-user-name'] || 'System';

  try {
    const updatedFeature = await productFeatureService.updateProductFeature(id, req.body, userId, userName, tenantIdFromReq(req));
    res.json(updatedFeature);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    if (error?.code === 'PRODUCT_LINE_REQUIRED') {
      return res.status(400).json({ error: error.message });
    }
    if (error?.code === 'PRODUCT_LINE_FORBIDDEN') {
      return res.status(403).json({ error: error.message });
    }
    if (error.message === 'Feature not found') {
      return res.status(404).json({ error: 'Feature not found' });
    }
    if (error.message.startsWith('Cannot modify')) {
      return res.status(409).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to update feature' });
  }
};

export const deleteProductFeature = async (req, res) => {
  const { id } = req.params;
  const userId = '0';
  const userName = req.headers['x-user-name'] || 'System';

  try {
    const result = await productFeatureService.deleteProductFeature(id, userId, userName, tenantIdFromReq(req));
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: error.message });
    }
    if (error.message === 'Feature not found') {
      return res.status(404).json({ error: 'Feature not found' });
    }
    if (error.message.startsWith('Cannot modify')) {
      return res.status(409).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to delete feature' });
  }
};
