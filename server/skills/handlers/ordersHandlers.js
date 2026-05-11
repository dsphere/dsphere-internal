/**
 * Orders module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as orderService from '../../modules/orders/order.service.js';

function requireSkillTenant(ctx, operation) {
  return requireTenantId(ctx?.tenantId, `skills.${operation}`);
}

function requirePermission(pageAccess, moduleOrModules, verb, message) {
  if (!evaluatePermissionFromPageAccess(pageAccess, moduleOrModules, verb)) {
    const err = new Error(message || `Forbidden: ${String(verb || 'READ').toUpperCase()} permission required`);
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function asString(value) {
  return value == null ? undefined : String(value);
}

function asNumber(value) {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function orders_list_orders(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'orders.list_orders');
  const customerId = asNumber(args.customerId);
  const orders = await orderService.getAllOrders(customerId, {}, false, tenantId);
  return { meta: {}, data: { orders } };
}

export async function orders_get_order(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'orders.get_order');
  const orderId = asString(args.orderId);

  if (!orderId) {
    const err = new Error('orderId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const order = await orderService.getOrderById(orderId, tenantId);
  return { meta: {}, data: { order } };
}

export async function orders_create_order(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'orders.create_order');

  const order = await orderService.createOrder(
    {
      customerId: asNumber(args.customerId),
      projectName: asString(args.projectName),
      startDate: asString(args.startDate),
      endDate: asString(args.endDate),
      requirement: asString(args.requirement),
      deploymentType: asString(args.deploymentType),
      payMode: asString(args.payMode),
      orderType: asString(args.orderType),
      productFeatures: args.productFeatures,
      contractUrl: asString(args.contractUrl),
      licenseUrl: asString(args.licenseUrl),
      userCount: asNumber(args.userCount),
      totalPrice: asNumber(args.totalPrice),
      agreedUnitPrice: asNumber(args.agreedUnitPrice),
      receivedPayment: asNumber(args.receivedPayment),
      invoiceUrl: asString(args.invoiceUrl),
      paymentSchedule: args.paymentSchedule,
      quoteId: asString(args.quoteId),
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { order } };
}

export async function orders_update_order(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'orders.update_order');
  const orderId = asString(args.orderId);

  if (!orderId) {
    const err = new Error('orderId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const updateData = {};
  if (args.projectName !== undefined) updateData.projectName = asString(args.projectName);
  if (args.startDate !== undefined) updateData.startDate = asString(args.startDate);
  if (args.endDate !== undefined) updateData.endDate = asString(args.endDate);
  if (args.requirement !== undefined) updateData.requirement = asString(args.requirement);
  if (args.deploymentType !== undefined) updateData.deploymentType = asString(args.deploymentType);
  if (args.payMode !== undefined) updateData.payMode = asString(args.payMode);
  if (args.orderType !== undefined) updateData.orderType = asString(args.orderType);
  if (args.productFeatures !== undefined) updateData.productFeatures = args.productFeatures;
  if (args.contractUrl !== undefined) updateData.contractUrl = asString(args.contractUrl);
  if (args.licenseUrl !== undefined) updateData.licenseUrl = asString(args.licenseUrl);
  if (args.userCount !== undefined) updateData.userCount = asNumber(args.userCount);
  if (args.totalPrice !== undefined) updateData.totalPrice = asNumber(args.totalPrice);
  if (args.agreedUnitPrice !== undefined) updateData.agreedUnitPrice = asNumber(args.agreedUnitPrice);
  if (args.receivedPayment !== undefined) updateData.receivedPayment = asNumber(args.receivedPayment);
  if (args.invoiceUrl !== undefined) updateData.invoiceUrl = asString(args.invoiceUrl);
  if (args.paymentSchedule !== undefined) updateData.paymentSchedule = args.paymentSchedule;
  if (args.quoteId !== undefined) updateData.quoteId = asString(args.quoteId);

  const order = await orderService.updateOrder(orderId, updateData, String(ctx.userName || 'AI Assistant'), false, tenantId);
  return { meta: {}, data: { order } };
}
