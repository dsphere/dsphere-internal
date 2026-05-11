import prisma from '../../utils/prisma.js';
import { encrypt, decrypt } from '../../encryption.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

const enc = (v, tenantId) => (v ? encrypt(v, tenantId) : v);
const dec = (v, tenantId) => (v ? decrypt(v, tenantId) : v);

const formatLog = (row, tenantId) => {
  if (!row) return null;
  return {
    id: row.id,
    customerId: row.customer_id,
    title: dec(row.title, tenantId),
    content: dec(row.content, tenantId),
    environment: dec(row.environment, tenantId),
    version: dec(row.version, tenantId),
    deployDate: row.deploy_date,
    status: row.status,
    encrypted: true,
    createdBy: row.created_by,
    createdByName: row.users_customer_deploy_logs_created_byTousers?.name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export async function getDeployLogs(customerId, tenantId) {
  const tid = requireTenantId(tenantId, 'customerDeployLogs.getDeployLogs');
  const rows = await prisma.customer_deploy_logs.findMany({
    where: { customer_id: Number(customerId), tenant_id: tid },
    orderBy: { deploy_date: 'desc' },
    include: {
      users_customer_deploy_logs_created_byTousers: {
        select: { name: true },
      },
    },
  });
  return rows.map((row) => formatLog(row, tid));
}

export async function getDeployLogById(id, tenantId) {
  const tid = requireTenantId(tenantId, 'customerDeployLogs.getDeployLogById');
  const row = await prisma.customer_deploy_logs.findFirst({
    where: { id: Number(id), tenant_id: tid },
    include: {
      users_customer_deploy_logs_created_byTousers: {
        select: { name: true },
      },
    },
  });
  return formatLog(row, tid);
}

export async function createDeployLog(customerId, data, createdByUserId, tenantId) {
  const tid = requireTenantId(tenantId, 'customerDeployLogs.createDeployLog');
  const row = await prisma.customer_deploy_logs.create({
    data: withTenantId(
      {
      customer_id: Number(customerId),
      title: enc(data.title, tid),
      content: enc(data.content || null, tid),
      environment: enc(data.environment || null, tid),
      version: enc(data.version || null, tid),
      deploy_date: data.deployDate ? new Date(data.deployDate) : null,
      status: data.status || 'Planned',
      created_by: createdByUserId ? Number(createdByUserId) : null,
      },
      tid
    ),
    include: {
      users_customer_deploy_logs_created_byTousers: {
        select: { name: true },
      },
    },
  });
  return formatLog(row, tid);
}

export async function updateDeployLog(id, data, tenantId) {
  const tid = requireTenantId(tenantId, 'customerDeployLogs.updateDeployLog');
  const existing = await prisma.customer_deploy_logs.findFirst({
    where: { id: Number(id), tenant_id: tid },
    select: { id: true }
  });
  if (!existing) {
    const error = new Error('Deploy log not found');
    error.statusCode = 404;
    throw error;
  }
  const updateData = {};
  if (data.title !== undefined) updateData.title = enc(data.title, tid);
  if (data.content !== undefined) updateData.content = enc(data.content, tid);
  if (data.environment !== undefined) updateData.environment = enc(data.environment, tid);
  if (data.version !== undefined) updateData.version = enc(data.version, tid);
  if (data.deployDate !== undefined) updateData.deploy_date = data.deployDate ? new Date(data.deployDate) : null;
  if (data.status !== undefined) updateData.status = data.status;
  updateData.updated_at = new Date();

  const row = await prisma.customer_deploy_logs.update({
    where: { id: Number(id) },
    data: updateData,
    include: {
      users_customer_deploy_logs_created_byTousers: {
        select: { name: true },
      },
    },
  });
  return formatLog(row, tid);
}

export async function deleteDeployLog(id, tenantId) {
  const tid = requireTenantId(tenantId, 'customerDeployLogs.deleteDeployLog');
  const existing = await prisma.customer_deploy_logs.findFirst({
    where: { id: Number(id), tenant_id: tid },
    select: { id: true }
  });
  if (!existing) {
    const error = new Error('Deploy log not found');
    error.statusCode = 404;
    throw error;
  }
  await prisma.customer_deploy_logs.delete({ where: { id: Number(id) } });
}
