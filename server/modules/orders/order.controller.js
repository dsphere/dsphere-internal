import * as orderService from './order.service.js';
import { hasUnscopedSalesFinanceAccess } from '../../config/authz.js';
import { canAccessFinancialCustomer } from '../sales_finance/salesFinance.acl.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getOrderById = async (req, res) => {
  const { id } = req.params;
  const tenantId = getTenantId(req);
  const userName = req.headers['x-user-name'];
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const _filterTenantId = tenantId;

  try {
    const order = await orderService.getOrderById(id, userName, isFullAccess, tenantId);
    res.json(order);
  } catch (error) {
    console.error(error);
    if (error.message === 'Order not found') {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (error.message === 'Unauthorized') {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    res.status(500).json({ error: 'Failed to fetch order' });
  }
};

export const getAllOrders = async (req, res) => {
  const tenantId = getTenantId(req);
  const userName = req.headers['x-user-name'];
  const customerId = req.params?.customerId || req.query?.customerId;
  const { page, limit } = req.query || {};
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const _filterTenantId = tenantId;

  try {
    if (customerId) {
      const hasFinancialAccess = await canAccessFinancialCustomer({ userName, customerId, isFullAccess });
      if (!hasFinancialAccess) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }
    const hasScopedFilters = customerId !== undefined || page !== undefined || limit !== undefined;
    const orders = hasScopedFilters
      ? await orderService.getAllOrders(userName, { customerId, page, limit }, isFullAccess, tenantId)
      : await orderService.getAllOrders(userName, {}, isFullAccess, tenantId);
    res.json(orders);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
};

export const createOrder = async (req, res) => {
  const tenantId = getTenantId(req);
  const userName = req.headers['x-user-name'] || 'System';
  const customerId = req.body?.customerId;
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const _filterTenantId = tenantId;

  try {
    if (customerId) {
      const hasFinancialAccess = await canAccessFinancialCustomer({ userName, customerId, isFullAccess });
      if (!hasFinancialAccess) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }
    const newOrder = await orderService.createOrder(req.body, userName, tenantId);
    res.status(201).json(newOrder);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create order' });
  }
};

export const updateOrder = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  const customerId = req.body?.customerId;
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const _filterTenantId = tenantId;

  try {
    if (customerId) {
      const hasFinancialAccess = await canAccessFinancialCustomer({ userName, customerId, isFullAccess });
      if (!hasFinancialAccess) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }
    const updatedOrder = await orderService.updateOrder(id, req.body, userName, isFullAccess, tenantId);
    res.json(updatedOrder);
  } catch (error) {
    console.error(error);
    if (error.message === 'Order not found') {
        return res.status(404).json({ error: 'Order not found' });
    }
    if (error.message === 'Unauthorized') {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    res.status(500).json({ error: 'Failed to update order' });
  }
};

export const deleteOrder = async (req, res) => {
  const tenantId = getTenantId(req);
  const { id } = req.params;
  const userName = req.headers['x-user-name'] || 'System';
  const isFullAccess = hasUnscopedSalesFinanceAccess(req);
  const _filterTenantId = tenantId;

  try {
    await orderService.deleteOrder(id, userName, isFullAccess, tenantId);
    res.json({ message: 'Order deleted successfully' });
  } catch (error) {
    console.error(error);
    if (error.message === 'Order not found') {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (error.message === 'Unauthorized') {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    res.status(500).json({ error: 'Failed to delete order' });
  }
};
