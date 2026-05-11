import { v4 as uuidv4 } from 'uuid';
import { Prisma } from '@prisma/client';
import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { createRelease as createReleaseRecord, updateRelease as updateReleaseRecord } from '../release_history/releaseHistory.service.js';
import { licenseService } from '../licenses/license.service.js';
import { createProjectEventEntry, escapeHtml } from '../projects/projectEvent.helper.js';

const ITERATION_TO_RELEASE_STATUS = {
    'NotStarted': 'planned',
    'InProgress': 'in_progress',
    'Paused': 'planned',
    'PendingRelease': 'planned',
    'Published': 'released',
    'Released': 'released',
    'Completed': 'released',
    'Closed': 'rollback',
};

const parseMemberUserIdsForFeishu = (rawMemberIds) => {
    if (!rawMemberIds) return [];
    let parsed = rawMemberIds;
    if (typeof rawMemberIds === 'string') {
        try {
            parsed = JSON.parse(rawMemberIds);
        } catch {
            parsed = [];
        }
    }
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map((item) => parseInt(item, 10)).filter(Number.isFinite))];
};

const toNumericUserId = (rawUserId) => {
    const n = parseInt(rawUserId, 10);
    return Number.isFinite(n) ? n : null;
};

const isAutomationImportEnabled = () => process.env.NODE_ENV !== 'test';

const assertTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const triggerIterationAutoGroupOnInProgress = ({
    iterationId,
    previousStatus,
    nextStatus,
    iterationName,
    memberIds,
    userId,
    tenantId,
}) => {
    if (nextStatus !== 'InProgress' || previousStatus === 'InProgress') return;
    if (!isAutomationImportEnabled()) return;
    import('../feishu/feishu.iteration-automation.service.js')
        .then((mod) => mod.triggerIterationInProgress(iterationId, {
            iterationName: iterationName || `迭代-${iterationId}`,
            memberUserIds: parseMemberUserIdsForFeishu(memberIds),
            createdBy: toNumericUserId(userId) || undefined,
        }, tenantId))
        .catch((err) => console.error('[ITERATION] 飞书迭代进行中自动建群失败:', err));
};

// Helper to format date for MySQL DATE column (YYYY-MM-DD)
const formatDateForDB = (dateValue) => {
    if (!dateValue) return null;
    const date = new Date(dateValue);
    if (isNaN(date.getTime())) return null;
    return date.toISOString().split('T')[0];
};

// Helper to map iteration to frontend format
const mapIteration = (iteration) => {
    let customerIds = [];
    let customerNames = [];
    let memberIds = [];
    let memberNames = [];

    try {
        customerIds = iteration.customer_ids ? (typeof iteration.customer_ids === 'string' ? JSON.parse(iteration.customer_ids) : iteration.customer_ids) : [];
    } catch (e) {
        console.error('Error parsing customer_ids:', e);
    }

    try {
        customerNames = iteration.customer_names ? (typeof iteration.customer_names === 'string' ? JSON.parse(iteration.customer_names) : iteration.customer_names) : [];
    } catch (e) {
        console.error('Error parsing customer_names:', e);
    }

    try {
        memberIds = iteration.member_ids ? (typeof iteration.member_ids === 'string' ? JSON.parse(iteration.member_ids) : iteration.member_ids) : [];
    } catch (e) {
        console.error('Error parsing member_ids:', e);
    }

    try {
        memberNames = iteration.member_names ? (typeof iteration.member_names === 'string' ? JSON.parse(iteration.member_names) : iteration.member_names) : [];
    } catch (e) {
        console.error('Error parsing member_names:', e);
    }

    let productLineIds = [];
    try {
        productLineIds = iteration.product_line_ids ? (typeof iteration.product_line_ids === 'string' ? JSON.parse(iteration.product_line_ids) : iteration.product_line_ids) : [];
    } catch (e) {
        console.error('Error parsing product_line_ids:', e);
    }

    let requirementIds = [];
    try {
        requirementIds = iteration.requirement_ids ? (typeof iteration.requirement_ids === 'string' ? JSON.parse(iteration.requirement_ids) : iteration.requirement_ids) : [];
    } catch (e) {
        console.error('Error parsing requirement_ids:', e);
    }

    return {
        id: iteration.id,
        projectId: iteration.project_id,
        name: iteration.name,
        productLineIds,
        requirementIds,
        priority: iteration.priority || 'Medium',
        status: iteration.status || 'NotStarted',
        customerIds,
        customerNames,
        startDate: formatDateForDB(iteration.start_date),
        endDate: formatDateForDB(iteration.end_date),
        memberIds,
        memberNames,
        ownerId: iteration.owner_id || null,
        ownerName: iteration.owner_name || null,
        version: iteration.version || null,
        bugfixOnly: !!iteration.bugfix_only,
        goalDescription: iteration.goal_description,
        customerRequirements: iteration.customer_requirements,
        createdBy: iteration.created_by,
        createdByName: iteration.created_by_name,
        createdAt: iteration.created_at,
        updatedAt: iteration.updated_at,
        notificationSentAt: iteration.notification_sent_at || null
    };
};

const MAX_ITERATION_DIRECTORY_IDS = 300;

const parseProductLineIdsColumn = (raw) => {
  if (!raw) return [];
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(v)) return v.map(String);
    if (typeof v === 'string') {
      const v2 = JSON.parse(v);
      return Array.isArray(v2) ? v2.map(String) : [];
    }
  } catch (e) {
    console.error('Error parsing product_line_ids (directory):', e.message);
  }
  return [];
};

const parseCustomerIdsColumn = (raw) => {
  if (!raw) return [];
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(v)) return v.map(String);
    if (typeof v === 'string') {
      const v2 = JSON.parse(v);
      return Array.isArray(v2) ? v2.map(String) : [];
    }
  } catch (e) {
    console.error('Error parsing customer_ids (directory):', e.message);
  }
  return [];
};

/**
 * Lightweight iteration rows for pickers (id, name, status, version, product lines, customer_ids, created_at).
 * Avoids SELECT * and heavy JSON fields (members, requirements text, etc.).
 * `status` is required so RD task iteration dropdown can split incomplete vs published/released/closed.
 * `customer_ids` is required so RD task picker can filter iterations when a single customer is selected.
 * Optional productLineId: iterations whose product_line_ids JSON array contains that product line id.
 */
export const getIterationsDirectory = async ({ projectId = null, ids = [], productLineId = null, tenantId = null } = {}) => {
  const normalizedTenantId = assertTenantId(tenantId);
  const normalizedProjectId = projectId && String(projectId).trim() ? String(projectId).trim() : null;
  const normalizedProductLineId = productLineId && String(productLineId).trim() ? String(productLineId).trim() : null;
  const productLineFilterValue = normalizedProductLineId || null;
  const normalizedIds = (Array.isArray(ids) ? ids : String(ids || '').split(','))
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  const uniqueIds = [...new Set(normalizedIds)].slice(0, MAX_ITERATION_DIRECTORY_IDS);

  let rows;
  if (uniqueIds.length > 0) {
    const sqlIds = uniqueIds.map((id) => Prisma.sql`${id}`);
    rows = await prisma.$queryRaw`
      SELECT id, project_id, name, status, version, product_line_ids, customer_ids, created_at
      FROM product_iterations
      WHERE tenant_id = ${normalizedTenantId}
        AND id IN (${Prisma.join(sqlIds)})
      ORDER BY created_at DESC
    `;
  } else if (normalizedProjectId && productLineFilterValue) {
    rows = await prisma.$queryRawUnsafe(
      `SELECT id, project_id, name, status, version, product_line_ids, customer_ids, created_at
       FROM product_iterations
       WHERE tenant_id = ?
         AND project_id = ?
         AND JSON_CONTAINS(COALESCE(product_line_ids, JSON_ARRAY()), JSON_QUOTE(?), '$')
       ORDER BY created_at DESC`,
      normalizedTenantId,
      normalizedProjectId,
      productLineFilterValue
    );
  } else if (normalizedProjectId) {
    rows = await prisma.$queryRaw`
      SELECT id, project_id, name, status, version, product_line_ids, customer_ids, created_at
      FROM product_iterations
      WHERE tenant_id = ${normalizedTenantId}
        AND project_id = ${normalizedProjectId}
      ORDER BY created_at DESC
    `;
  } else if (productLineFilterValue) {
    rows = await prisma.$queryRawUnsafe(
      `SELECT id, project_id, name, status, version, product_line_ids, customer_ids, created_at
       FROM product_iterations
       WHERE tenant_id = ?
         AND JSON_CONTAINS(COALESCE(product_line_ids, JSON_ARRAY()), JSON_QUOTE(?), '$')
       ORDER BY created_at DESC`,
      normalizedTenantId,
      productLineFilterValue
    );
  } else {
    rows = await prisma.$queryRaw`
      SELECT id, project_id, name, status, version, product_line_ids, customer_ids, created_at
      FROM product_iterations
      WHERE tenant_id = ${normalizedTenantId}
      ORDER BY created_at DESC
    `;
  }

  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id || undefined,
    name: r.name,
    status: r.status || undefined,
    version: r.version || undefined,
    productLineIds: parseProductLineIdsColumn(r.product_line_ids),
    requirementIds: [],
    customerIds: parseCustomerIdsColumn(r.customer_ids),
    customerNames: [],
    memberIds: [],
    memberNames: [],
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined
  }));
};

// Get all iterations (no project filter)
export const getAllIterations = async (tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const iterations = await prisma.$queryRawUnsafe(
        `SELECT * FROM product_iterations WHERE tenant_id = ? ORDER BY ${DEFAULT_ITERATION_ORDER_SQL_NO_ALIAS}`,
        normalizedTenantId
    );
    return iterations.map(mapIteration);
};

const MAX_ITERATION_PAGE_SIZE = 100;

/**
 * Default iteration list order (product table & getAllIterations):
 * — Primary: fixed status order (InProgress first, then NotStarted → … → Completed → Closed; unknown last)
 * — Within same status: end_date DESC, NULL last; then created_at DESC
 */
const DEFAULT_ITERATION_ORDER_SQL = `(CASE pi.status
  WHEN 'InProgress' THEN 0
  WHEN 'NotStarted' THEN 1
  WHEN 'Paused' THEN 2
  WHEN 'PendingRelease' THEN 3
  WHEN 'Deploying' THEN 4
  WHEN 'Published' THEN 5
  WHEN 'Released' THEN 6
  WHEN 'Completed' THEN 7
  WHEN 'Closed' THEN 8
  ELSE 99
END) ASC, (pi.end_date IS NULL) ASC, pi.end_date DESC, pi.created_at DESC`;
const DEFAULT_ITERATION_ORDER_SQL_NO_ALIAS = `(CASE status
  WHEN 'InProgress' THEN 0
  WHEN 'NotStarted' THEN 1
  WHEN 'Paused' THEN 2
  WHEN 'PendingRelease' THEN 3
  WHEN 'Deploying' THEN 4
  WHEN 'Published' THEN 5
  WHEN 'Released' THEN 6
  WHEN 'Completed' THEN 7
  WHEN 'Closed' THEN 8
  ELSE 99
END) ASC, (end_date IS NULL) ASC, end_date DESC, created_at DESC`;

const parseCsvParam = (raw) => {
    if (raw == null || raw === '') return [];
    if (Array.isArray(raw)) return raw.map((s) => String(s || '').trim()).filter(Boolean);
    return String(raw)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
};

const isSafeIterationStatus = (s) => /^[A-Za-z]+$/.test(String(s));

const isUuidLike = (s) =>
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(s));

const escapeLike = (s) =>
    String(s || '')
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');

const parseJsonIdArray = (raw) => {
    if (!raw) return [];
    try {
        const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return Array.isArray(v) ? v.map((x) => String(x || '').trim()).filter(Boolean) : [];
    } catch {
        return [];
    }
};

/**
 * On publish: align iteration-scoped resource version rows to the release semver.
 * Does not set is_active on snapshots — activation is applied to baseline rows created in promote.
 */
const syncIterationResourceVersionsToPublishVersion = async (iterationId, semVersion, tenantId) => {
    const v = String(semVersion || '').trim();
    if (!v || !iterationId) return;
    const snaps = await prisma.license_resource_versions.findMany({
        where: { iteration_id: iterationId, tenant_id: tenantId },
    });
    for (const snap of snaps) {
        await prisma.license_resource_versions.update({
            where: { id: snap.id },
            data: { version: v },
        });
    }
};

/**
 * Distinct versions, owners, and iteration-level customer ids for list filters (column-only scan).
 */
export const getIterationListFilterMeta = async (tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const [versionRows, ownerRows, iterationCustRows, taskCustRows, unassignedRow, emptyVerRow] = await Promise.all([
        prisma.$queryRaw`
            SELECT DISTINCT version
            FROM product_iterations
            WHERE tenant_id = ${normalizedTenantId}
              AND version IS NOT NULL AND TRIM(version) <> ''
            ORDER BY version DESC
        `,
        prisma.$queryRaw`
            SELECT DISTINCT owner_name
            FROM product_iterations
            WHERE tenant_id = ${normalizedTenantId}
              AND owner_name IS NOT NULL AND TRIM(owner_name) <> ''
            ORDER BY owner_name ASC
        `,
        prisma.$queryRaw`
            SELECT customer_ids
            FROM product_iterations
            WHERE tenant_id = ${normalizedTenantId}
              AND customer_ids IS NOT NULL
        `,
        prisma.$queryRaw`
            SELECT customer_ids
            FROM rd_tasks
            WHERE tenant_id = ${normalizedTenantId}
              AND iteration_id IS NOT NULL
              AND customer_ids IS NOT NULL
        `,
        prisma.$queryRaw`
            SELECT COUNT(*) AS c
            FROM product_iterations
            WHERE tenant_id = ${normalizedTenantId}
              AND (owner_name IS NULL OR TRIM(owner_name) = '')
        `,
        prisma.$queryRaw`
            SELECT COUNT(*) AS c
            FROM product_iterations
            WHERE tenant_id = ${normalizedTenantId}
              AND (version IS NULL OR TRIM(version) = '')
        `,
    ]);
    const versions = versionRows.map((r) => String(r.version || '').trim()).filter(Boolean);
    const ownerNames = ownerRows.map((r) => String(r.owner_name || '').trim()).filter(Boolean);
    const customerIdSet = new Set();
    for (const row of iterationCustRows) {
        for (const id of parseJsonIdArray(row.customer_ids)) {
            customerIdSet.add(id);
        }
    }
    for (const row of taskCustRows) {
        for (const id of parseJsonIdArray(row.customer_ids)) {
            customerIdSet.add(id);
        }
    }
    const customerIds = Array.from(customerIdSet).sort((a, b) => a.localeCompare(b));
    const hasUnassignedOwner = Number(unassignedRow?.[0]?.c || 0) > 0;
    const hasEmptyVersion = Number(emptyVerRow?.[0]?.c || 0) > 0;
    return { versions, ownerNames, customerIds, hasUnassignedOwner, hasEmptyVersion };
};

/**
 * Paginated iteration list with server-side filters (aligned with product iteration table).
 */
export const getIterationsPaged = async (query = {}, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1);
    const limit = Math.min(
        MAX_ITERATION_PAGE_SIZE,
        Math.max(1, parseInt(String(query.limit || '20'), 10) || 20)
    );
    const offset = (page - 1) * limit;

    const statuses = parseCsvParam(query.status || query.statuses).filter(isSafeIterationStatus);
    const productLineIds = parseCsvParam(query.productLineIds).filter(isUuidLike);
    const versions = parseCsvParam(query.versions);
    const ownerKeys = parseCsvParam(query.ownerKeys);
    const customerIds = parseCsvParam(query.customerIds).filter((id) => /^[a-zA-Z0-9_-]{1,64}$/.test(id));

    const qRaw = String(query.q || query.search || '').trim();
    const q = qRaw.slice(0, 200);

    const sortField = String(query.sortField || 'default');
    const sortDirection = String(query.sortDir || query.sortDirection || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const orderMap = {
        default: DEFAULT_ITERATION_ORDER_SQL,
        name: `pi.name ${sortDirection}`,
        version: `pi.version ${sortDirection}`,
        status: `pi.status ${sortDirection}`,
        owner: `pi.owner_name ${sortDirection}`,
        timeline: `pi.end_date ${sortDirection}, pi.start_date ${sortDirection}`,
        createdAt: `pi.created_at ${sortDirection}`,
        productLine: `pi.product_line_ids ${sortDirection}`,
        customers: `pi.created_at DESC`,
    };
    const orderBySql = orderMap[sortField] || DEFAULT_ITERATION_ORDER_SQL;

    const whereParts = ['pi.tenant_id = ?'];
    const params = [normalizedTenantId];

    if (statuses.length > 0) {
        whereParts.push(`pi.status IN (${statuses.map(() => '?').join(',')})`);
        params.push(...statuses);
    }

    if (productLineIds.length > 0) {
        const ors = productLineIds.map(() => 'JSON_CONTAINS(COALESCE(pi.product_line_ids, JSON_ARRAY()), CAST(? AS JSON), \'$\')');
        whereParts.push(`(${ors.join(' OR ')})`);
        for (const plId of productLineIds) {
            params.push(JSON.stringify(plId));
        }
    }

    if (versions.length > 0) {
        const verConds = [];
        for (const v of versions) {
            const vs = String(v).slice(0, 80);
            if (vs === '__empty__') {
                verConds.push('(pi.version IS NULL OR TRIM(pi.version) = \'\')');
            } else {
                verConds.push('pi.version = ?');
                params.push(vs);
            }
        }
        if (verConds.length > 0) {
            whereParts.push(`(${verConds.join(' OR ')})`);
        }
    }

    if (ownerKeys.length > 0) {
        const okConds = [];
        for (const ok of ownerKeys) {
            const o = String(ok).slice(0, 255);
            if (o === '__empty__') {
                okConds.push('(pi.owner_name IS NULL OR TRIM(pi.owner_name) = \'\')');
            } else {
                okConds.push('pi.owner_name = ?');
                params.push(o);
            }
        }
        if (okConds.length > 0) {
            whereParts.push(`(${okConds.join(' OR ')})`);
        }
    }

    if (customerIds.length > 0) {
        const custOrs = [];
        for (const cid of customerIds) {
            const jsonLit = JSON.stringify(cid);
            custOrs.push(
                '(JSON_CONTAINS(COALESCE(pi.customer_ids, JSON_ARRAY()), CAST(? AS JSON), \'$\') OR EXISTS (SELECT 1 FROM rd_tasks t WHERE t.iteration_id = pi.id AND t.tenant_id = pi.tenant_id AND JSON_CONTAINS(COALESCE(t.customer_ids, JSON_ARRAY()), CAST(? AS JSON), \'$\')))'
            );
            params.push(jsonLit, jsonLit);
        }
        whereParts.push(`(${custOrs.join(' OR ')})`);
    }

    if (q) {
        const like = `%${escapeLike(q)}%`;
        whereParts.push(
            '(pi.name LIKE ? ESCAPE \'\\\\\' OR pi.goal_description LIKE ? ESCAPE \'\\\\\' OR pi.owner_name LIKE ? ESCAPE \'\\\\\')'
        );
        params.push(like, like, like);
    }

    const whereSql = whereParts.join(' AND ');

    const countQuery = `SELECT COUNT(*) AS total FROM product_iterations pi WHERE ${whereSql}`;
    const countRows = await prisma.$queryRawUnsafe(countQuery, ...params);
    const total = Number(countRows?.[0]?.total || 0);

    const dataQuery = `
        SELECT pi.* FROM product_iterations pi
        WHERE ${whereSql}
        ORDER BY ${orderBySql}
        LIMIT ? OFFSET ?
    `;
    const dataParams = [...params, limit, offset];
    const rows = await prisma.$queryRawUnsafe(dataQuery, ...dataParams);
    const data = rows.map(mapIteration);

    return {
        data,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        },
    };
};

// Get all iterations for a project
export const getProjectIterations = async (projectId, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const iterations = await prisma.$queryRawUnsafe(
        `SELECT * FROM product_iterations WHERE tenant_id = ? AND project_id = ? ORDER BY ${DEFAULT_ITERATION_ORDER_SQL_NO_ALIAS}`,
        normalizedTenantId,
        projectId
    );
    return iterations.map(mapIteration);
};

// Get a single iteration by ID
export const getIterationById = async (id, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const iterations = await prisma.$queryRaw`
        SELECT * FROM product_iterations 
        WHERE id = ${id}
          AND tenant_id = ${normalizedTenantId}
        LIMIT 1
    `;
    if (iterations.length === 0) return null;
    return mapIteration(iterations[0]);
};

// Create a new iteration
export const createIteration = async (data, userId, userName, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const id = uuidv4();
    const now = new Date();

    const customerIds = data.customerIds ? JSON.stringify(data.customerIds) : null;
    const customerNames = data.customerNames ? JSON.stringify(data.customerNames) : null;
    const memberIds = data.memberIds ? JSON.stringify(data.memberIds) : null;
    const memberNames = data.memberNames ? JSON.stringify(data.memberNames) : null;
    const productLineIds = data.productLineIds ? JSON.stringify(data.productLineIds) : null;
    const requirementIds = data.requirementIds ? JSON.stringify(data.requirementIds) : null;
    const ownerId = data.ownerId != null && String(data.ownerId).trim() !== '' ? String(data.ownerId).trim() : null;
    const ownerName = data.ownerName != null && String(data.ownerName).trim() !== '' ? String(data.ownerName).trim() : null;

    const startDate = formatDateForDB(data.startDate);
    const endDate = formatDateForDB(data.endDate);

    const projectId = data.projectId || null;

    /** Product/release semver is set at publish only; keep DB null until then. */
    const version = null;

    const bugfixOnly = data.bugfixOnly ? 1 : 0;

    await prisma.$executeRaw`
        INSERT INTO product_iterations (
            tenant_id,
            id, project_id, name, product_line_ids, requirement_ids,
            priority, status, version, bugfix_only,
            customer_ids, customer_names, customer_requirements,
            start_date, end_date, member_ids, member_names,
            owner_id, owner_name,
            goal_description, created_by, created_by_name,
            created_at, updated_at
        ) VALUES (
            ${normalizedTenantId},
            ${id}, ${projectId}, ${data.name}, ${productLineIds}, ${requirementIds},
            ${data.priority || 'Medium'}, ${data.status || 'NotStarted'}, ${version}, ${bugfixOnly},
            ${customerIds}, ${customerNames}, ${data.customerRequirements || null},
            ${startDate}, ${endDate}, ${memberIds}, ${memberNames},
            ${ownerId}, ${ownerName},
            ${data.goalDescription || null}, ${userId}, ${userName},
            ${now}, ${now}
        )
    `;

    // Log the action
    await logAction(userId, userName, 'CREATE', 'ProductIteration', id, `Created iteration: ${data.name}`, null, normalizedTenantId);

    // Sync bidirectional mapping with product requirements
    await syncIterationRequirementMapping(id, data.requirementIds || [], normalizedTenantId);

    // Snapshot active baseline resource versions for each product line
    try {
        const plIds = Array.isArray(data.productLineIds) ? data.productLineIds : [];
        for (const plId of plIds) {
            let baseline = await prisma.license_resource_versions.findFirst({
                where: { product_line_id: String(plId), iteration_id: null, is_active: true, tenant_id: normalizedTenantId },
            });
            if (!baseline) {
                baseline = await prisma.license_resource_versions.findFirst({
                    where: { product_line_id: String(plId), iteration_id: null, tenant_id: normalizedTenantId },
                    orderBy: { created_at: 'desc' },
                });
            }
            if (baseline) {
                await prisma.license_resource_versions.create({
                    data: {
                        id: uuidv4(),
                        product_line_id: String(plId),
                        iteration_id: id,
                        version: baseline.version,
                        description: baseline.description,
                        menu_json: baseline.menu_json ?? undefined,
                        strategy_json: baseline.strategy_json ?? undefined,
                        feature_json: baseline.feature_json ?? undefined,
                        all_feature_json: baseline.all_feature_json ?? undefined,
                        feature_group_json: baseline.feature_group_json ?? undefined,
                        created_by: userName || String(userId || ''),
                    }
                });
            }
        }
    } catch (snapshotError) {
        console.error('Failed to snapshot resource versions for iteration:', snapshotError);
    }

    // Auto-create a release record linked to this iteration
    try {
        const iterationStatus = data.status || 'NotStarted';
        const releaseStatus = ITERATION_TO_RELEASE_STATUS[iterationStatus] || 'planned';
        await createReleaseRecord({
            release_date: startDate || formatDateForDB(now),
            product_name: data.name,
            product_line_id: Array.isArray(data.productLineIds) && data.productLineIds.length > 0
                ? data.productLineIds[0]
                : null,
            customer_ids: data.customerIds || [],
            version: '0.0.0',
            release_notes: data.goalDescription || '',
            iteration_id: id,
            status: releaseStatus,
            created_by: userId ? parseInt(userId, 10) : null,
        });
    } catch (releaseError) {
        console.error('Failed to auto-create release record for iteration:', releaseError);
    }

    triggerIterationAutoGroupOnInProgress({
        iterationId: id,
        previousStatus: null,
        nextStatus: data.status || 'NotStarted',
        iterationName: data.name,
        memberIds: data.memberIds,
        userId,
        tenantId: normalizedTenantId,
    });

    return getIterationById(id, normalizedTenantId);
};

// Helper function to sync bidirectional mapping between iterations and requirements
const syncIterationRequirementMapping = async (iterationId, requirementIds, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    // Get all requirements that currently reference this iteration
    const currentRequirements = await prisma.$queryRaw`
        SELECT id, iteration_ids 
        FROM product_requirements 
        WHERE tenant_id = ${normalizedTenantId}
          AND JSON_CONTAINS(iteration_ids, JSON_QUOTE(${iterationId}), '$')
    `;

    const currentRequirementIds = currentRequirements.map(r => r.id);
    const newRequirementIds = requirementIds || [];

    // Remove iteration from requirements that are no longer linked
    const toRemove = currentRequirementIds.filter(id => !newRequirementIds.includes(id));
    for (const reqId of toRemove) {
        const req = currentRequirements.find(r => r.id === reqId);
        if (req && req.iteration_ids) {
            try {
                let parsed = JSON.parse(req.iteration_ids);
                // Handle double-encoding
                if (typeof parsed === 'string') {
                    parsed = JSON.parse(parsed);
                }
                const iterationIds = parsed.filter(id => id !== iterationId);
                await prisma.$executeRaw`
                    UPDATE product_requirements 
                    SET iteration_ids = ${JSON.stringify(iterationIds)}
                    WHERE id = ${reqId}
                      AND tenant_id = ${normalizedTenantId}
                `;
            } catch (e) {
                console.error(`Error parsing iteration_ids for requirement ${reqId}:`, e.message);
            }
        }
    }

    // Add iteration to requirements that are newly linked
    const toAdd = newRequirementIds.filter(id => !currentRequirementIds.includes(id));
    for (const reqId of toAdd) {
        const req = await prisma.$queryRaw`
            SELECT iteration_ids FROM product_requirements WHERE id = ${reqId} AND tenant_id = ${normalizedTenantId}
        `;
        if (req.length > 0) {
            try {
                let parsed = req[0].iteration_ids ? JSON.parse(req[0].iteration_ids) : [];
                // Handle double-encoding
                if (typeof parsed === 'string') {
                    parsed = JSON.parse(parsed);
                }
                const iterationIds = parsed;
                if (!iterationIds.includes(iterationId)) {
                    iterationIds.push(iterationId);
                    await prisma.$executeRaw`
                        UPDATE product_requirements 
                        SET iteration_ids = ${JSON.stringify(iterationIds)}
                        WHERE id = ${reqId}
                          AND tenant_id = ${normalizedTenantId}
                    `;
                }
            } catch (e) {
                console.error(`Error parsing iteration_ids for requirement ${reqId}:`, e.message);
            }
        }
    }
};

/**
 * When an iteration is released, create Milestone events in every sales project
 * whose project_requirements reference an rd_task belonging to this iteration.
 *
 * Chain: rd_tasks(iteration_id) → project_requirements(product_requirement_ids ∋ task.id) → projects
 */
const createReleaseMilestoneEvents = async (iterationId, { iterationName, version, ownerName }, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const tasks = await prisma.$queryRaw`
        SELECT id FROM rd_tasks WHERE iteration_id = ${iterationId} AND tenant_id = ${normalizedTenantId}
    `;
    const taskIds = tasks.map((t) => String(t.id)).filter(Boolean);
    console.log('[RELEASE_EVENT] iterationId=%s, rd_tasks count=%d', iterationId, taskIds.length);
    if (taskIds.length === 0) return;

    const projectIdSet = new Set();
    for (const taskId of taskIds) {
        const prs = await prisma.$queryRaw`
            SELECT DISTINCT project_id FROM project_requirements
            WHERE tenant_id = ${normalizedTenantId}
              AND JSON_CONTAINS(COALESCE(product_requirement_ids, JSON_ARRAY()), JSON_QUOTE(${taskId}))
        `;
        for (const pr of prs) {
            projectIdSet.add(Number(pr.project_id));
        }
    }
    console.log('[RELEASE_EVENT] unique project IDs: %j', [...projectIdSet]);
    if (projectIdSet.size === 0) return;

    const releaseRecord = await prisma.release_history.findFirst({
        where: { iteration_id: iterationId, tenant_id: normalizedTenantId },
        orderBy: { updated_at: 'desc' },
        select: { release_notes: true },
    });

    const descParts = [
        `<strong>"${escapeHtml(iterationName)}" 已发布</strong>`,
        `<strong>版本号：</strong>${escapeHtml(version) || '-'}`,
        `<strong>负责人：</strong>${escapeHtml(ownerName) || '-'}`,
    ];
    const releaseNotes = (releaseRecord?.release_notes || '').trim();
    if (releaseNotes) {
        descParts.push(`<strong>发布说明：</strong>${releaseNotes}`);
    }
    const description = descParts.join('<br/>');
    const actor = ownerName || 'System';

    for (const projectId of projectIdSet) {
        console.log('[RELEASE_EVENT] creating Milestone event for project %d', projectId);
        await createProjectEventEntry(projectId, {
            type: 'Milestone',
            description,
            actor,
        });
    }
    console.log('[RELEASE_EVENT] done, created %d events', projectIdSet.size);
};

// Update an existing iteration
export const updateIteration = async (id, data, userId, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const now = new Date();

    const previousRows = await prisma.$queryRaw`
        SELECT id, name, status, member_ids, version
        FROM product_iterations
        WHERE id = ${id}
          AND tenant_id = ${normalizedTenantId}
        LIMIT 1
    `;
    const previousIteration = Array.isArray(previousRows) ? previousRows[0] : null;
    const previousVersion =
        previousIteration?.version != null && String(previousIteration.version).trim() !== ''
            ? String(previousIteration.version).trim()
            : null;

    const customerIds = data.customerIds ? JSON.stringify(data.customerIds) : null;
    const customerNames = data.customerNames ? JSON.stringify(data.customerNames) : null;
    const memberIds = data.memberIds ? JSON.stringify(data.memberIds) : null;
    const memberNames = data.memberNames ? JSON.stringify(data.memberNames) : null;
    const productLineIds = data.productLineIds ? JSON.stringify(data.productLineIds) : null;
    const requirementIds = data.requirementIds ? JSON.stringify(data.requirementIds) : null;
    const ownerId = data.ownerId != null && String(data.ownerId).trim() !== '' ? String(data.ownerId).trim() : null;
    const ownerName = data.ownerName != null && String(data.ownerName).trim() !== '' ? String(data.ownerName).trim() : null;

    const startDate = formatDateForDB(data.startDate);
    const endDate = formatDateForDB(data.endDate);

    const version =
        Object.prototype.hasOwnProperty.call(data, 'version')
            ? data.version != null && String(data.version).trim() !== ''
                ? String(data.version).trim()
                : null
            : previousVersion;

    const bugfixOnly = data.bugfixOnly ? 1 : 0;

    await prisma.$executeRaw`
        UPDATE product_iterations SET
            name = ${data.name},
            product_line_ids = ${productLineIds},
            requirement_ids = ${requirementIds},
            priority = ${data.priority || 'Medium'},
            status = ${data.status || 'NotStarted'},
            version = ${version},
            bugfix_only = ${bugfixOnly},
            customer_ids = ${customerIds},
            customer_names = ${customerNames},
            customer_requirements = ${data.customerRequirements || null},
            start_date = ${startDate},
            end_date = ${endDate},
            member_ids = ${memberIds},
            member_names = ${memberNames},
            owner_id = ${ownerId},
            owner_name = ${ownerName},
            goal_description = ${data.goalDescription || null},
            updated_at = ${now}
        WHERE id = ${id}
          AND tenant_id = ${normalizedTenantId}
    `;

    // Log the action
    await logAction(userId, 'System', 'UPDATE', 'ProductIteration', id, `Updated iteration: ${data.name}`, null, normalizedTenantId);

    triggerIterationAutoGroupOnInProgress({
        iterationId: id,
        previousStatus: previousIteration?.status || null,
        nextStatus: data.status || previousIteration?.status || 'NotStarted',
        iterationName: data.name || previousIteration?.name,
        memberIds: data.memberIds ?? previousIteration?.member_ids,
        userId,
        tenantId: normalizedTenantId,
    });

    // Sync bidirectional mapping with product requirements
    await syncIterationRequirementMapping(id, data.requirementIds || [], normalizedTenantId);

    // Promote iteration snapshots to baseline when status transitions to Published, Released, or Completed
    if (data.status === 'Published' || data.status === 'Released' || data.status === 'Completed') {
        try {
            const snapshots = await prisma.license_resource_versions.findMany({
                where: { iteration_id: id }
            });
            const contentFields = ['menu_json', 'strategy_json', 'feature_json', 'all_feature_json', 'feature_group_json'];

            const jsonEqual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

            for (const snap of snapshots) {
                // Find the baseline this snapshot was derived from
                const originBaseline = await prisma.license_resource_versions.findFirst({
                    where: { product_line_id: snap.product_line_id, iteration_id: null, tenant_id: normalizedTenantId },
                    orderBy: { created_at: 'desc' }
                });

                // Content changed vs latest baseline, or iteration release semver bumped (even if JSON unchanged)
                const isModified =
                    !originBaseline || contentFields.some((f) => !jsonEqual(snap[f], originBaseline[f]));
                const publishVer = String(version || '').trim();
                const semverChanged =
                    originBaseline &&
                    publishVer !== '' &&
                    publishVer !== String(originBaseline.version || '').trim();
                const shouldPromote = isModified || semverChanged;

                if (!shouldPromote) {
                    await prisma.license_resource_versions.update({
                        where: { id: snap.id },
                        data: { synced_to_baseline: false },
                    });
                    continue;
                }

                // Write product-line baseline (new row when target semver is new) and activate it
                const contentData = {};
                for (const f of contentFields) {
                    contentData[f] = snap[f] ?? undefined;
                }

                const targetVersion = String(version || snap.version || '').trim();
                if (!targetVersion) {
                    continue;
                }

                const baselineContentMatches = (row) =>
                    row &&
                    contentFields.every((f) => jsonEqual(snap[f], row[f])) &&
                    jsonEqual(snap.description, row.description);

                const existingSameVersion = await prisma.license_resource_versions.findFirst({
                    where: {
                        product_line_id: snap.product_line_id,
                        iteration_id: null,
                        version: targetVersion,
                        tenant_id: normalizedTenantId,
                    },
                });

                let baselineIdToActivate = null;

                if (existingSameVersion) {
                    if (baselineContentMatches(existingSameVersion)) {
                        baselineIdToActivate = existingSameVersion.id;
                    } else {
                        await prisma.license_resource_versions.update({
                            where: { id: existingSameVersion.id },
                            data: { ...contentData, description: snap.description ?? undefined },
                        });
                        baselineIdToActivate = existingSameVersion.id;
                    }
                } else {
                    const newBaselineId = uuidv4();
                    await prisma.license_resource_versions.create({
                        data: {
                            id: newBaselineId,
                            product_line_id: snap.product_line_id,
                            iteration_id: null,
                            version: targetVersion,
                            description: snap.description ?? null,
                            ...contentData,
                            created_by: snap.created_by,
                        },
                    });
                    baselineIdToActivate = newBaselineId;
                }

                if (baselineIdToActivate) {
                    await licenseService.activateResourceVersion(baselineIdToActivate);
                }

                await prisma.license_resource_versions.update({
                    where: { id: snap.id },
                    data: { synced_to_baseline: true },
                });
            }
        } catch (promoteError) {
            console.error('Failed to promote resource version snapshots to baseline:', promoteError);
        }
    }

    // Sync version to linked release records
    if (version) {
        try {
            const releases = await prisma.release_history.findMany({ where: { iteration_id: id, tenant_id: normalizedTenantId } });
            for (const r of releases) {
                await updateReleaseRecord(r.id, { version });
            }
        } catch (syncError) {
            console.error('Failed to sync version to release records:', syncError);
        }
    }

    if (version && version !== previousVersion) {
        try {
            await syncIterationResourceVersionsToPublishVersion(id, version, normalizedTenantId);
        } catch (e) {
            console.error('Failed to sync iteration resource versions on version change:', e);
        }
    }

    // Auto-create Milestone events in linked sales projects when iteration transitions to Released
    console.log('[RELEASE_EVENT] status check: data.status=%s, previousStatus=%s', data.status, previousIteration?.status);
    if (data.status === 'Released' && previousIteration?.status !== 'Released') {
        try {
            await createReleaseMilestoneEvents(id, {
                iterationName: data.name || previousIteration?.name || '',
                version: version || '',
                ownerName: ownerName || '',
            }, normalizedTenantId);
        } catch (eventError) {
            console.error('Failed to create release milestone events for sales projects:', eventError);
        }
    }

    return getIterationById(id, normalizedTenantId);
};

// Parse semver string to [major, minor, patch] or null
const parseSemver = (v) => {
    if (!v) return null;
    const m = v.match(/^(\d+)\.(\d+)\.(\d+)$/);
    return m ? [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)] : null;
};

const compareSemver = (a, b) => {
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
};

// Validate version format (x.y.z)
export const validateVersionFormat = (version) => /^\d+\.\d+\.\d+$/.test(version);

// Check version uniqueness per product line
export const checkVersionUniqueness = async (version, productLineIds, excludeId = null, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    if (!version || !productLineIds || productLineIds.length === 0) return null;
    for (const plId of productLineIds) {
        let conflicts;
        if (excludeId) {
            conflicts = await prisma.$queryRaw`
                SELECT id, name FROM product_iterations
                WHERE version = ${version}
                  AND tenant_id = ${normalizedTenantId}
                  AND JSON_CONTAINS(product_line_ids, JSON_QUOTE(${plId}), '$')
                  AND id != ${excludeId}
                LIMIT 1
            `;
        } else {
            conflicts = await prisma.$queryRaw`
                SELECT id, name FROM product_iterations
                WHERE version = ${version}
                  AND tenant_id = ${normalizedTenantId}
                  AND JSON_CONTAINS(product_line_ids, JSON_QUOTE(${plId}), '$')
                LIMIT 1
            `;
        }
        if (conflicts.length > 0) {
            return { conflictingIterationId: conflicts[0].id, conflictingIterationName: conflicts[0].name };
        }
    }
    return null;
};

// Suggest next version based on existing iterations linked to the same product lines
export const suggestVersion = async (productLineIds, isBugfixOnly = false, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    if (!productLineIds || productLineIds.length === 0) return '1.0.0';

    const allVersions = [];
    for (const plId of productLineIds) {
        const rows = await prisma.$queryRaw`
            SELECT version FROM product_iterations
            WHERE tenant_id = ${normalizedTenantId}
              AND version IS NOT NULL
              AND version != ''
              AND JSON_CONTAINS(product_line_ids, JSON_QUOTE(${plId}), '$')
        `;
        for (const r of rows) {
            const parsed = parseSemver(r.version);
            if (parsed) allVersions.push(parsed);
        }
    }

    if (allVersions.length === 0) return '1.0.0';

    allVersions.sort(compareSemver);
    const max = allVersions[allVersions.length - 1];

    if (isBugfixOnly) {
        return `${max[0]}.${max[1]}.${max[2] + 1}`;
    }
    return `${max[0]}.${max[1] + 1}.0`;
};

export const markIterationNotificationSent = async (id, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const now = new Date();
    await prisma.$executeRaw`
        UPDATE product_iterations SET notification_sent_at = ${now} WHERE id = ${id} AND tenant_id = ${normalizedTenantId}
    `;
};

export const clearIterationNotificationSent = async (id, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    await prisma.$executeRaw`
        UPDATE product_iterations SET notification_sent_at = NULL WHERE id = ${id} AND tenant_id = ${normalizedTenantId}
    `;
};

// Delete an iteration
export const deleteIteration = async (id, userId, tenantId) => {
    const normalizedTenantId = assertTenantId(tenantId);
    const iteration = await getIterationById(id, normalizedTenantId);
    if (!iteration) {
        throw new Error('Iteration not found');
    }

    // Remove iteration from all linked requirements before deleting
    await syncIterationRequirementMapping(id, [], normalizedTenantId);

    await prisma.$executeRaw`
        DELETE FROM product_iterations WHERE id = ${id} AND tenant_id = ${normalizedTenantId}
    `;

    // Log the action
    await logAction(userId, 'System', 'DELETE', 'ProductIteration', id, `Deleted iteration: ${iteration.name}`, null, normalizedTenantId);

    return { success: true };
};
