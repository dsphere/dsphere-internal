import { decrypt } from '../../encryption.js';

export const formatAgencyContact = (c) => ({
  id: c.id.toString(),
  agencyId: c.agency_id,
  name: c.name,
  gender: c.gender,
  role: c.role,
  email: decrypt(c.email),
  phone: decrypt(c.phone),
  followingMember: c.following_member,
  communicationChannel: c.communication_channel
});

export const formatAgency = (row) => {
  const contacts = row.agency_contacts || [];

  return {
    id: row.id.toString(),
    agencyName: row.agency_name,
    companyName: row.agency_name, // Compatibility
    shortName: row.short_name,
    type: row.type || 'Organization',
    partnershipStatus: row.partnership_status || 'Negotiating',
    agentLevel: row.agent_level || 'Personal',
    salesChannel: 'Agency Factor',
    employeeCount: row.employee_count,
    accountManager: row.account_manager,
    tags: typeof row.tags === 'string' ? JSON.parse(row.tags) : row.tags,
    logo: row.logo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    contacts: contacts.map(formatAgencyContact),
    interactions: [] // Placeholder as in original code
  };
};
