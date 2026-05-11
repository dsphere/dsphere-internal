import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import { getResourceVersionResources } from '../quotations/quotationConfig.service.js';

/**
 * Flatten menu/strategy tree into [{ type, id, label }]. Features use flattenFeatureLabels instead.
 */
function flattenResourceLabels(type, raw, out) {
  if (raw == null) return;
  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      const id = item?.id ?? item?.code ?? item?.uid ?? item?.key;
      const label = item?.name ?? item?.label;
      if (id != null && label != null) out.push({ type, id: String(id), label: String(label) });
      if (Array.isArray(item?.children)) flattenResourceLabels(type, item.children, out);
    });
    return;
  }
  if (typeof raw === 'object' && raw !== null) {
    Object.entries(raw).forEach(([key, val]) => {
      const id = val?.uid ?? val?.code ?? val?.id ?? key;
      const label = val?.name ?? val?.label ?? key;
      out.push({ type, id: String(id), label: String(label) });
      if (Array.isArray(val?.children)) flattenResourceLabels(type, val.children, out);
    });
  }
}

/**
 * Build feature id -> label and id -> configCode from all_feature_json or feature_json.
 * Only updates entries for keys already in idToLabel (selected resource_ids), so old data (e.g. numeric id) resolves to label and configCode.
 * @param {unknown} raw - all_feature_json or feature_json (array of { configCode, name, id?, code? })
 * @param {Map<string, string>} idToLabel - feature id -> name (keys are selected resource_ids; we only set value when key matches)
 * @param {Map<string, string>} idToFeatureCode - feature id -> configCode for display
 */
function flattenFeatureLabels(raw, idToLabel, idToFeatureCode) {
  if (!raw) return;
  const list = Array.isArray(raw) ? raw : (typeof raw === 'object' && raw !== null ? Object.values(raw) : []);
  list.forEach((item, index) => {
    const displayCode = item?.configCode ?? item?.code ?? item?.uid ?? item?.id;
    const label = item?.name ?? item?.label;
    if (label == null) return;
    const codeStr = displayCode != null ? String(displayCode) : null;
    const ids = [item?.configCode, item?.code, item?.uid, item?.id, String(index)].filter((x) => x != null && x !== '');
    const code = codeStr ?? ids[0] ?? String(index);
    ids.forEach((rid) => {
      const key = String(rid);
      if (idToLabel.has(key)) {
        idToLabel.set(key, label);
        idToFeatureCode.set(key, code);
      }
    });
  });
}

/**
 * Filter a menu node: keep node if it or any descendant is in selectedIds. Returns filtered node or null.
 */
function filterMenuNode(node, selectedIds) {
  if (!node || typeof node !== 'object') return null;
  const id = node.uid ?? node.id ?? node.code;
  const keepSelf = id != null && selectedIds.has(String(id));
  const rawChildren = Array.isArray(node.children) ? node.children : [];
  const filteredChildren = rawChildren.map((c) => filterMenuNode(c, selectedIds)).filter(Boolean);
  if (keepSelf || filteredChildren.length > 0) {
    return { ...node, name: node.name ?? node.label, uid: id ?? node.uid, children: filteredChildren };
  }
  return null;
}

/**
 * Filter menu tree (object key -> root node): return only roots that have selected nodes or selected descendants.
 */
function filterMenuTree(menuObj, selectedIds) {
  if (!menuObj || typeof menuObj !== 'object') return null;
  const result = {};
  for (const key of Object.keys(menuObj)) {
    const filtered = filterMenuNode(menuObj[key], selectedIds);
    if (filtered) result[key] = filtered;
  }
  return Object.keys(result).length > 0 ? result : null;
}

/**
 * Filter strategy array (groups with children): keep group if group code or any child is selected.
 */
function filterStrategyTree(strategyArray, selectedIds) {
  if (!Array.isArray(strategyArray)) return null;
  const result = strategyArray
    .map((group) => {
      const groupId = group.code ?? group.uid ?? group.id;
      const keepGroup = groupId != null && selectedIds.has(String(groupId));
      const rawChildren = Array.isArray(group.children) ? group.children : [];
      const filteredChildren = rawChildren.filter((c) => {
        const cid = c.code ?? c.uid ?? c.id;
        return cid != null && selectedIds.has(String(cid));
      });
      if (keepGroup || filteredChildren.length > 0) {
        return { ...group, name: group.name ?? group.label, code: groupId ?? group.code, children: filteredChildren };
      }
      return null;
    })
    .filter(Boolean);
  return result.length > 0 ? result : null;
}

/**
 * Preview: hierarchical menus & strategies (filtered trees), flat features.
 * Uses first resource version that has menu/strategy data to preserve structure.
 * @param {number|string} listId - project_delivery_function_lists.id
 * @param {string|number} tenantId
 * @returns {Promise<{ menus: object|null, strategies: array|null, features: { id: string, label: string }[] } | null>}
 */
export async function previewList(listId, tenantId) {
  const safeTenantId = requireTenantId(tenantId, 'previewList');
  const id = Number(listId);
  if (!Number.isFinite(id)) return null;

  const list = await prisma.project_delivery_function_lists.findUnique({
    where: { id, tenant_id: safeTenantId }
  });
  if (!list) return null;

  const itemIds = Array.isArray(list.function_item_ids) ? list.function_item_ids : [];
  if (itemIds.length === 0) return { menus: null, strategies: null, features: [] };

  const selectedMenuIds = new Set();
  const selectedStrategyIds = new Set();
  const idToLabel = { menu: new Map(), strategy: new Map(), feature: new Map() };
  const idToFeatureCode = new Map();
  const versionIds = [];

  const items = await prisma.quotation_function_items.findMany({
    where: { delivery_mode_id: list.delivery_mode_id, id: { in: itemIds }, tenant_id: safeTenantId },
    include: { quotation_function_item_resources: { orderBy: { sort_order: 'asc' } } }
  });
  for (const item of items) {
    if (item.resource_version_id) versionIds.push(item.resource_version_id);
    const resources = item.quotation_function_item_resources || [];
    for (const r of resources) {
      const type = (r.resource_type === 'menu' || r.resource_type === 'strategy' || r.resource_type === 'feature') ? r.resource_type : null;
      if (type) {
        idToLabel[type].set(String(r.resource_id), null);
        if (type === 'menu') selectedMenuIds.add(String(r.resource_id));
        if (type === 'strategy') selectedStrategyIds.add(String(r.resource_id));
      }
    }
  }

  for (const versionId of versionIds) {
    const data = await getResourceVersionResources(versionId);
    if (!data) continue;
    const flat = [];
    flattenResourceLabels('menu', data.menus, flat);
    flattenResourceLabels('strategy', data.strategies, flat);
    for (const { type, id: rid, label } of flat) {
      if (idToLabel[type].has(rid)) idToLabel[type].set(rid, label);
    }
    const featureRaw = data.all_feature_json ?? data.features;
    flattenFeatureLabels(featureRaw, idToLabel.feature, idToFeatureCode);
  }

  const features = [];
  const seenFeatureCode = new Set();
  idToLabel.feature.forEach((label, rid) => {
    const code = idToFeatureCode.get(rid) ?? rid;
    if (seenFeatureCode.has(code)) return;
    seenFeatureCode.add(code);
    features.push({ id: rid, label: label || rid, code });
  });

  let menusTree = null;
  let strategiesTree = null;
  for (const versionId of versionIds) {
    const data = await getResourceVersionResources(versionId);
    if (!data) continue;
    if (selectedMenuIds.size > 0 && data.menus) {
      menusTree = filterMenuTree(data.menus, selectedMenuIds);
      if (menusTree) break;
    }
  }
  for (const versionId of versionIds) {
    const data = await getResourceVersionResources(versionId);
    if (!data) continue;
    if (selectedStrategyIds.size > 0 && data.strategies) {
      strategiesTree = filterStrategyTree(data.strategies, selectedStrategyIds);
      if (strategiesTree) break;
    }
  }

  return { menus: menusTree, strategies: strategiesTree, features };
}

/**
 * List delivery function lists for a sales project.
 * @param {number|string} projectId
 * @param {string|number} tenantId
 * @returns {Promise<Array<{ id: number, project_id: number, delivery_mode_id: number, name: string|null, function_item_ids: number[]|null, delivery_mode_name?: string }>>}
 */
export async function listByProject(projectId, tenantId) {
  const safeTenantId = requireTenantId(tenantId, 'listByProject');
  const id = Number(projectId);
  if (!Number.isFinite(id)) return [];
  const rows = await prisma.project_delivery_function_lists.findMany({
    where: { project_id: id, tenant_id: safeTenantId },
    orderBy: [{ id: 'asc' }]
  });
  const modeIds = [...new Set(rows.map((r) => r.delivery_mode_id))];
  const modes =
    modeIds.length > 0
      ? await prisma.quotation_delivery_modes.findMany({
          where: { id: { in: modeIds }, tenant_id: safeTenantId },
          select: { id: true, name: true, code: true }
        })
      : [];
  const modeMap = Object.fromEntries(modes.map((m) => [m.id, m]));
  return rows.map((r) => ({
    id: r.id,
    project_id: r.project_id,
    delivery_mode_id: r.delivery_mode_id,
    name: r.name,
    function_item_ids: Array.isArray(r.function_item_ids) ? r.function_item_ids : [],
    delivery_mode_name: modeMap[r.delivery_mode_id]?.name ?? modeMap[r.delivery_mode_id]?.code ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at
  }));
}

/**
 * Create a delivery function list for a project.
 * @param {number|string} projectId
 * @param {{ delivery_mode_id: number, name?: string|null, function_item_ids: number[] }} data
 * @param {string|number} tenantId
 */
export async function create(projectId, data, tenantId) {
  const safeTenantId = requireTenantId(tenantId, 'create');
  const projectIdNum = Number(projectId);
  if (!Number.isFinite(projectIdNum)) throw new Error('Invalid project id');
  const deliveryModeId = Number(data.delivery_mode_id);
  if (!Number.isFinite(deliveryModeId)) throw new Error('delivery_mode_id is required');
  const functionItemIds = Array.isArray(data.function_item_ids) ? data.function_item_ids : [];
  const name = data.name != null ? String(data.name).trim() || null : null;
  return prisma.project_delivery_function_lists.create({
    data: {
      project_id: projectIdNum,
      tenant_id: safeTenantId,
      delivery_mode_id: deliveryModeId,
      name,
      function_item_ids: functionItemIds
    }
  });
}

/**
 * Update a delivery function list.
 * @param {number|string} id
 * @param {{ delivery_mode_id?: number, name?: string|null, function_item_ids?: number[] }} data
 * @param {string|number} tenantId
 */
export async function update(id, data, tenantId) {
  const safeTenantId = requireTenantId(tenantId, 'update');
  const numId = Number(id);
  if (!Number.isFinite(numId)) throw new Error('Invalid id');
  const payload = {};
  if (data.delivery_mode_id !== undefined) payload.delivery_mode_id = Number(data.delivery_mode_id);
  if (data.name !== undefined) payload.name = data.name != null ? String(data.name).trim() || null : null;
  if (data.function_item_ids !== undefined) payload.function_item_ids = Array.isArray(data.function_item_ids) ? data.function_item_ids : [];
  if (Object.keys(payload).length === 0) {
    return prisma.project_delivery_function_lists.findUnique({ where: { id: numId, tenant_id: safeTenantId } });
  }
  return prisma.project_delivery_function_lists.update({
    where: { id: numId, tenant_id: safeTenantId },
    data: payload
  });
}

/**
 * Delete a delivery function list. Returns the deleted row (for email content).
 * @param {number|string} id
 * @param {string|number} tenantId
 */
export async function remove(id, tenantId) {
  const safeTenantId = requireTenantId(tenantId, 'remove');
  const numId = Number(id);
  if (!Number.isFinite(numId)) throw new Error('Invalid id');
  const row = await prisma.project_delivery_function_lists.findUnique({ where: { id: numId, tenant_id: safeTenantId } });
  if (!row) return null;
  await prisma.project_delivery_function_lists.delete({ where: { id: numId, tenant_id: safeTenantId } });
  return row;
}
