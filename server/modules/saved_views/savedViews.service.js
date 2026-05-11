import prisma from '../../utils/prisma.js';
import { prismaTenantData, prismaTenantWhere } from '../../utils/tenantScope.js';

const MAX_VIEWS_PER_PAGE = 20;

const scope = (userId, pageKey, tenantId) => ({
  user_id: userId,
  page_key: pageKey,
  ...prismaTenantWhere(tenantId),
});

export const getSavedViews = async (userId, pageKey, tenantId) => {
  const rows = await prisma.saved_views.findMany({
    where: scope(userId, pageKey, tenantId),
    orderBy: { position: 'asc' },
  });
  return rows.map(mapView);
};

export const putSavedViews = async (userId, pageKey, views, tenantId) => {
  const capped = (views || []).slice(0, MAX_VIEWS_PER_PAGE);

  await prisma.saved_views.deleteMany({
    where: scope(userId, pageKey, tenantId),
  });

  if (capped.length === 0) return [];

  const tenantPayload = prismaTenantData(tenantId);
  const created = [];
  for (let i = 0; i < capped.length; i++) {
    const v = capped[i];
    const row = await prisma.saved_views.create({
      data: {
        user_id: userId,
        page_key: pageKey,
        label: String(v.label || 'Untitled').slice(0, 255),
        filter_snapshot: v.filterSnapshot || v.filter_snapshot || {},
        is_default: !!v.isDefault,
        position: i,
        updated_at: new Date(),
        ...tenantPayload,
      },
    });
    created.push(row);
  }
  return created.map(mapView);
};

const mapView = (r) => ({
  id: r.id,
  pageKey: r.page_key,
  label: r.label,
  filterSnapshot: r.filter_snapshot,
  isDefault: !!r.is_default,
  position: r.position,
});
