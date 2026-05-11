import prisma from '../../utils/prisma.js';
import { prismaTenantData, prismaTenantWhere } from '../../utils/tenantScope.js';

const MAX_RECENT_PER_USER = 20;

const scopeUser = (userId, tenantId) => ({
  user_id: userId,
  ...prismaTenantWhere(tenantId),
});

export const upsertRecentItem = async (userId, { entityType, entityId, title, url }, tenantId) => {
  const existing = await prisma.user_recent_items.findFirst({
    where: {
      user_id: userId,
      entity_type: entityType,
      entity_id: String(entityId),
      ...prismaTenantWhere(tenantId),
    },
  });

  const tenantPayload = prismaTenantData(tenantId);

  if (existing) {
    await prisma.user_recent_items.update({
      where: { id: existing.id },
      data: { title, url, visited_at: new Date() },
    });
  } else {
    await prisma.user_recent_items.create({
      data: {
        user_id: userId,
        entity_type: entityType,
        entity_id: String(entityId),
        title,
        url,
        visited_at: new Date(),
        ...tenantPayload,
      },
    });

    const count = await prisma.user_recent_items.count({ where: scopeUser(userId, tenantId) });
    if (count > MAX_RECENT_PER_USER) {
      const oldest = await prisma.user_recent_items.findMany({
        where: scopeUser(userId, tenantId),
        orderBy: { visited_at: 'asc' },
        take: count - MAX_RECENT_PER_USER,
        select: { id: true },
      });
      if (oldest.length > 0) {
        await prisma.user_recent_items.deleteMany({
          where: { id: { in: oldest.map((r) => r.id) } },
        });
      }
    }
  }
};

export const getRecentItems = async (userId, limit = 10, tenantId) => {
  const rows = await prisma.user_recent_items.findMany({
    where: scopeUser(userId, tenantId),
    orderBy: { visited_at: 'desc' },
    take: Math.min(limit, MAX_RECENT_PER_USER),
  });
  return rows.map((r) => ({
    entityType: r.entity_type,
    entityId: r.entity_id,
    title: r.title,
    url: r.url,
    visitedAt: r.visited_at,
  }));
};
