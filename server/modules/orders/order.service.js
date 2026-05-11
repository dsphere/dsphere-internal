import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { notifyOrderChange } from './order.notifications.js';
import { formatOrder } from './order.formatter.js';
import { buildSalesFinanceListAclWhere, canAccessSalesFinanceRecord } from '../sales_finance/salesFinance.acl.js';
import { withTenantId, requireTenantId } from '../../utils/tenantScope.js';

const scopeOrderTenant = (tenantId) => ({ tenant_id: requireTenantId(tenantId, 'scopeOrderTenant') });

// Helper function to extract file path from upload response object or string
const getFilePath = (urlValue) => {
  if (!urlValue) return null;
  // If it's already a string, return it
  if (typeof urlValue === 'string') return urlValue;
  // If it's an object from OSS upload, extract filePath
  if (typeof urlValue === 'object') {
    return urlValue.filePath || urlValue.url || urlValue.ossUrl || null;
  }
  return null;
};

export const getOrderById = async (id, arg2, arg3 = false, arg4 = null, arg5 = null) => {
  const userName = typeof arg3 === 'string' ? arg3 : arg2;
  const isFullAccess = typeof arg3 === 'string' ? Boolean(arg4) : Boolean(arg3);
  const tenantId = typeof arg3 === 'string' ? arg5 : arg4;
  const order = await prisma.orders.findFirst({
    where: { id: parseInt(id), ...scopeOrderTenant(tenantId) },
    include: {
      customers: {
        select: {
          company_name: true,
          following_sales_member: true
        }
      }
    }
  });

  if (!order) throw new Error('Order not found');

  const hasAccess = await canAccessSalesFinanceRecord({
    userName,
    creatorName: order.created_by,
    customerId: order.customer_id,
    isFullAccess
  });
  if (!hasAccess) throw new Error('Unauthorized');

  return formatOrder(order);
};

export const getAllOrders = async (arg1, arg2 = {}, arg3 = false, arg4 = null, arg5 = null) => {
  const userName = typeof arg2 === 'string' ? arg2 : arg1;
  const filters = typeof arg2 === 'string' ? (arg3 || {}) : (arg2 || {});
  const isFullAccess = typeof arg2 === 'string' ? Boolean(arg4) : Boolean(arg3);
  const tenantId = typeof arg2 === 'string' ? arg5 : arg4;
  const tid = requireTenantId(tenantId, 'getAllOrders');
  const { customerId, page, limit } = filters;
  const where = { ...scopeOrderTenant(tid) };
  const aclWhere = buildSalesFinanceListAclWhere(userName, 'created_by', isFullAccess);
  Object.assign(where, aclWhere);
  if (customerId) {
    where.customer_id = parseInt(customerId);
  }
  const hasPagination = page !== undefined || limit !== undefined;
  const pageNum = Number(page) > 0 ? Number(page) : 1;
  const limitNum = Number(limit) > 0 ? Number(limit) : 20;
  const skip = (pageNum - 1) * limitNum;

  if (hasPagination) {
    const [orders, total] = await Promise.all([
      prisma.orders.findMany({
        where,
        include: {
          customers: {
            select: {
              company_name: true,
              following_sales_member: true
            }
          }
        },
        orderBy: {
          created_at: 'desc'
        },
        take: limitNum,
        skip
      }),
      prisma.orders.count({ where })
    ]);

    return {
      data: orders.map(formatOrder),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1
      }
    };
  }

  const orders = await prisma.orders.findMany({
    where,
    include: {
      customers: {
        select: {
          company_name: true,
          following_sales_member: true
        }
      }
    },
    orderBy: {
      created_at: 'desc'
    }
  });

  return orders.map(formatOrder);
};

export const createOrder = async (data, userName, tenantId = null) => {
  const {
    customerId, projectName, startDate, endDate, requirement, deploymentType,
    payMode, orderType, productFeatures, contractUrl, licenseUrl, userCount,
    totalPrice, agreedUnitPrice, receivedPayment, invoiceUrl, paymentSchedule, quoteId
  } = data;

  const newOrder = await prisma.orders.create({
    data: withTenantId(
      {
        customer_id: parseInt(customerId),
        project_name: projectName,
        start_date: startDate ? new Date(startDate) : null,
        end_date: endDate ? new Date(endDate) : null,
        requirement,
        deployment_type: deploymentType || 'SaaS',
        pay_mode: payMode || 'Annual',
        order_type: orderType || 'New',
        product_features: productFeatures ? JSON.stringify(productFeatures) : '[]',
        contract_url: getFilePath(contractUrl),
        license_url: getFilePath(licenseUrl),
        user_count: userCount,
        total_price: totalPrice,
        agreed_unit_price: agreedUnitPrice || 0,
        received_payment: receivedPayment,
        invoice_url: getFilePath(invoiceUrl),
        payment_schedule: paymentSchedule ? JSON.stringify(paymentSchedule) : '[]',
        quote_id: quoteId ? parseInt(quoteId) : null,
        created_by: userName || null
      },
      tenantId
    ),
    include: {
      customers: {
        select: {
          company_name: true,
          following_sales_member: true
        }
      }
    }
  });

  const formattedOrder = formatOrder(newOrder);

  // Audit Log
  logAction('0', userName, 'CREATE', 'Order', formattedOrder.id, `Created order for ${formattedOrder.companyName}: ${projectName}`, null, tenantId);

  // Trigger Notification
  let notifyType = 'NEW';
  if (orderType === 'Renew') notifyType = 'RENEW';
  if (orderType === 'Upgrade') notifyType = 'UPGRADE';

  notifyOrderChange(notifyType, formattedOrder).catch(err => console.error("Notification failed", err));

  return formattedOrder;
};

export const updateOrder = async (id, data, userName, arg4 = false, arg5 = null, arg6 = null) => {
  const isFullAccess = typeof arg4 === 'string' ? Boolean(arg5) : Boolean(arg4);
  const tenantId = typeof arg4 === 'string' ? arg6 : arg5;
  const {
    customerId, projectName, startDate, endDate, requirement, deploymentType,
    payMode, orderType, productFeatures, contractUrl, licenseUrl, userCount,
    totalPrice, agreedUnitPrice, receivedPayment, invoiceUrl, paymentSchedule, quoteId
  } = data;

  // 1. Fetch Previous State
  const oldOrderRaw = await prisma.orders.findFirst({
    where: { id: parseInt(id), ...scopeOrderTenant(tenantId) },
    include: {
      customers: true
    }
  });

  if (!oldOrderRaw) throw new Error('Order not found');
  const hasAccess = await canAccessSalesFinanceRecord({
    userName,
    creatorName: oldOrderRaw.created_by,
    customerId: oldOrderRaw.customer_id,
    isFullAccess
  });
  if (!hasAccess) {
    throw new Error('Unauthorized');
  }
  const oldOrder = formatOrder(oldOrderRaw);

  // 2. Perform Update (only update provided fields)
  const dataToUpdate = {};
  if (customerId !== undefined && customerId !== null && !Number.isNaN(parseInt(customerId))) {
    dataToUpdate.customer_id = parseInt(customerId);
  }
  if (projectName !== undefined) dataToUpdate.project_name = projectName;
  if (startDate !== undefined) dataToUpdate.start_date = startDate ? new Date(startDate) : null;
  if (endDate !== undefined) {
     if (endDate) {
       dataToUpdate.end_date = new Date(endDate);
     } else {
       dataToUpdate.end_date = null;
     }
   }
  if (requirement !== undefined) dataToUpdate.requirement = requirement;
  if (deploymentType !== undefined) dataToUpdate.deployment_type = deploymentType;
  if (payMode !== undefined) dataToUpdate.pay_mode = payMode;
  if (orderType !== undefined) dataToUpdate.order_type = orderType;
  if (productFeatures !== undefined) dataToUpdate.product_features = productFeatures ? JSON.stringify(productFeatures) : '[]';
  if (contractUrl !== undefined) dataToUpdate.contract_url = getFilePath(contractUrl);
  if (licenseUrl !== undefined) dataToUpdate.license_url = getFilePath(licenseUrl);
  if (userCount !== undefined) dataToUpdate.user_count = userCount;
  if (totalPrice !== undefined) dataToUpdate.total_price = totalPrice;
  if (agreedUnitPrice !== undefined) dataToUpdate.agreed_unit_price = agreedUnitPrice || 0;
  if (receivedPayment !== undefined) dataToUpdate.received_payment = receivedPayment;
  if (invoiceUrl !== undefined) dataToUpdate.invoice_url = getFilePath(invoiceUrl);
  if (paymentSchedule !== undefined) dataToUpdate.payment_schedule = paymentSchedule ? JSON.stringify(paymentSchedule) : '[]';
  if (quoteId !== undefined) {
     if (quoteId) {
       dataToUpdate.quote_id = parseInt(quoteId);
     } else {
       dataToUpdate.quote_id = null;
     }
   }

  const updatedOrderRaw = await prisma.orders.update({
    where: { id: parseInt(id) },
    data: dataToUpdate,
    include: {
      customers: {
        select: {
          company_name: true,
          following_sales_member: true
        }
      }
    }
  });

  const updatedOrder = formatOrder(updatedOrderRaw);

  // Audit Log
  logAction('0', userName, 'UPDATE', 'Order', id, `Updated order for ${updatedOrder.companyName}: ${projectName}`, null, tenantId);

  // 3. Detect Changes & Notify (Async)
  (async () => {
    try {
      if (receivedPayment !== undefined && Number(receivedPayment) !== Number(oldOrder.receivedPayment)) {
        await notifyOrderChange('PAYMENT', updatedOrder, { old: oldOrder.receivedPayment, new: receivedPayment });
        return;
      }
      if (invoiceUrl && invoiceUrl !== oldOrder.invoiceUrl) {
        await notifyOrderChange('INVOICE', updatedOrder);
        return;
      }
      if (orderType !== oldOrder.orderType) {
        if (orderType === 'Renew') await notifyOrderChange('RENEW', updatedOrder);
        else if (orderType === 'Upgrade') await notifyOrderChange('UPGRADE', updatedOrder);
      }
    } catch (e) {
      console.error("Notification logic failed", e);
    }
  })();

  return updatedOrder;
};

export const deleteOrder = async (id, userName, arg3 = false, arg4 = null, arg5 = null) => {
  const isFullAccess = typeof arg3 === 'string' ? Boolean(arg4) : Boolean(arg3);
  const tenantId = typeof arg3 === 'string' ? arg5 : arg4;
  const order = await prisma.orders.findFirst({
    where: { id: parseInt(id), ...scopeOrderTenant(tenantId) },
    select: { project_name: true, created_by: true, customer_id: true }
  });

  if (!order) {
    throw new Error('Order not found');
  }
  const hasAccess = await canAccessSalesFinanceRecord({
    userName,
    creatorName: order.created_by,
    customerId: order.customer_id,
    isFullAccess
  });
  if (!hasAccess) {
    throw new Error('Unauthorized');
  }

  const projectName = order ? order.project_name : 'Unknown';

  await prisma.orders.delete({
    where: { id: parseInt(id) }
  });

  logAction('0', userName, 'DELETE', 'Order', id, `Deleted order: ${projectName}`, null, tenantId);
};
