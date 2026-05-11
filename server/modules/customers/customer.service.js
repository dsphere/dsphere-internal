import prisma from '../../utils/prisma.js';
import { encrypt } from '../../encryption.js';
import { logAction } from '../../auditService.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

/** Prisma WHERE fragment for rows on `customers` (fail-closed tenant). */
const scopeCustomerTenant = (tenantId, context = 'customers.scope') => ({
  tenant_id: requireTenantId(tenantId, context)
});

/** Filter related rows via the customer relation (interactions, contacts, follow-ups, etc.). */
const scopeCustomerRelationTenant = (tenantId, context = 'customers.relationScope') => ({
  customers: { tenant_id: requireTenantId(tenantId, context) }
});

const assertCustomerExists = async (customerId, tenantId = null) => {
  const customer = await prisma.customers.findFirst({
    where: { id: parseInt(customerId), ...scopeCustomerTenant(tenantId) },
    select: { id: true }
  });
  if (!customer) {
    const error = new Error('Customer not found');
    error.statusCode = 404;
    throw error;
  }
};

const ensureIndustry = async (industry) => {
  if (!industry) return;
  try {
    await prisma.industries.upsert({
      where: { name: industry.trim() },
      update: {},
      create: { name: industry.trim() }
    });
  } catch (err) {
    console.error('Error ensuring industry:', err);
  }
};

const mapSalesChannel = (channel) => {
  if (channel === 'Direct Selling') return 'Direct_Selling';
  if (channel === 'Agency Factor') return 'Agency_Factor';
  return channel;
};

const DEFAULT_STATUS_EXCLUDE_CHURNED = '__exclude_churned__';

const buildStatusWhereFilter = (rawStatus) => {
  const normalized = String(rawStatus || '').trim();
  if (!normalized || normalized === 'All') return undefined;

  const statuses = normalized
    .split(',')
    .map((item) => String(item || '').trim())
    .filter(Boolean);

  if (statuses.length === 0) return undefined;

  const includesDefaultExcludeChurned = statuses.includes(DEFAULT_STATUS_EXCLUDE_CHURNED);
  const explicitStatuses = statuses.filter((item) => item !== DEFAULT_STATUS_EXCLUDE_CHURNED);

  if (explicitStatuses.length > 0) {
    if (explicitStatuses.length === 1) return explicitStatuses[0];
    return { in: explicitStatuses };
  }

  if (includesDefaultExcludeChurned) {
    return { not: 'Churned' };
  }

  return undefined;
};

const assertFollowingMemberWriteAccess = (canEditFollowingFields, payload) => {
  const hasFollowingMember = Object.prototype.hasOwnProperty.call(payload || {}, 'followingMember');
  if (hasFollowingMember && !canEditFollowingFields) {
    const error = new Error('Forbidden: only users with customers edit permission can modify following member');
    error.statusCode = 403;
    throw error;
  }
};

const assertAccountManagerWriteAccess = (canEditFollowingFields, payload) => {
  const hasFollowingSalesMember = Object.prototype.hasOwnProperty.call(payload || {}, 'followingSalesMember');
  const hasLegacyFollowing = Object.prototype.hasOwnProperty.call(payload || {}, 'accountManager');
  if ((hasFollowingSalesMember || hasLegacyFollowing) && !canEditFollowingFields) {
    const error = new Error(
      'Forbidden: Customers API edit and page action Edit Following Sales Field are required to modify Following Sales',
    );
    error.statusCode = 403;
    throw error;
  }
};

/**
 * @param {string} userName
 * @param {{ restrictToOwnFollowingSales?: boolean }} [options]
 * When `restrictToOwnFollowingSales` is true (user lacks PAGE_CUSTOMERS_VIEW_ALL), only rows
 * where `following_sales_member` matches `userName` are returned — same scope as paginated list mode.
 */
export const getAllCustomers = async (arg1, arg2 = {}, arg3 = null, arg4 = null) => {
  const userName = typeof arg2 === 'string' ? arg2 : arg1;
  const options = typeof arg2 === 'string' ? (arg3 || {}) : (arg2 || {});
  const tenantId = typeof arg2 === 'string' ? arg4 : arg3;
  const restrictToOwnFollowingSales = Boolean(options.restrictToOwnFollowingSales);
  const tid = requireTenantId(tenantId, 'customers.getAllCustomers');
  const where = { tenant_id: tid };

  if (restrictToOwnFollowingSales) {
    const trimmed = userName != null ? String(userName).trim() : '';
    if (!trimmed) {
      return [];
    }
    where.following_sales_member = trimmed;
  }

  const customers = await prisma.customers.findMany({
    where,
    include: {
      agencies: true,
      contacts: true,
      interactions: {
        orderBy: { date: 'desc' }
      },
      bank_accounts: true,
      orders: {
        orderBy: { created_at: 'desc' }
      },
      customer_addresses: true
    },
    orderBy: { updated_at: 'desc' }
  });

  return customers;
};

export const getCustomerList = async ({
  userName,
  page = 1,
  limit = 10,
  search = '',
  status,
  sortBy = 'updated_at',
  sortDir = 'desc',
  /** When true, only rows where `following_sales_member` equals `userName` (trimmed). */
  restrictToOwnFollowingSales = false,
  tenantId = null
}) => {
  const tid = requireTenantId(tenantId, 'customers.getCustomerList');
  const andClauses = [];
  andClauses.push({ tenant_id: tid });

  const statusWhereFilter = buildStatusWhereFilter(status);
  if (statusWhereFilter !== undefined) {
    andClauses.push({ status: statusWhereFilter });
  }

  if (restrictToOwnFollowingSales && userName && String(userName).trim()) {
    andClauses.push({ following_sales_member: String(userName).trim() });
  }

  if (search && search.trim()) {
    const term = search.trim();
    andClauses.push({
      OR: [
        { company_name: { contains: term } },
        { short_name: { contains: term } },
        { industry: { contains: term } },
        { city: { contains: term } },
        { region: { contains: term } },
        { following_sales_member: { contains: term } }
      ]
    });
  }

  const where =
    andClauses.length === 0 ? {} : andClauses.length === 1 ? andClauses[0] : { AND: andClauses };

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const skip = (pageNum - 1) * pageSize;
  const allowedSortFields = new Set(['updated_at', 'created_at', 'company_name', 'status', 'following_sales_member']);
  const normalizedSortBy = allowedSortFields.has(sortBy) ? sortBy : 'updated_at';
  const normalizedSortDir = String(sortDir).toLowerCase() === 'asc' ? 'asc' : 'desc';

  const [total, customers] = await Promise.all([
    prisma.customers.count({ where }),
    prisma.customers.findMany({
      where,
      select: {
        id: true,
        company_name: true,
        short_name: true,
        industry: true,
        region: true,
        country: true,
        city: true,
        status: true,
        sales_channel: true,
        agency_id: true,
        employee_count: true,
        phone_number: true,
        tax_id: true,
        website: true,
        supplier_platform: true,
        logo: true,
        following_sales_member: true,
        tags: true,
        import_background: true,
        product_line_id: true,
        created_at: true,
        updated_at: true
      },
      orderBy: { [normalizedSortBy]: normalizedSortDir },
      skip,
      take: pageSize
    })
  ]);

  return {
    data: customers,
    pagination: {
      total,
      page: pageNum,
      limit: pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    }
  };
};

export const getCustomerById = async (id, arg2, arg3 = null, arg4 = null) => {
  const tenantId = arg4 ?? arg3;
  const where = { id: parseInt(id), ...scopeCustomerTenant(tenantId, 'customers.getCustomerById') };
  // Customer detail is intentionally global: all members can access customer records.

  const customer = await prisma.customers.findFirst({
    where,
    include: {
      agencies: true,
      contacts: true,
      interactions: {
        include: {
          contacts: true
        },
        orderBy: { date: 'desc' }
      },
      bank_accounts: true,
      orders: {
        orderBy: { created_at: 'desc' }
      },
      customer_addresses: true
    }
  });

  return customer;
};

export const getCustomerByIdForSalesProjectDetail = async (id, arg2, arg3 = null, arg4 = null) => {
  const tenantId = arg4 ?? arg3;
  const where = { id: parseInt(id), ...scopeCustomerTenant(tenantId, 'customers.getCustomerByIdForSalesProjectDetail') };
  // Directory/detail access for linked sales project views is global.

  const customer = await prisma.customers.findFirst({
    where,
    select: {
      id: true,
      company_name: true,
      short_name: true,
      logo: true,
      sales_module_ids: true,
      contacts: {
        select: {
          id: true,
          name: true,
          role: true
        },
        orderBy: { name: 'asc' }
      }
    }
  });

  return customer;
};

export const getCustomerInteractions = async (id, tenantId = null) => {
  const interactions = await prisma.interactions.findMany({
    where: {
      customer_id: parseInt(id),
      ...scopeCustomerRelationTenant(tenantId, 'customers.getCustomerInteractions')
    },
    include: {
      contacts: true
    },
    orderBy: [
      { date: 'desc' },
      { id: 'desc' }
    ]
  });
  return interactions;
};

export const getCustomerContacts = async (id, tenantId = null) => {
  const contacts = await prisma.contacts.findMany({
    where: {
      customer_id: parseInt(id),
      ...scopeCustomerRelationTenant(tenantId, 'customers.getCustomerContacts')
    }
  });
  return contacts;
};

export const getCustomerDirectory = async ({
  ids = [],
  userName,
  restrictToOwnFollowingSales = false,
  tenantId = null
} = {}) => {
  const tid = requireTenantId(tenantId, 'customers.getCustomerDirectory');
  const andClauses = [];
  andClauses.push({ tenant_id: tid });

  const normalizedIds = (Array.isArray(ids) ? ids : String(ids || '').split(','))
    .map((id) => Number.parseInt(String(id).trim(), 10))
    .filter((id) => Number.isFinite(id));
  if (normalizedIds.length > 0) {
    andClauses.push({ id: { in: Array.from(new Set(normalizedIds)) } });
  }

  if (restrictToOwnFollowingSales && userName && String(userName).trim()) {
    andClauses.push({ following_sales_member: String(userName).trim() });
  }

  const where =
    andClauses.length === 0 ? {} : andClauses.length === 1 ? andClauses[0] : { AND: andClauses };

  const rows = await prisma.customers.findMany({
    where,
    select: {
      id: true,
      company_name: true,
      short_name: true,
      logo: true
    },
    orderBy: { company_name: 'asc' }
  });

  return rows.map((row) => ({
    id: String(row.id),
    companyName: row.company_name || '',
    shortName: row.short_name || '',
    logo: row.logo || ''
  }));
};

export const createCustomer = async (data, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.createCustomer');
  const {
    companyName, shortName, industry, region, country, city, status,
    salesChannel, agencyId, employeeCount, phoneNumber, taxId,
    website, supplierPlatform, followingSalesMember, tags, salesModuleIds, importBackground, addresses, logo, productLineId
  } = data;

  await ensureIndustry(industry);

  const encryptedPhone = await encrypt(phoneNumber, tid);

  // Prepare nested create for addresses
  const addressesCreate = (addresses && Array.isArray(addresses))
    ? {
      create: addresses.map(addr => ({
        tenant_id: tid,
        type: addr.type || 'HQ',
        address: addr.address
      }))
    }
    : undefined;

  const newCustomer = await prisma.customers.create({
    data: {
      ...withTenantId({}, tid),
      company_name: companyName,
      short_name: shortName,
      industry,
      region,
      country,
      city,
      status: status,
      sales_channel: mapSalesChannel(salesChannel || 'Direct Selling'),
      agency_id: agencyId ? parseInt(agencyId) : null,
      employee_count: employeeCount,
      phone_number: encryptedPhone,
      tax_id: taxId,
      website,
      supplier_platform: supplierPlatform,
      following_sales_member: String(followingSalesMember || '').trim() || null,
      tags: tags || [],
      sales_module_ids: Array.isArray(salesModuleIds) ? salesModuleIds.map((id) => String(id)).filter(Boolean) : [],
      product_line_id: productLineId ? String(productLineId).trim() || null : null,
      import_background: importBackground,
      customer_addresses: addressesCreate,
      logo
    },
    include: {
      customer_addresses: true,
      contacts: true,
      bank_accounts: true,
      interactions: true,
      orders: true,
      agencies: true
    }
  });

  logAction('0', userName, 'CREATE', 'Customer', newCustomer.id.toString(), `Created customer: ${companyName}`, null, tid);

  return newCustomer;
};

export const batchCreateCustomers = async (customersData, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.batchCreateCustomers');
  const results = [];

  // Use a transaction for the batch
  await prisma.$transaction(async (tx) => {
    for (const customer of customersData) {
      const {
        companyName, shortName, industry, region, country, city, status,
        salesChannel, agencyId, employeeCount, phoneNumber, taxId,
        website, supplierPlatform, followingSalesMember, tags, importBackground, addresses, productLineId
      } = customer;

      if (!companyName) continue;

      if (industry) {
        // Re-implement ensureIndustry logic within transaction or just use separate calls.
        // Since industries table is independent, we can await generic ensureIndustry or just do it here.
        // upsert is safe.
        await tx.industries.upsert({
          where: { name: industry.trim() },
          update: {},
          create: { name: industry.trim() }
        });
      }

      const encryptedPhone = await encrypt(phoneNumber, tid);

      const addressesCreate = (addresses && Array.isArray(addresses))
        ? {
          create: addresses.map(addr => ({
            tenant_id: tid,
            type: addr.type || 'HQ',
            address: addr.address
          })).filter(a => a.address) // Filter empty addresses as in original logic
        }
        : undefined;

      const newCustomer = await tx.customers.create({
        data: withTenantId(
          {
            company_name: companyName,
            short_name: shortName,
            industry,
            region,
            country,
            city,
            status: status || 'Prospect',
            sales_channel: mapSalesChannel(salesChannel || 'Direct Selling'),
            agency_id: agencyId ? parseInt(agencyId) : null,
            employee_count: employeeCount,
            phone_number: encryptedPhone,
            tax_id: taxId,
            website,
            supplier_platform: supplierPlatform,
            following_sales_member: String(followingSalesMember || '').trim() || null,
            tags: tags || [],
            product_line_id: productLineId ? String(productLineId).trim() || null : null,
            import_background: importBackground,
            customer_addresses: addressesCreate
          },
          tid
        )
      });

      results.push(newCustomer);
    }
  });

  return results;
};

export const updateCustomer = async (id, data, userName, _userRole = '', canEditFollowingFields = false, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.updateCustomer');
  const {
    companyName, shortName, industry, region, country, city, status,
    salesChannel, agencyId, employeeCount, phoneNumber, taxId,
    website, supplierPlatform, followingSalesMember, tags, salesModuleIds, importBackground, logo, productLineId
  } = data;
  assertAccountManagerWriteAccess(canEditFollowingFields, data);

  if (industry) {
    await ensureIndustry(industry);
  }

  const updateData = {};
  if (companyName !== undefined) updateData.company_name = companyName;
  if (shortName !== undefined) updateData.short_name = shortName;
  if (industry !== undefined) updateData.industry = industry;
  if (region !== undefined) updateData.region = region;
  if (country !== undefined) updateData.country = country;
  if (city !== undefined) updateData.city = city;
  if (status !== undefined) updateData.status = status;
  if (salesChannel !== undefined) updateData.sales_channel = mapSalesChannel(salesChannel);
  if (agencyId !== undefined) updateData.agency_id = agencyId ? parseInt(agencyId) : null;
  if (employeeCount !== undefined) updateData.employee_count = employeeCount;
  if (taxId !== undefined) updateData.tax_id = taxId;
  if (website !== undefined) updateData.website = website;
  if (supplierPlatform !== undefined) updateData.supplier_platform = supplierPlatform;
  if (followingSalesMember !== undefined) updateData.following_sales_member = String(followingSalesMember || '').trim() || null;
  if (tags !== undefined) updateData.tags = tags;
  if (salesModuleIds !== undefined) {
    updateData.sales_module_ids = Array.isArray(salesModuleIds)
      ? salesModuleIds.map((id) => String(id)).filter(Boolean)
      : [];
  }
  if (importBackground !== undefined) updateData.import_background = importBackground;
  if (logo !== undefined) updateData.logo = logo;
  if (productLineId !== undefined) updateData.product_line_id = productLineId ? String(productLineId).trim() || null : null;

  if (phoneNumber) {
    updateData.phone_number = await encrypt(phoneNumber, tid);
  }

  if (Object.keys(updateData).length > 0) {
    updateData.updated_at = new Date();
  }

  const existing = await prisma.customers.findFirst({
    where: { id: parseInt(id), ...scopeCustomerTenant(tid, 'customers.updateCustomer.exists') },
    select: { id: true }
  });
  if (!existing) {
    const err = new Error('Customer not found');
    err.statusCode = 404;
    throw err;
  }

  const updatedCustomer = await prisma.customers.update({
    where: { id: parseInt(id) },
    data: updateData,
    include: {
      customer_addresses: true,
      contacts: true,
      bank_accounts: true,
      interactions: true,
      orders: true,
      agencies: true
    }
  });

  logAction('0', userName, 'UPDATE', 'Customer', id.toString(), `Updated customer: ${updatedCustomer.company_name}`, null, tid);

  return updatedCustomer;
};

export const addContact = async (customerId, data, userName, _userRole = '', canEditFollowingFields = false, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.addContact');
  const { name, gender, role, email, phone, followingMember, communicationChannel } = data;
  assertFollowingMemberWriteAccess(canEditFollowingFields, data);

  await assertCustomerExists(customerId, tid);

  const encryptedEmail = await encrypt(email, tid);
  const encryptedPhone = await encrypt(phone, tid);

  const newContact = await prisma.contacts.create({
    data: {
      ...withTenantId({}, tid),
      customer_id: parseInt(customerId),
      name,
      gender,
      role,
      email: encryptedEmail,
      phone: encryptedPhone,
      following_member: canEditFollowingFields ? (followingMember || null) : null,
      communication_channel: communicationChannel
    }
  });

  logAction('0', userName, 'CREATE', 'Contact', newContact.id.toString(), `Added contact ${name} to customer ${customerId}`, null, tid);

  return newContact;
};

export const getCustomerFollowUps = async (customerId, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.getCustomerFollowUps');
  await assertCustomerExists(customerId, tid);
  return prisma.customer_follow_ups.findMany({
    where: {
      customer_id: parseInt(customerId),
      ...scopeCustomerRelationTenant(tid, 'customers.getCustomerFollowUps')
    },
    orderBy: { created_at: 'desc' }
  });
};

export const createCustomerFollowUp = async (customerId, data, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.createCustomerFollowUp');
  const { description, type } = data || {};
  await assertCustomerExists(customerId, tid);

  const followUp = await prisma.customer_follow_ups.create({
    data: {
      ...withTenantId({}, tid),
      customer_id: parseInt(customerId),
      type: type || 'Update',
      description,
      created_by: userName || 'System'
    }
  });

  logAction('0', userName || 'System', 'CREATE', 'CustomerFollowUp', followUp.id.toString(), `Created follow-up for customer ${customerId}`, null, tid);
  return followUp;
};

export const updateCustomerFollowUp = async (customerId, followUpId, data, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.updateCustomerFollowUp');
  const existing = await prisma.customer_follow_ups.findFirst({
    where: {
      id: parseInt(followUpId),
      customer_id: parseInt(customerId),
      ...scopeCustomerRelationTenant(tid, 'customers.updateCustomerFollowUp')
    }
  });
  if (!existing) {
    const error = new Error('Customer follow-up not found');
    error.statusCode = 404;
    throw error;
  }

  const followUp = await prisma.customer_follow_ups.update({
    where: { id: parseInt(followUpId) },
    data: {
      type: data?.type || 'Update',
      description: data?.description,
      updated_at: new Date()
    }
  });

  logAction('0', userName || 'System', 'UPDATE', 'CustomerFollowUp', followUp.id.toString(), `Updated follow-up ${followUp.id} for customer ${customerId}`, null, tid);
  return followUp;
};

export const deleteCustomerFollowUp = async (customerId, followUpId, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.deleteCustomerFollowUp');
  const existing = await prisma.customer_follow_ups.findFirst({
    where: {
      id: parseInt(followUpId),
      customer_id: parseInt(customerId),
      ...scopeCustomerRelationTenant(tid, 'customers.deleteCustomerFollowUp')
    }
  });
  if (!existing) {
    const error = new Error('Customer follow-up not found');
    error.statusCode = 404;
    throw error;
  }

  await prisma.customer_follow_ups.delete({
    where: { id: parseInt(followUpId) }
  });

  logAction('0', userName || 'System', 'DELETE', 'CustomerFollowUp', followUpId.toString(), `Deleted follow-up ${followUpId} for customer ${customerId}`, null, tid);
  return { message: 'Follow-up deleted successfully' };
};

export const deleteCustomer = async (id, userName, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'customers.deleteCustomer');
  const customer = await prisma.customers.findFirst({
    where: { id: parseInt(id), ...scopeCustomerTenant(tid, 'customers.deleteCustomer') }
  });

  if (!customer) {
    throw new Error('Customer not found');
  }

  // Delete customer (cascading deletes will handle related records)
  await prisma.customers.delete({
    where: { id: parseInt(id) }
  });

  logAction('0', userName, 'DELETE', 'Customer', id.toString(), `Deleted customer: ${customer.company_name || customer.id}`, null, tid);

  return { success: true, message: 'Customer deleted successfully' };
};
