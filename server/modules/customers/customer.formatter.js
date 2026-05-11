import { decryptSync } from '../../encryption.js';
import { formatOrder } from '../../helpers.js';

export const formatContact = (c) => ({
  id: c.id.toString(),
  name: c.name,
  gender: c.gender,
  role: c.role,
  email: decryptSync(c.email),
  phone: decryptSync(c.phone),
  followingMember: c.following_member,
  communicationChannel: c.communication_channel
});

export const formatInteraction = (i) => ({
  id: i.id.toString(),
  type: i.type,
  date: new Date(i.date).toISOString().split('T')[0],
  summary: i.summary,
  details: i.details,
  sentiment: i.sentiment,
  createdBy: i.created_by,
  contactId: i.contact_id ? i.contact_id.toString() : undefined,
  contactName: i.contacts ? i.contacts.name : i.contact_name // Handle Prisma relation or raw join
});

export const formatCustomer = (row) => {
  const contacts = row.contacts || [];
  const interactions = row.interactions || [];
  const bankAccounts = row.bank_accounts || [];
  const orders = row.orders || [];
  const addresses = row.customer_addresses || [];
  let salesModuleIdsRaw = row.sales_module_ids;
  if (typeof row.sales_module_ids === 'string') {
    try {
      salesModuleIdsRaw = JSON.parse(row.sales_module_ids || '[]');
    } catch {
      salesModuleIdsRaw = [];
    }
  }
  const salesModuleIds = Array.isArray(salesModuleIdsRaw)
    ? salesModuleIdsRaw.map((id) => String(id)).filter(Boolean)
    : [];

  let lastInteractionDate = null;
  let lastInteractionSummary = null;
  if (interactions.length > 0) {
    // Assuming interactions are already ordered by date desc in the query
    lastInteractionDate = interactions[0].date;
    lastInteractionSummary = interactions[0].summary;
  }

  return {
    id: row.id.toString(),
    companyName: row.company_name,
    shortName: row.short_name,
    industry: row.industry,
    region: row.region,
    country: row.country,
    city: row.city,
    status: row.status,
    salesChannel: row.sales_channel || 'Direct Selling',
    agencyId: row.agency_id ? row.agency_id.toString() : undefined,
    agencyName: row.agencies ? row.agencies.agency_name : undefined,
    employeeCount: row.employee_count,
    annualRevenue: 0, // Not present in customers table
    phoneNumber: decryptSync(row.phone_number),
    taxId: row.tax_id,
    location: addresses.length > 0 ? addresses[0].address : (row.city ? `${row.city}, ${row.country}` : ''),
    addresses: addresses.map(a => ({
      id: a.id.toString(),
      type: a.type,
      address: a.address
    })),
    website: row.website,
    supplierPlatform: row.supplier_platform,
    logo: row.logo,
    followingSalesMember: row.following_sales_member || null,
    tags: typeof row.tags === 'string' ? JSON.parse(row.tags) : row.tags,
    salesModuleIds,
    productLineId: row.product_line_id || null,
    importBackground: row.import_background,
    createdAt: row.created_at ? new Date(row.created_at).toISOString().split('T')[0] : '',
    updatedAt: row.updated_at,
    lastInteractionDate: lastInteractionDate ? new Date(lastInteractionDate).toISOString().split('T')[0] : null,
    lastInteractionSummary: lastInteractionSummary,
    contacts: contacts.map(formatContact),
    bankAccounts: bankAccounts.map(b => ({
      id: b.id.toString(),
      bankName: b.bank_name,
      accountName: b.account_name,
      accountNumber: b.account_number,
      routingNumber: b.routing_number,
      swiftCode: b.swift_code,
      currency: b.currency
    })),
    interactions: interactions.map(formatInteraction),
    orders: orders.map(o => formatOrder({ ...o, company_name: row.company_name }))
  };
};
