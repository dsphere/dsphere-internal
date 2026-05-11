import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { encrypt } from '../../encryption.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const ensureChannel = async (channel, tenantId) => {
  if (!channel) return;
  const tid = requireTenantId(tenantId, 'agency.ensureChannel');
  try {
    await prisma.communication_channels.upsert({
      where: { name: channel.trim() },
      update: { tenant_id: tid },
      create: { name: channel.trim(), tenant_id: tid },
    });
  } catch (err) {
    console.error('Error ensuring channel:', err);
  }
};

export const getAllAgencies = async (arg1, arg2, arg3) => {
  const userName = arg3 !== undefined ? arg2 : arg1;
  const tenantId = arg3 !== undefined ? arg3 : arg2;
  const tid = requireTenantId(tenantId, 'getAllAgencies');
  const where = ['a.tenant_id = ?'];
  const params = [tid];
  if (userName) {
    where.push('a.account_manager = ?');
    params.push(userName);
  } else {
    where.push('1 = 0');
  }
  const agencies = await prisma.$queryRawUnsafe(
    `SELECT a.* FROM agencies a WHERE ${where.join(' AND ')} ORDER BY a.created_at DESC`,
    ...params
  );
  const ids = agencies.map((a) => Number(a.id)).filter(Number.isFinite);
  const contacts = ids.length > 0
    ? await prisma.$queryRawUnsafe(
      `SELECT * FROM agency_contacts WHERE tenant_id = ? AND agency_id IN (${ids.map(() => '?').join(',')}) ORDER BY id DESC`,
      tid,
      ...ids
    )
    : [];
  const byAgency = new Map();
  for (const c of contacts) {
    const key = Number(c.agency_id);
    if (!byAgency.has(key)) byAgency.set(key, []);
    byAgency.get(key).push(c);
  }
  return agencies.map((a) => ({ ...a, agency_contacts: byAgency.get(Number(a.id)) || [] }));
};

export const getAgencyById = async (id, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const rows = await prisma.$queryRawUnsafe(
    'SELECT * FROM agencies WHERE id = ? AND tenant_id = ? LIMIT 1',
    parseInt(id),
    tid
  );
  const agency = rows[0];
  if (!agency) return null;
  const contacts = await prisma.$queryRawUnsafe(
    'SELECT * FROM agency_contacts WHERE agency_id = ? AND tenant_id = ? ORDER BY id DESC',
    parseInt(id),
    tid
  );
  return { ...agency, agency_contacts: contacts };
};

export const createAgency = async (data, userName, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const { agencyName, companyName, shortName, type, partnershipStatus, agentLevel, employeeCount, accountManager, tags, logo } = data;

  // Allow agencyName or companyName (frontend compatibility)
  const name = agencyName || companyName;

  const created = await prisma.agencies.create({
    data: {
      agency_name: name,
      short_name: shortName || null,
      type: type || 'Organization',
      partnership_status: partnershipStatus || 'Negotiating',
      agent_level: agentLevel || 'Personal',
      employee_count: employeeCount ?? null,
      account_manager: accountManager || null,
      tags: tags || [],
      logo: logo || null
    }
  });
  await prisma.$executeRawUnsafe('UPDATE agencies SET tenant_id = ? WHERE id = ?', tid, created.id);
  const [newAgency] = await prisma.$queryRawUnsafe('SELECT * FROM agencies WHERE id = ? AND tenant_id = ? LIMIT 1', created.id, tid);

  logAction('0', userName, 'CREATE', 'Agency', newAgency.id.toString(), `Created agency: ${name}`, null, tid);

  return newAgency;
};

export const updateAgency = async (id, data, userName, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const { agencyName, companyName, shortName, type, partnershipStatus, agentLevel, employeeCount, accountManager, tags, logo } = data;

  const name = agencyName || companyName;

  await prisma.$executeRawUnsafe(
    `UPDATE agencies
       SET agency_name = ?, short_name = ?, type = ?, partnership_status = ?, agent_level = ?,
           employee_count = ?, account_manager = ?, tags = ?, logo = ?, updated_at = NOW()
     WHERE id = ? AND tenant_id = ?`,
    name,
    shortName || null,
    type || 'Organization',
    partnershipStatus || 'Negotiating',
    agentLevel || 'Personal',
    employeeCount ?? null,
    accountManager || null,
    JSON.stringify(tags || []),
    logo || null,
    parseInt(id),
    tid
  );
  const [updatedAgency] = await prisma.$queryRawUnsafe(
    'SELECT * FROM agencies WHERE id = ? AND tenant_id = ? LIMIT 1',
    parseInt(id),
    tid
  );

  logAction('0', userName, 'UPDATE', 'Agency', id, `Updated agency: ${name}`, null, tid);

  return updatedAgency;
};

export const deleteAgency = async (id, userName, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const [agency] = await prisma.$queryRawUnsafe(
    'SELECT * FROM agencies WHERE id = ? AND tenant_id = ? LIMIT 1',
    parseInt(id),
    tid
  );
  if (!agency) return false;

  await prisma.$executeRawUnsafe('DELETE FROM agencies WHERE id = ? AND tenant_id = ?', parseInt(id), tid);

  logAction('0', userName, 'DELETE', 'Agency', id, `Deleted agency: ${agency.agency_name}`, null, tid);

  return true;
};

// --- Agency Contacts ---

export const createAgencyContact = async (agencyId, data, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const { name, gender, role, email, phone, followingMember, communicationChannel } = data;

  await ensureChannel(communicationChannel, tid);

  const encryptedEmail = encrypt(email);
  const encryptedPhone = encrypt(phone);

  const [agency] = await prisma.$queryRawUnsafe(
    'SELECT id FROM agencies WHERE id = ? AND tenant_id = ? LIMIT 1',
    parseInt(agencyId),
    tid
  );
  if (!agency) throw new Error('Agency not found');
  const created = await prisma.agency_contacts.create({
    data: {
      agency_id: parseInt(agencyId),
      name: name || null,
      gender: gender || null,
      role: role || null,
      email: encryptedEmail || null,
      phone: encryptedPhone || null,
      following_member: followingMember || null,
      communication_channel: communicationChannel || null
    }
  });
  await prisma.$executeRawUnsafe('UPDATE agency_contacts SET tenant_id = ? WHERE id = ?', tid, created.id);
  const [newContact] = await prisma.$queryRawUnsafe('SELECT * FROM agency_contacts WHERE id = ? AND tenant_id = ? LIMIT 1', created.id, tid);
  return newContact;
};

export const updateAgencyContact = async (id, data, userName, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const { name, gender, role, email, phone, followingMember, communicationChannel } = data;

  await ensureChannel(communicationChannel, tid);

  const encryptedEmail = encrypt(email);
  const encryptedPhone = encrypt(phone);

  await prisma.$executeRawUnsafe(
    `UPDATE agency_contacts
       SET name = ?, gender = ?, role = ?, email = ?, phone = ?, following_member = ?, communication_channel = ?
     WHERE id = ? AND tenant_id = ?`,
    name || null,
    gender || null,
    role || null,
    encryptedEmail || null,
    encryptedPhone || null,
    followingMember || null,
    communicationChannel || null,
    parseInt(id),
    tid
  );
  const [updatedContact] = await prisma.$queryRawUnsafe(
    'SELECT * FROM agency_contacts WHERE id = ? AND tenant_id = ? LIMIT 1',
    parseInt(id),
    tid
  );

  logAction('0', userName, 'UPDATE', 'AgencyContact', id, `Updated agency contact: ${name}`, null, tid);

  return updatedContact;
};

export const deleteAgencyContact = async (id, userName, tenantId) => {
  const tid = requireTenantId(tenantId, 'agency');
  const [contact] = await prisma.$queryRawUnsafe(
    'SELECT * FROM agency_contacts WHERE id = ? AND tenant_id = ? LIMIT 1',
    parseInt(id),
    tid
  );
  if (!contact) return false;

  await prisma.$executeRawUnsafe(
    'DELETE FROM agency_contacts WHERE id = ? AND tenant_id = ?',
    parseInt(id),
    tid
  );

  logAction('0', userName, 'DELETE', 'AgencyContact', id, `Deleted agency contact: ${contact.name}`, null, tid);

  return true;
};
