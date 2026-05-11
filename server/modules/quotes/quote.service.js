import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { formatQuote } from './quote.formatter.js';
import { buildSalesFinanceListAclWhere, canAccessSalesFinanceRecord } from '../sales_finance/salesFinance.acl.js';
import { WIDE_SYSTEM_SETTINGS_TEXT_KEYS } from '../settings/wideSystemSettingsColumns.js';

const requireTenantId = (tenantId) => {
  const normalized = String(tenantId || '').trim();
  if (!normalized) {
    const err = new Error('Tenant context is required');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  return normalized;
};

export const getAllQuotes = async (arg1, arg2 = {}, arg3 = false, arg4 = null, arg5 = null) => {
  const userName = typeof arg2 === 'string' ? arg2 : arg1;
  const filters = typeof arg2 === 'string' ? (arg3 || {}) : (arg2 || {});
  const isFullAccess = typeof arg2 === 'string' ? Boolean(arg4) : Boolean(arg3);
  const tenantId = typeof arg2 === 'string' ? arg5 : arg4;
  const tid = requireTenantId(tenantId);
  const { customerId, page, limit } = filters;
  const where = { tenant_id: tid };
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
    const [quotes, total] = await Promise.all([
      prisma.quotes.findMany({
        where,
        include: {
          customers: {
            select: {
              company_name: true,
              short_name: true
            }
          },
          projects: {
            select: {
              name: true
            }
          },
          quote_items: true
        },
        orderBy: {
          created_at: 'desc'
        },
        take: limitNum,
        skip
      }),
      prisma.quotes.count({ where })
    ]);

    return {
      data: quotes.map(quote => formatQuote(quote, quote.quote_items)),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1
      }
    };
  }

  const quotes = await prisma.quotes.findMany({
    where: { tenant_id: tid },
    include: {
      customers: {
        select: {
          company_name: true,
          short_name: true
        }
      },
      projects: {
        select: {
          name: true
        }
      },
      quote_items: true
    },
    orderBy: {
      created_at: 'desc'
    }
  });

  return quotes.map(quote => formatQuote(quote, quote.quote_items));
};

export const getQuoteById = async (id, arg2 = undefined, arg3 = false, arg4 = null, arg5 = null) => {
  const userName = typeof arg3 === 'string' ? arg3 : arg2;
  const isFullAccess = typeof arg3 === 'string' ? Boolean(arg4) : Boolean(arg3);
  const tenantId = typeof arg3 === 'string' ? arg5 : arg4;
  const tid = requireTenantId(tenantId);
  const quote = await prisma.quotes.findFirst({
    where: { id: parseInt(id), tenant_id: tid },
    include: {
      customers: {
        select: {
          company_name: true,
          short_name: true,
          tax_id: true,
          customer_addresses: {
            take: 1,
            select: { address: true }
          },
          contacts: {
            take: 1,
            select: { name: true, email: true }
          }
        }
      },
      projects: {
        select: { name: true }
      },
      quote_items: true
    }
  });

  if (!quote) return null;

  const hasAccess = await canAccessSalesFinanceRecord({
    userName,
    creatorName: quote.created_by,
    customerId: quote.customer_id,
    isFullAccess
  });
  if (!hasAccess) {
    throw new Error('Unauthorized');
  }

  // Enhance quote object with flattened customer details for PDF generation if needed
  const enhancedQuote = {
    ...quote,
    customerAddress: quote.customers?.customer_addresses?.[0]?.address,
    customerContact: quote.customers?.contacts?.[0]?.name,
    customerEmail: quote.customers?.contacts?.[0]?.email
  };

  return formatQuote(enhancedQuote, quote.quote_items);
};

export const createQuote = async (data, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId);
  const {
    customerId, projectId, quoteNumber, title, description, status, recipient,
    agentLevel, issueDate, validUntil, totalAmount, notes, items, deploymentType,
    quoteType, agencyId, payMode, unitCategory, userCount, upgradeUnitPrice
  } = data;

  const newQuote = await prisma.quotes.create({
    data: {
      tenant_id: tid,
      customer_id: parseInt(customerId),
      project_id: projectId ? parseInt(projectId) : null,
      quote_number: quoteNumber,
      title,
      description,
      status: status || 'Draft',
      recipient: recipient || 'Customer',
      agent_level: agentLevel,
      issue_date: issueDate ? new Date(issueDate) : null,
      valid_until: validUntil ? new Date(validUntil) : null,
      total_amount: totalAmount,
      notes,
      created_by: userName,
      deployment_type: deploymentType || 'SaaS',
      quote_type: quoteType || 'Standard',
      agency_id: agencyId ? parseInt(agencyId) : null,
      pay_mode: payMode || 'Annual',
      unit_category: unitCategory,
      user_count: userCount,
      upgrade_unit_price: upgradeUnitPrice,
      quote_items: {
        create: items ? items.map(item => ({
          description: item.description,
          quantity: item.quantity || 1,
          unit_price: item.unitPrice || 0,
          amount: item.amount || 0
        })) : []
      }
    },
    include: {
      customers: true,
      projects: true,
      quote_items: true
    }
  });

  logAction('0', userName, 'CREATE', 'Quote', newQuote.id.toString(), `Created quote ${quoteNumber}`, null, tid);

  return formatQuote(newQuote, newQuote.quote_items);
};

export const updateQuote = async (id, data, userName, arg4 = false, arg5 = null, arg6 = null) => {
  const isFullAccess = typeof arg4 === 'string' ? Boolean(arg5) : Boolean(arg4);
  const tenantId = typeof arg4 === 'string' ? arg6 : arg5;
  const tid = requireTenantId(tenantId);
  const {
    customerId, projectId, quoteNumber, title, description, status, recipient,
    agentLevel, issueDate, validUntil, totalAmount, notes, items, deploymentType,
    quoteType, agencyId, payMode, unitCategory, userCount, upgradeUnitPrice
  } = data;

  const existing = await prisma.quotes.findFirst({
    where: { id: parseInt(id), tenant_id: tid },
    select: { id: true, customer_id: true, created_by: true }
  });
  if (!existing) {
    throw new Error('Quote not found');
  }
  const hasAccess = await canAccessSalesFinanceRecord({
    userName,
    creatorName: existing.created_by,
    customerId: existing.customer_id,
    isFullAccess
  });
  if (!hasAccess) {
    throw new Error('Unauthorized');
  }

  // Use transaction to update quote and replace items
  const updatedQuote = await prisma.$transaction(async (tx) => {
    // 1. Update main quote details
    await tx.quotes.updateMany({
      where: { id: parseInt(id), tenant_id: tid },
      data: {
        customer_id: parseInt(customerId),
        project_id: projectId ? parseInt(projectId) : null,
        quote_number: quoteNumber,
        title,
        description,
        status,
        recipient: recipient || 'Customer',
        agent_level: agentLevel,
        issue_date: issueDate ? new Date(issueDate) : null,
        valid_until: validUntil ? new Date(validUntil) : null,
        total_amount: totalAmount,
        notes,
        deployment_type: deploymentType,
        quote_type: quoteType,
        agency_id: agencyId ? parseInt(agencyId) : null,
        pay_mode: payMode,
        unit_category: unitCategory,
        user_count: userCount,
        upgrade_unit_price: upgradeUnitPrice
      }
    });

    // 2. Replace items
    await tx.quote_items.deleteMany({
      where: { quote_id: parseInt(id) }
    });

    if (items && Array.isArray(items)) {
      await tx.quote_items.createMany({
        data: items.map(item => ({
          quote_id: parseInt(id),
          description: item.description,
          quantity: item.quantity || 1,
          unit_price: item.unitPrice || 0,
          amount: item.amount || 0
        }))
      });
    }

    return tx.quotes.findFirst({
      where: { id: parseInt(id), tenant_id: tid },
      include: {
        customers: true,
        projects: true,
        quote_items: true
      }
    });
  });

  logAction('0', userName, 'UPDATE', 'Quote', id, `Updated quote ${quoteNumber}`, null, tid);

  return formatQuote(updatedQuote, updatedQuote.quote_items);
};

export const deleteQuote = async (id, userName, arg3 = false, arg4 = null, arg5 = null) => {
  const isFullAccess = typeof arg3 === 'string' ? Boolean(arg4) : Boolean(arg3);
  const tenantId = typeof arg3 === 'string' ? arg5 : arg4;
  const tid = requireTenantId(tenantId);
  const existing = await prisma.quotes.findFirst({
    where: { id: parseInt(id), tenant_id: tid },
    select: { id: true, customer_id: true, created_by: true }
  });
  if (!existing) {
    throw new Error('Quote not found');
  }
  const hasAccess = await canAccessSalesFinanceRecord({
    userName,
    creatorName: existing.created_by,
    customerId: existing.customer_id,
    isFullAccess
  });
  if (!hasAccess) {
    throw new Error('Unauthorized');
  }

  // Check for linked orders
  const linkedOrder = await prisma.orders.findFirst({
    where: { quote_id: parseInt(id), tenant_id: tid }
  });

  if (linkedOrder) {
    throw new Error('Cannot delete quote that is linked to an order');
  }

  await prisma.quotes.deleteMany({
    where: { id: parseInt(id), tenant_id: tid }
  });

  logAction('0', userName, 'DELETE', 'Quote', id, `Deleted quote ID ${id}`, null, tid);
};

// Helper for PDF generation - fetch system settings
export const getSystemSettings = async (tenantId = null) => {
  const tid = requireTenantId(tenantId);
  const row = await prisma.system_settings.findUnique({ where: { tenant_id: tid } });
  if (!row) return {};
  return WIDE_SYSTEM_SETTINGS_TEXT_KEYS.reduce((acc, k) => {
    const v = row[k];
    if (v != null && String(v) !== '') acc[k] = String(v);
    return acc;
  }, {});
};

// Helper for PDF generation - fetch OneTime rules
export const getOneTimeRules = async (tenantId = null) => {
  const tid = requireTenantId(tenantId);
  const rules = await prisma.price_rules.findMany({
    where: { rule_type: 'OneTime', tenant_id: tid }
  });

  const oneTimeRules = {
    firstYearMultiplier: 3, // default
    secondYearMaintenance: 20 // default
  };

  rules.forEach(row => {
    if (row.level_name === 'FirstYearMultiplier') oneTimeRules.firstYearMultiplier = Number(row.discount);
    if (row.level_name === 'SecondYearMaintenance') oneTimeRules.secondYearMaintenance = Number(row.discount);
  });

  return oneTimeRules;
};
