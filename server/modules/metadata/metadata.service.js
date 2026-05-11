import prisma from '../../utils/prisma.js';

export const getIndustries = async () => {
  const industries = await prisma.industries.findMany({
    orderBy: { name: 'asc' },
    select: { name: true }
  });
  return industries.map(i => i.name);
};

export const getCommunicationChannels = async (tenantId = null) => {
  const where = tenantId ? { tenant_id: tenantId } : {};
  const channels = await prisma.communication_channels.findMany({
    where,
    orderBy: { name: 'asc' },
    select: { name: true }
  });
  return channels.map(c => c.name);
};
