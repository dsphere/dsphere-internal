import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { encrypt } from '../../encryption.js';
import { withTenantId, requireTenantId } from '../../utils/tenantScope.js';

const scopeContactTenant = (tenantId) => (tenantId ? { tenant_id: tenantId } : {});
const scopeCustomerForContactLookup = (tenantId) => ({ tenant_id: requireTenantId(tenantId, 'scopeCustomerForContactLookup') });
const toNullableString = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
};

const assertFollowingMemberWriteAccess = (canEditFollowingFields, payload) => {
  const hasFollowingMember = Object.prototype.hasOwnProperty.call(payload || {}, 'followingMember');
  if (hasFollowingMember && !canEditFollowingFields) {
    const error = new Error('Forbidden: only users with customers edit permission can modify following member');
    error.statusCode = 403;
    throw error;
  }
};

const ensureChannel = async (channelName, tenantId) => {
  if (!channelName) return;
  const tid = requireTenantId(tenantId, 'contacts.ensureChannel');
  await prisma.communication_channels.upsert({
    where: { name: channelName },
    update: { tenant_id: tid },
    create: { name: channelName, tenant_id: tid },
  });
};

export const updateContact = async (id, data, userName, _userRole = '', canEditFollowingFields = false, tenantId = null) => {
  const { name, gender, role, email, phone, followingMember, communicationChannel } = data;
  assertFollowingMemberWriteAccess(canEditFollowingFields, data);

  const safeName = toNullableString(name) || '';
  const safeGender = toNullableString(gender);
  const safeRole = toNullableString(role) || '';
  const safeEmail = toNullableString(email);
  const safePhone = toNullableString(phone);
  const safeFollowingMember = toNullableString(followingMember);
  const safeCommunicationChannel = toNullableString(communicationChannel);

  await ensureChannel(safeCommunicationChannel, tenantId);

  const existing = await prisma.contacts.findFirst({
    where: { id: parseInt(id), ...scopeContactTenant(tenantId) }
  });
  if (!existing) {
    const err = new Error('Contact not found');
    err.statusCode = 404;
    throw err;
  }

  const encryptedEmail = await encrypt(safeEmail, tenantId);
  const encryptedPhone = await encrypt(safePhone, tenantId);

  const updatedContact = await prisma.contacts.update({
    where: { id: parseInt(id) },
    data: {
      name: safeName,
      gender: safeGender || null,
      role: safeRole,
      email: encryptedEmail,
      phone: encryptedPhone,
      ...(canEditFollowingFields ? { following_member: safeFollowingMember } : {}),
      communication_channel: safeCommunicationChannel
    }
  });

  logAction('0', userName, 'UPDATE', 'Contact', id, `Updated contact: ${safeName}`, null, tenantId);

  // Return unencrypted data as per original implementation response structure
  return {
    id,
    name: safeName,
    gender: safeGender,
    role: safeRole,
    email: safeEmail || '',
    phone: safePhone || '',
    followingMember: updatedContact.following_member || '',
    communicationChannel: safeCommunicationChannel || ''
  };
};

export const batchCreateContacts = async (contacts, userName, _userRole = '', canEditFollowingFields = false, tenantId = null) => {
  let count = 0;
  let skipped = 0;

  if (!canEditFollowingFields) {
    const hasFollowingMember = (contacts || []).some(
      (contact) => Object.prototype.hasOwnProperty.call(contact || {}, 'followingMember')
    );
    if (hasFollowingMember) {
      const error = new Error('Forbidden: only users with customers edit permission can modify following member');
      error.statusCode = 403;
      throw error;
    }
  }

  // Use transaction to ensure consistency, though original logic committed everything at the end.
  // Original logic: loop through contacts, skip if customer not found, insert valid ones.
  // We can do this within a transaction or just one by one. 
  // Since we need to look up customer ID for each contact, doing it one by one inside a transaction is safer.

  await prisma.$transaction(async (tx) => {
    for (const contact of contacts) {
      const { name, companyName, role, email, phone, gender, communicationChannel, followingMember } = contact;
      const safeName = toNullableString(name);
      const safeCompanyName = toNullableString(companyName);
      const safeRole = toNullableString(role) || '';
      const safeEmail = toNullableString(email);
      const safePhone = toNullableString(phone);
      const safeGender = toNullableString(gender);
      const safeCommunicationChannel = toNullableString(communicationChannel);
      const safeFollowingMember = toNullableString(followingMember);

      if (!safeName || !safeCompanyName) {
        skipped++;
        continue;
      }

      // 1. Find Customer ID by Company Name
      const customer = await tx.customers.findFirst({
        where: { company_name: safeCompanyName, ...scopeCustomerForContactLookup(tenantId) },
        select: { id: true }
      });

      if (!customer) {
        skipped++;
        continue;
      }

      // 2. Ensure Channel Exists
      if (safeCommunicationChannel) {
        const tid = tenantId != null ? String(tenantId).trim() : '';
        await tx.communication_channels.upsert({
          where: { name: safeCommunicationChannel },
          update: tid ? { tenant_id: tid } : {},
          create: { name: safeCommunicationChannel, ...(tid ? { tenant_id: tid } : {}) },
        });
      }

      const encryptedEmail = await encrypt(safeEmail, tenantId);
      const encryptedPhone = await encrypt(safePhone, tenantId);

      // 3. Insert Contact
      await tx.contacts.create({
        data: withTenantId(
          {
            customer_id: customer.id,
            name: safeName,
            gender: safeGender || null,
            role: safeRole,
            email: encryptedEmail,
            phone: encryptedPhone,
            following_member: canEditFollowingFields ? safeFollowingMember : null,
            communication_channel: safeCommunicationChannel
          },
          tenantId
        )
      });

      count++;
    }
  });

  logAction('0', userName, 'BATCH_IMPORT', 'Contact', '0', `Batch imported ${count} contacts. Skipped: ${skipped}`, null, tenantId);

  return { count, skipped };
};

export const deleteContact = async (id, userName, tenantId = null) => {
  const contact = await prisma.contacts.findFirst({
    where: { id: parseInt(id), ...scopeContactTenant(tenantId) },
    select: { name: true }
  });

  if (!contact) {
    const err = new Error('Contact not found');
    err.statusCode = 404;
    throw err;
  }

  const contactName = contact.name || 'Unknown';

  await prisma.contacts.delete({
    where: { id: parseInt(id) }
  });

  logAction('0', userName, 'DELETE', 'Contact', id, `Deleted contact: ${contactName}`, null, tenantId);
};
