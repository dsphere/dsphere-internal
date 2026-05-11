
import pool from './db.js';
import { decrypt } from './encryption.js';

export const formatOrder = (row) => ({
  id: row.id.toString(),
  customerId: row.customer_id.toString(),
  companyName: row.company_name, // Joined field
  projectName: row.project_name,
  startDate: row.start_date ? new Date(row.start_date).toISOString().split('T')[0] : '',
  endDate: row.end_date ? new Date(row.end_date).toISOString().split('T')[0] : '',
  requirement: row.requirement,
  deploymentType: row.deployment_type,
  payMode: row.pay_mode,
  orderType: row.order_type,
  productFeatures: typeof row.product_features === 'string' ? JSON.parse(row.product_features) : row.product_features || [],
  contractUrl: row.contract_url,
  licenseUrl: row.license_url,
  userCount: row.user_count,
  totalPrice: parseFloat(row.total_price),
  agreedUnitPrice: parseFloat(row.agreed_unit_price || 0),
  receivedPayment: parseFloat(row.received_payment),
  invoiceUrl: row.invoice_url,
  paymentSchedule: typeof row.payment_schedule === 'string' ? JSON.parse(row.payment_schedule) : row.payment_schedule || [],
  quoteId: row.quote_id ? row.quote_id.toString() : undefined
});

export const formatCustomer = (row, contacts = [], interactions = [], bankAccounts = [], orders = [], addresses = []) => ({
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
  // If row has associated_agency_name (from join), use it. 
  // Otherwise if it's an agency itself (from agencies table), fetch agency_name.
  agencyName: row.associated_agency_name || row.agency_name,
  employeeCount: row.employee_count,
  annualRevenue: parseFloat(row.annual_revenue || 0),
  phoneNumber: decrypt(row.phone_number),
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
  importBackground: row.import_background,
  createdAt: row.created_at ? new Date(row.created_at).toISOString().split('T')[0] : '',
  updatedAt: row.updated_at,
  lastInteractionDate: row.last_interaction_date ? new Date(row.last_interaction_date).toISOString().split('T')[0] : null,
  lastInteractionSummary: row.last_interaction_summary,
  contacts: contacts.map(c => ({
    id: c.id.toString(),
    name: c.name,
    gender: c.gender,
    role: c.role,
    email: decrypt(c.email),
    phone: decrypt(c.phone),
    followingMember: c.following_member,
    communicationChannel: c.communication_channel
  })),
  bankAccounts: bankAccounts.map(b => ({
    id: b.id.toString(),
    bankName: b.bank_name,
    accountName: b.account_name,
    accountNumber: b.account_number,
    routingNumber: b.routing_number,
    swiftCode: b.swift_code,
    currency: b.currency
  })),
  interactions: interactions.map(i => ({
    id: i.id.toString(),
    type: i.type,
    date: new Date(i.date).toISOString().split('T')[0],
    summary: i.summary,
    details: i.details,
    sentiment: i.sentiment,
    createdBy: i.created_by
  })),
  orders: orders.map(o => formatOrder({ ...o, company_name: row.company_name }))
});

export const formatAgency = (row, contacts = []) => ({
  id: row.id.toString(),
  agencyName: row.agency_name,
  companyName: row.agency_name, // Mapping for compatibility with shared components
  shortName: row.short_name,
  type: row.type || 'Organization',
  partnershipStatus: row.partnership_status || 'Negotiating',
  agentLevel: row.agent_level || 'Personal',
  // Mapping status for shared components compatibility
  status: row.partnership_status === 'Active' ? 'Active' : 'Prospect',
  salesChannel: 'Agency Factor',
  employeeCount: row.employee_count,
  annualRevenue: parseFloat(row.annual_revenue || 0),
  accountManager: row.account_manager,
  tags: typeof row.tags === 'string' ? JSON.parse(row.tags) : row.tags,
  updatedAt: row.updated_at,
  contacts: contacts.map(c => ({
    id: c.id.toString(),
    name: c.name,
    gender: c.gender,
    role: c.role,
    email: decrypt(c.email),
    phone: decrypt(c.phone),
    followingMember: c.following_member,
    communicationChannel: c.communication_channel
  })),
  // Empty stubs for compatibility
  bankAccounts: [],
  interactions: [],
  orders: [],
  addresses: []
});

export const ensureIndustry = async (industry) => {
  if (!industry) return;
  try {
    await pool.query('INSERT IGNORE INTO industries (name) VALUES (?)', [industry.trim()]);
  } catch (err) {
    console.error('Error ensuring industry:', err);
  }
};

export const ensureChannel = async (channel) => {
  if (!channel) return;
  try {
    await pool.query('INSERT IGNORE INTO communication_channels (name) VALUES (?)', [channel.trim()]);
  } catch (err) {
    console.error('Error ensuring channel:', err);
  }
};
