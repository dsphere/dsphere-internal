import * as quotationConfigService from './quotationConfig.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

export const getDeliveryModes = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const isActive = req.query.is_active;
    const opts = {};
    if (isActive !== undefined) {
      opts.is_active = isActive === 'true' || isActive === '1';
    }
    const list = await quotationConfigService.listDeliveryModes(opts, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch delivery modes' });
  }
};

export const createDeliveryMode = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.createDeliveryMode(req.body, tenantId);
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Delivery mode code already exists' });
    }
    res.status(500).json({ error: 'Failed to create delivery mode' });
  }
};

export const updateDeliveryMode = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.updateDeliveryMode(id, req.body, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Delivery mode code already exists' });
    }
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Delivery mode not found' });
    }
    res.status(500).json({ error: 'Failed to update delivery mode' });
  }
};

export const deleteDeliveryMode = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.deleteDeliveryMode(id, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'DELIVERY_MODE_IN_USE') {
      return res.status(409).json({ error: error.message || 'Delivery mode is in use and cannot be deleted' });
    }
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Delivery mode not found' });
    }
    res.status(500).json({ error: 'Failed to delete delivery mode' });
  }
};

export const getSellingUnits = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const isActive = req.query.is_active;
    const opts = {};
    if (isActive !== undefined) {
      opts.is_active = isActive === 'true' || isActive === '1';
    }
    const list = await quotationConfigService.listSellingUnits(opts, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch selling units' });
  }
};

export const createSellingUnit = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.createSellingUnit(req.body, tenantId);
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create selling unit' });
  }
};

export const updateSellingUnit = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.updateSellingUnit(id, req.body, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Selling unit not found' });
    }
    res.status(500).json({ error: 'Failed to update selling unit' });
  }
};

export const deleteSellingUnit = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.deleteSellingUnit(id, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'SELLING_UNIT_IN_USE') {
      return res.status(409).json({ error: error.message || 'Selling unit is in use and cannot be deleted' });
    }
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Selling unit not found' });
    }
    res.status(500).json({ error: 'Failed to delete selling unit' });
  }
};

export const getResourceVersions = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const list = await quotationConfigService.listResourceVersions(tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch resource versions' });
  }
};

export const getResourceVersionResources = async (req, res) => {
  const { id } = req.params;
  const type = req.query.type;
  try {
    const tenantId = tenantIdFromReq(req);
    const data = await quotationConfigService.getResourceVersionResources(id, { type }, tenantId);
    if (data === null) {
      return res.status(404).json({ error: 'Resource version not found' });
    }
    res.json(data);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch resources' });
  }
};

export const getFunctionItems = async (req, res) => {
  const { deliveryModeId } = req.params;
  const productLineId = req.query.productLineId ?? null;
  try {
    const tenantId = tenantIdFromReq(req);
    const list = await quotationConfigService.listFunctionItems(deliveryModeId, productLineId, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch function items' });
  }
};

export const getFunctionItemsByProductLine = async (req, res) => {
  const { productLineId } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const list = await quotationConfigService.listFunctionItemsByProductLine(productLineId, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch function items by product line' });
  }
};

export const createFunctionItem = async (req, res) => {
  const { deliveryModeId } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.createFunctionItem(deliveryModeId, req.body, tenantId);
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'FUNCTION_ITEM_NO_RESOURCE') {
      return res.status(400).json({ error: error.message, code: 'FUNCTION_ITEM_NO_RESOURCE' });
    }
    if (error.code === 'P2003') {
      return res.status(400).json({ error: 'Invalid delivery mode or resource version' });
    }
    res.status(500).json({ error: 'Failed to create function item' });
  }
};

export const updateFunctionItem = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.updateFunctionItem(id, req.body, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'FUNCTION_ITEM_NO_RESOURCE') {
      return res.status(400).json({ error: error.message, code: 'FUNCTION_ITEM_NO_RESOURCE' });
    }
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Function item not found' });
    }
    res.status(500).json({ error: 'Failed to update function item' });
  }
};

export const deleteFunctionItem = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.deleteFunctionItem(id, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'FUNCTION_ITEM_IN_USE') {
      return res.status(409).json({ error: error.message || 'Function item is in use and cannot be deleted' });
    }
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Function item not found' });
    }
    res.status(500).json({ error: 'Failed to delete function item' });
  }
};

export const getAmountRules = async (req, res) => {
  try {
    const tenantId = tenantIdFromReq(req);
    const list = await quotationConfigService.listAmountRules(tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch amount rules' });
  }
};

export const updateAmountRule = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.updateAmountRule(id, req.body, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Amount rule not found' });
    }
    res.status(500).json({ error: 'Failed to update amount rule' });
  }
};

export const getTierRules = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const list = await quotationConfigService.listTierRules(id, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch tier rules' });
  }
};

export const putTierRules = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const items = req.body?.items;
    const list = await quotationConfigService.replaceTierRules(id, items, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to replace tier rules' });
  }
};

export const getTemplates = async (req, res) => {
  const { deliveryModeId } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const list = await quotationConfigService.listTemplates(deliveryModeId, tenantId);
    res.json(list);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch templates' });
  }
};

export const createTemplate = async (req, res) => {
  const { deliveryModeId } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.createTemplate(deliveryModeId, req.body, tenantId);
    res.status(201).json(result);
  } catch (error) {
    console.error(error);
    if (error.message?.includes('does not belong') || error.message?.includes('not found')) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to create template' });
  }
};

export const updateTemplate = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.updateTemplate(id, req.body, tenantId);
    if (result === null) {
      return res.status(404).json({ error: 'Template not found' });
    }
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.message?.includes('does not belong') || error.message?.includes('not found')) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to update template' });
  }
};

export const deleteTemplate = async (req, res) => {
  const { id } = req.params;
  try {
    const tenantId = tenantIdFromReq(req);
    const result = await quotationConfigService.deleteTemplate(id, tenantId);
    res.json(result);
  } catch (error) {
    console.error(error);
    if (error.code === 'TEMPLATE_IN_USE') {
      return res.status(409).json({ error: error.message || 'Template is in use and cannot be deleted' });
    }
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Template not found' });
    }
    res.status(500).json({ error: 'Failed to delete template' });
  }
};
