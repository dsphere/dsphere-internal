import { v4 as uuidv4 } from 'uuid';
import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import mysql from 'mysql2/promise.js';
import { decrypt, encrypt } from '../../encryption.js';
import { prismaTenantData, requireTenantId, tenantWhere } from '../../utils/tenantScope.js';
import * as webCliRelayService from '../dsphere_cli/webcli/webCliRelay.service.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';

// Helper functions to normalize enum values for Prisma
const normalizeStatus = (status) => {
    if (!status) return status;
    // Convert "In Progress" to "In_Progress", "On Hold" to "On_Hold"
    return status.replace(/ /g, '_');
};

const normalizePriority = (priority) => {
    // Priority values don't have spaces, so just return as-is
    return priority;
};

// Helper to safely parse integer IDs
const parseIntOrNull = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = parseInt(value);
    return isNaN(parsed) ? null : parsed;
};

const toUserRelationInput = (value) => {
    const parsed = parseIntOrNull(value);
    if (parsed === null) {
        return { disconnect: true };
    }
    return { connect: { id: parsed } };
};

const resolveTenantFromProductLineId = async (productLineId, requestTenantId = null) => {
    if (!productLineId) return null;
    const tid = requestTenantId == null ? '' : String(requestTenantId).trim();
    if (!tid) return null;
    const pl = await prisma.product_lines.findFirst({
        where: { id: productLineId, tenant_id: tid },
        select: { tenant_id: true }
    });
    const resolved = pl?.tenant_id;
    return resolved != null && String(resolved).trim() !== '' ? String(resolved).trim() : null;
};

const resolveTenantForNewRoadmap = async (requestTenantId, productLineId) => {
    const t = requestTenantId == null ? '' : String(requestTenantId).trim();
    if (t) return t;
    return resolveTenantFromProductLineId(productLineId || null, requestTenantId);
};

const resolveTenantForRoadmapScopedRow = async (roadmapId, requestTenantId) => {
    const t = requestTenantId == null ? '' : String(requestTenantId).trim();
    if (t) return t;
    return null;
};

// Helper functions to denormalize enum values for frontend display
const denormalizeStatus = (status) => {
    if (!status) return status;
    // Convert "In_Progress" to "In Progress", "On_Hold" to "On Hold"
    return status.replace(/_/g, ' ');
};

const roadmapStatusToRequirementStatus = (status) => {
    if (!status) return 'Pending';
    if (status === 'Completed') return 'Completed';
    if (status === 'Cancelled') return 'Cancelled';
    if (status === 'In Progress') return 'In_Progress';
    return 'Pending';
};

const requirementStatusToRoadmapStatus = (status) => {
    if (!status) return 'Planned';
    if (status === 'Completed') return 'Completed';
    if (status === 'Cancelled') return 'Cancelled';
    if (status === 'In_Progress') return 'In Progress';
    return 'Planned';
};

/** DB column may exist before Prisma model is regenerated — use raw SQL + tenantWhere (see rdProject.service.js). */
const loadRoadmapRowById = async (id, tenantId = null) => {
    const { whereClause, params: tParams } = tenantWhere(tenantId, 'pr');
    const rows = await prisma.$queryRawUnsafe(
        `SELECT pr.* FROM product_roadmaps pr WHERE pr.id = ? AND ${whereClause} LIMIT 1`,
        id,
        ...tParams
    );
    return rows?.[0] || null;
};

const assertRoadmapAccessible = async (roadmapId, tenantId = null) => {
    requireTenantId(tenantId, 'assertRoadmapAccessible');
    const row = await loadRoadmapRowById(roadmapId, tenantId);
    if (!row) {
        const err = new Error('Roadmap not found');
        err.statusCode = 404;
        throw err;
    }
};

// --- Product ---

export const getRoadmaps = async (status, tenantId = null) => {
    const { whereClause, params: tParams } = tenantWhere(tenantId, 'pr');
    let sql = `SELECT pr.* FROM product_roadmaps pr WHERE ${whereClause}`;
    const params = [...tParams];
    if (status && status !== 'All') {
        sql += ' AND pr.status = ?';
        params.push(normalizeStatus(status));
    }
    sql += ' ORDER BY pr.updated_at DESC';

    const roadmaps = await prisma.$queryRawUnsafe(sql, ...params);

    // Fetch related data separately
    const ownerIds = [...new Set(roadmaps.map(r => r.owner_id).filter(Boolean))];
    const creatorIds = [...new Set(roadmaps.map(r => r.created_by).filter(Boolean))];
    const productLineIds = [...new Set(roadmaps.map(r => r.product_line_id).filter(Boolean))];

    const [owners, creators, productLines] = await Promise.all([
        ownerIds.length > 0 ? prisma.users.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true, avatar_url: true } }) : [],
        creatorIds.length > 0 ? prisma.users.findMany({ where: { id: { in: creatorIds } }, select: { id: true, name: true } }) : [],
        productLineIds.length > 0 ? prisma.product_lines.findMany({ where: { id: { in: productLineIds } }, select: { id: true, name: true } }) : []
    ]);

    const ownerMap = Object.fromEntries(owners.map(u => [u.id, u]));
    const creatorMap = Object.fromEntries(creators.map(u => [u.id, u]));
    const productLineMap = Object.fromEntries(productLines.map(pl => [pl.id, pl]));

    // Get feature counts for all roadmaps
    const roadmapIds = roadmaps.map(r => r.id);
    const featureCounts = await prisma.product_requirements.groupBy({
        by: ['roadmap_id'],
        where: {
            roadmap_id: { in: roadmapIds.filter(Boolean) }
        },
        _count: { id: true }
    });
    const featureCountMap = Object.fromEntries(featureCounts.map(fc => [fc.roadmap_id, fc._count.id]));
    // List view only needs counts; full requirementIds come from getRoadmapById.

    return roadmaps.map(r => ({
        ...r,
        productLineId: r.product_line_id,
        productLineName: productLineMap[r.product_line_id]?.name,
        status: denormalizeStatus(r.status),
        startDate: r.start_date,
        endDate: r.end_date,
        ownerId: r.owner_id?.toString(),
        ownerName: ownerMap[r.owner_id]?.name,
        engineerOwnerId: r.engineer_owner_id?.toString(),
        projectOwnerId: r.project_owner_id?.toString(),
        createdBy: r.created_by?.toString(),
        createdByName: creatorMap[r.created_by]?.name,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        requirementIds: [],
        featureCount: featureCountMap[r.id] || 0,
        featuresCount: featureCountMap[r.id] || 0,
        meetingsCount: 0,
        knowledgeCount: 0,
        tasksCount: 0
    }));
};

export const getRoadmapById = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getRoadmapById');
    const roadmap = await loadRoadmapRowById(id, tid);

    if (!roadmap) return null;

    const requirementRows = await prisma.product_requirements.findMany({
        where: { roadmap_id: roadmap.id, tenant_id: tid },
        select: { id: true }
    });

    // Fetch related data (only from same tenant)
    const [owner, creator, productLine] = await Promise.all([
        roadmap.owner_id ? prisma.users.findFirst({ where: { id: roadmap.owner_id, tenant_id: tid }, select: { id: true, name: true, avatar_url: true } }) : null,
        roadmap.created_by ? prisma.users.findFirst({ where: { id: roadmap.created_by, tenant_id: tid }, select: { id: true, name: true } }) : null,
        roadmap.product_line_id ? prisma.product_lines.findFirst({ where: { id: roadmap.product_line_id, tenant_id: tid }, select: { id: true, name: true } }) : null
    ]);

    if (!roadmap) return null;

    return {
        ...roadmap,
        productLineId: roadmap.product_line_id,
        productLineName: productLine?.name,
        status: denormalizeStatus(roadmap.status),
        startDate: roadmap.start_date,
        endDate: roadmap.end_date,
        ownerId: roadmap.owner_id?.toString(),
        ownerName: owner?.name,
        engineerOwnerId: roadmap.engineer_owner_id?.toString(),
        projectOwnerId: roadmap.project_owner_id?.toString(),
        createdBy: roadmap.created_by?.toString(),
        createdByName: creator?.name,
        createdAt: roadmap.created_at,
        updatedAt: roadmap.updated_at,
        requirementIds: requirementRows.map((item) => item.id),
        attachments: []
    };
};

export const createRoadmap = async (data, userId, tenantId = null) => {
    const {
        name, version, productLineId, description, status, priority,
        startDate, endDate, ownerId, engineerOwnerId, projectOwnerId,
        tags
    } = data;

    const id = uuidv4();
    const resolvedTenant = requireTenantId(
        await resolveTenantForNewRoadmap(tenantId, productLineId || null),
        'createRoadmap'
    );

    const roadmapData = {
            ...prismaTenantData(resolvedTenant),
            id,
            name,
            version,
            product_line_id: productLineId || null,
            description,
            status: normalizeStatus(status),
            priority: normalizePriority(priority),
            start_date: startDate ? new Date(startDate) : null,
            end_date: endDate ? new Date(endDate) : null,
            owner_id: parseIntOrNull(ownerId),
            tags: tags || [],
            created_by: parseIntOrNull(userId),
            created_at: new Date(),
            updated_at: new Date()
    };

    if (engineerOwnerId !== undefined) {
        roadmapData.users_product_roadmaps_engineer_owner_idTousers = toUserRelationInput(engineerOwnerId);
    }
    if (projectOwnerId !== undefined) {
        roadmapData.users_product_roadmaps_project_owner_idTousers = toUserRelationInput(projectOwnerId);
    }

    const roadmap = await prisma.product_roadmaps.create({
        data: roadmapData
    });

    // Fetch related data (only from same tenant)
    const [owner, creator, productLine, requirementRows] = await Promise.all([
        roadmap.owner_id ? prisma.users.findFirst({ where: { id: roadmap.owner_id, tenant_id: resolvedTenant }, select: { id: true, name: true, avatar_url: true } }) : null,
        roadmap.created_by ? prisma.users.findFirst({ where: { id: roadmap.created_by, tenant_id: resolvedTenant }, select: { id: true, name: true } }) : null,
        roadmap.product_line_id ? prisma.product_lines.findFirst({ where: { id: roadmap.product_line_id, tenant_id: resolvedTenant }, select: { id: true, name: true } }) : null,
        prisma.product_requirements.findMany({ where: { roadmap_id: roadmap.id, tenant_id: resolvedTenant }, select: { id: true } })
    ]);

    // Map fields to camelCase for frontend
    return {
        ...roadmap,
        productLineId: roadmap.product_line_id,
        productLineName: productLine?.name,
        status: denormalizeStatus(roadmap.status),
        startDate: roadmap.start_date,
        endDate: roadmap.end_date,
        ownerId: roadmap.owner_id?.toString(),
        ownerName: owner?.name,
        engineerOwnerId: roadmap.engineer_owner_id?.toString(),
        projectOwnerId: roadmap.project_owner_id?.toString(),
        createdBy: roadmap.created_by?.toString(),
        createdByName: creator?.name,
        createdAt: roadmap.created_at,
        updatedAt: roadmap.updated_at,
        requirementIds: requirementRows.map((item) => item.id)
    };
};

export const updateRoadmap = async (id, data, tenantId = null) => {
    await assertRoadmapAccessible(id, tenantId);
    const {
        name, version, productLineId, description, status, priority,
        startDate, endDate, ownerId, engineerOwnerId, projectOwnerId,
        tags
    } = data;

    const updateData = {
        name,
        version,
        product_line_id: productLineId || null,
        description,
        status: normalizeStatus(status),
        priority: normalizePriority(priority),
        start_date: startDate ? new Date(startDate) : null,
        end_date: endDate ? new Date(endDate) : null,
        owner_id: parseIntOrNull(ownerId),
        updated_at: new Date()
    };

    if (engineerOwnerId !== undefined) {
        updateData.users_product_roadmaps_engineer_owner_idTousers = toUserRelationInput(engineerOwnerId);
    }
    if (projectOwnerId !== undefined) {
        updateData.users_product_roadmaps_project_owner_idTousers = toUserRelationInput(projectOwnerId);
    }

    // Only update these fields if they're explicitly provided
    if (tags !== undefined) {
        updateData.tags = tags;
    }
    const roadmap = await prisma.product_roadmaps.update({
        where: { id },
        data: updateData
    });

    // Fetch related data (only from same tenant)
    const tid = requireTenantId(tenantId, 'updateRoadmap');
    const [owner, creator, productLine, requirementRows] = await Promise.all([
        roadmap.owner_id ? prisma.users.findFirst({ where: { id: roadmap.owner_id, tenant_id: tid }, select: { id: true, name: true, avatar_url: true } }) : null,
        roadmap.created_by ? prisma.users.findFirst({ where: { id: roadmap.created_by, tenant_id: tid }, select: { id: true, name: true } }) : null,
        roadmap.product_line_id ? prisma.product_lines.findFirst({ where: { id: roadmap.product_line_id, tenant_id: tid }, select: { id: true, name: true } }) : null,
        prisma.product_requirements.findMany({ where: { roadmap_id: roadmap.id, tenant_id: tid }, select: { id: true } })
    ]);

    // Map fields to camelCase for frontend
    return {
        ...roadmap,
        productLineId: roadmap.product_line_id,
        productLineName: productLine?.name,
        status: denormalizeStatus(roadmap.status),
        startDate: roadmap.start_date,
        endDate: roadmap.end_date,
        ownerId: roadmap.owner_id?.toString(),
        ownerName: owner?.name,
        engineerOwnerId: roadmap.engineer_owner_id?.toString(),
        projectOwnerId: roadmap.project_owner_id?.toString(),
        createdBy: roadmap.created_by?.toString(),
        createdByName: creator?.name,
        createdAt: roadmap.created_at,
        updatedAt: roadmap.updated_at,
        requirementIds: requirementRows.map((item) => item.id)
    };
};

export const deleteRoadmap = async (id, tenantId = null) => {
    await assertRoadmapAccessible(id, tenantId);
    return await prisma.product_roadmaps.delete({
        where: { id }
    });
};

// --- Features ---

export const getFeatures = async (roadmapId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getFeatures');
    await assertRoadmapAccessible(roadmapId, tid);
    const requirements = await prisma.product_requirements.findMany({
        where: { roadmap_id: roadmapId, tenant_id: tid },
        orderBy: { created_at: 'desc' }
    });

    return requirements.map((r) => ({
        id: r.id,
        roadmap_id: r.roadmap_id,
        roadmapId: r.roadmap_id,
        name: r.title,
        description: r.description,
        status: requirementStatusToRoadmapStatus(r.status),
        priority: r.priority || 'Medium',
        target_date: r.expected_delivery_date,
        targetDate: r.expected_delivery_date,
        assignee_id: null,
        assigneeId: null,
        assigneeName: null,
        requirement_id: r.id,
        requirementId: r.id,
        created_at: r.created_at,
        updated_at: r.updated_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at
    }));
};

export const createFeature = async (roadmapId, data, tenantId = null) => {
    await assertRoadmapAccessible(roadmapId, tenantId);
    const { requirementId, name, description, status, priority, targetDate } = data;

    let requirement;
    if (requirementId) {
        const reqTenant = requireTenantId(
            await resolveTenantForRoadmapScopedRow(roadmapId, tenantId),
            'createFeature'
        );
        requirement = await prisma.product_requirements.update({
            where: { id: requirementId },
            data: {
                ...prismaTenantData(reqTenant),
                roadmap_id: roadmapId,
                updated_at: new Date()
            }
        });
    } else {
        const reqTenant = requireTenantId(
            await resolveTenantForRoadmapScopedRow(roadmapId, tenantId),
            'createFeature'
        );
        requirement = await prisma.product_requirements.create({
            data: {
                ...prismaTenantData(reqTenant),
                id: uuidv4(),
                title: name,
                description,
                status: roadmapStatusToRequirementStatus(status),
                priority: normalizePriority(priority),
                source: 'Internal',
                expected_delivery_date: targetDate ? new Date(targetDate) : null,
                roadmap_id: roadmapId,
                created_at: new Date(),
                updated_at: new Date()
            }
        });
    }

    return {
        id: requirement.id,
        roadmap_id: requirement.roadmap_id,
        roadmapId: requirement.roadmap_id,
        name: requirement.title,
        description: requirement.description,
        status: requirementStatusToRoadmapStatus(requirement.status),
        priority: requirement.priority || 'Medium',
        target_date: requirement.expected_delivery_date,
        targetDate: requirement.expected_delivery_date,
        assignee_id: null,
        assigneeId: null,
        requirement_id: requirement.id,
        requirementId: requirement.id,
        created_at: requirement.created_at,
        updated_at: requirement.updated_at,
        createdAt: requirement.created_at,
        updatedAt: requirement.updated_at
    };
};

export const bulkLinkFeatures = async (roadmapId, requirementIds = [], tenantId = null) => {
    await assertRoadmapAccessible(roadmapId, tenantId);
    const uniqueIds = [...new Set((requirementIds || []).filter(Boolean))];
    if (uniqueIds.length === 0) {
        return { linkedCount: 0, features: [], skippedIds: [] };
    }

    const existing = await prisma.product_requirements.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, roadmap_id: true }
    });

    const existingMap = new Map(existing.map((item) => [item.id, item]));
    const missingIds = uniqueIds.filter((id) => !existingMap.has(id));
    const toLinkIds = uniqueIds.filter((id) => {
        const record = existingMap.get(id);
        return record && record.roadmap_id !== roadmapId;
    });

    if (toLinkIds.length > 0) {
        const linkTenant = requireTenantId(
            await resolveTenantForRoadmapScopedRow(roadmapId, tenantId),
            'bulkLinkFeatures'
        );
        await prisma.product_requirements.updateMany({
            where: { id: { in: toLinkIds } },
            data: {
                ...prismaTenantData(linkTenant),
                roadmap_id: roadmapId,
                updated_at: new Date()
            }
        });
    }

    const linkedFeatures = toLinkIds.length > 0 ? await prisma.product_requirements.findMany({
        where: { id: { in: toLinkIds } }
    }) : [];

    return {
        linkedCount: toLinkIds.length,
        features: linkedFeatures.map((r) => ({
            id: r.id,
            roadmap_id: r.roadmap_id,
            roadmapId: r.roadmap_id,
            name: r.title,
            description: r.description,
            status: requirementStatusToRoadmapStatus(r.status),
            priority: r.priority || 'Medium',
            target_date: r.expected_delivery_date,
            targetDate: r.expected_delivery_date,
            assignee_id: null,
            assigneeId: null,
            assigneeName: null,
            requirement_id: r.id,
            requirementId: r.id,
            created_at: r.created_at,
            updated_at: r.updated_at,
            createdAt: r.created_at,
            updatedAt: r.updated_at
        })),
        skippedIds: missingIds
    };
};

export const updateFeature = async (id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateFeature');
    const { name, description, status, priority, targetDate } = data;

    const existingReq = await prisma.product_requirements.findUnique({
        where: { id },
        select: { roadmap_id: true }
    });
    if (existingReq?.roadmap_id) {
        await assertRoadmapAccessible(existingReq.roadmap_id, tid);
    }

    const requirement = await prisma.product_requirements.update({
        where: { id },
        data: {
            title: name,
            description,
            status: roadmapStatusToRequirementStatus(status),
            priority: normalizePriority(priority),
            expected_delivery_date: targetDate ? new Date(targetDate) : null,
            updated_at: new Date()
        }
    });

    return {
        id: requirement.id,
        roadmap_id: requirement.roadmap_id,
        roadmapId: requirement.roadmap_id,
        name: requirement.title,
        description: requirement.description,
        status: requirementStatusToRoadmapStatus(requirement.status),
        priority: requirement.priority || 'Medium',
        target_date: requirement.expected_delivery_date,
        targetDate: requirement.expected_delivery_date,
        assignee_id: null,
        assigneeId: null,
        requirement_id: requirement.id,
        requirementId: requirement.id,
        created_at: requirement.created_at,
        updated_at: requirement.updated_at,
        createdAt: requirement.created_at,
        updatedAt: requirement.updated_at
    };
};

export const deleteFeature = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'deleteFeature');
    const existingReq = await prisma.product_requirements.findUnique({
        where: { id },
        select: { roadmap_id: true }
    });
    if (existingReq?.roadmap_id) {
        await assertRoadmapAccessible(existingReq.roadmap_id, tid);
    }
    return await prisma.product_requirements.update({
        where: { id },
        data: {
            roadmap_id: null,
            updated_at: new Date()
        }
    });
};

export const bulkUnlinkFeatures = async (roadmapId, requirementIds = [], tenantId = null) => {
    await assertRoadmapAccessible(roadmapId, tenantId);
    const uniqueIds = [...new Set((requirementIds || []).filter(Boolean))];
    if (uniqueIds.length === 0) {
        return { unlinkedCount: 0 };
    }

    const result = await prisma.product_requirements.updateMany({
        where: {
            id: { in: uniqueIds },
            roadmap_id: roadmapId
        },
        data: {
            roadmap_id: null,
            updated_at: new Date()
        }
    });

    return { unlinkedCount: result.count || 0 };
};

// --- Meetings ---

export const getMeetings = async (roadmapId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getMeetings');
    await assertRoadmapAccessible(roadmapId, tid);
    const meetings = await prisma.roadmap_meetings.findMany({
        where: { roadmap_id: roadmapId, tenant_id: tid },
        orderBy: { date: 'desc' }
    });

    return meetings.map(m => ({
        ...m,
        roadmapId: m.roadmap_id,
        createdAt: m.created_at
    }));
};

export const createMeeting = async (roadmapId, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'createMeeting');
    await assertRoadmapAccessible(roadmapId, tid);
    const { title, date, attendees, summary, decisions } = data;
    const id = uuidv4();

    return await prisma.roadmap_meetings.create({
        data: {
            id,
            tenant_id: tid,
            roadmap_id: roadmapId,
            title,
            date: new Date(date),
            attendees: attendees || [],
            summary,
            decisions,
            created_at: new Date()
        }
    });
};

export const updateMeeting = async (id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateMeeting');
    const { title, date, attendees, summary, decisions } = data;

    const existing = await prisma.roadmap_meetings.findFirst({
        where: { id, tenant_id: tid },
        select: { roadmap_id: true }
    });
    if (existing?.roadmap_id) {
        await assertRoadmapAccessible(existing.roadmap_id, tid);
    } else {
        const err = new Error('Meeting not found');
        err.statusCode = 404;
        throw err;
    }

    return await prisma.roadmap_meetings.update({
        where: { id },
        data: {
            title,
            date: date ? new Date(date) : undefined,
            attendees,
            summary,
            decisions
        }
    });
};

export const deleteMeeting = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'deleteMeeting');
    const existing = await prisma.roadmap_meetings.findFirst({
        where: { id, tenant_id: tid },
        select: { roadmap_id: true }
    });
    if (existing?.roadmap_id) {
        await assertRoadmapAccessible(existing.roadmap_id, tid);
    } else {
        const err = new Error('Meeting not found');
        err.statusCode = 404;
        throw err;
    }
    return await prisma.roadmap_meetings.delete({
        where: { id }
    });
};

const parseJsonArray = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        if (Array.isArray(parsed)) return parsed;
        if (typeof parsed === 'string') {
            const parsedTwice = JSON.parse(parsed);
            return Array.isArray(parsedTwice) ? parsedTwice : [];
        }
        return [];
    } catch {
        return [];
    }
};

/** Same ordering as productIteration.service DEFAULT_ITERATION_ORDER_SQL (status type order, then end_date, created_at). */
const STATUS_SORT_RANK = {
    InProgress: 0,
    NotStarted: 1,
    Paused: 2,
    PendingRelease: 3,
    Deploying: 4,
    Published: 5,
    Released: 6,
    Completed: 7,
    Closed: 8,
};

const sortIterationsDefaultOrder = (list) => {
    const rank = (s) => {
        const v = String(s || '');
        return Object.prototype.hasOwnProperty.call(STATUS_SORT_RANK, v) ? STATUS_SORT_RANK[v] : 99;
    };
    const endMs = (d) => {
        if (!d) return null;
        const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
        return Number.isNaN(t) ? null : t;
    };
    return [...list].sort((a, b) => {
        const ra = rank(a.status);
        const rb = rank(b.status);
        if (ra !== rb) return ra - rb;
        const na = endMs(a.end_date);
        const nb = endMs(b.end_date);
        if (na === null && nb !== null) return 1;
        if (na !== null && nb === null) return -1;
        if (na !== null && nb !== null && na !== nb) return nb - na;
        const ca = a.created_at
            ? a.created_at instanceof Date
                ? a.created_at.getTime()
                : new Date(a.created_at).getTime()
            : 0;
        const cb = b.created_at
            ? b.created_at instanceof Date
                ? b.created_at.getTime()
                : new Date(b.created_at).getTime()
            : 0;
        return cb - ca;
    });
};

export const getRoadmapIterationsTree = async (roadmapId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getRoadmapIterationsTree');
    const roadmap = await loadRoadmapRowById(roadmapId, tid);

    if (!roadmap) {
        throw new Error('Roadmap not found');
    }

    if (!roadmap.product_line_id) {
        return { productLineId: null, iterations: [] };
    }

    const iterationsRaw = await prisma.product_iterations.findMany({
        where: { tenant_id: tid }
    });

    const iterations = sortIterationsDefaultOrder(
        iterationsRaw.filter((iteration) => {
            const productLineIds = parseJsonArray(iteration.product_line_ids).map(String);
            return productLineIds.includes(String(roadmap.product_line_id));
        })
    );

    const iterationIds = iterations.map((iteration) => iteration.id);
    const rdTasks = iterationIds.length > 0
        ? await prisma.rd_tasks.findMany({
            where: {
                iteration_id: { in: iterationIds },
                tenant_id: tid
            },
            orderBy: { updated_at: 'desc' }
        })
        : [];

    const projectIds = [...new Set(iterations.map((iteration) => iteration.project_id).filter(Boolean))];
    const projectMap = projectIds.length > 0
        ? Object.fromEntries((await prisma.rd_projects.findMany({
            where: { id: { in: projectIds }, tenant_id: tid },
            select: { id: true, name: true }
        })).map((project) => [project.id, project.name]))
        : {};

    const tasksByIterationId = rdTasks.reduce((acc, task) => {
        if (!task.iteration_id) return acc;
        if (!acc[task.iteration_id]) acc[task.iteration_id] = [];
        acc[task.iteration_id].push({
            id: task.id,
            title: task.title,
            status: task.status,
            priority: task.priority,
            projectId: task.project_id,
            iterationId: task.iteration_id
        });
        return acc;
    }, {});

    return {
        productLineId: roadmap.product_line_id,
        iterations: iterations.map((iteration) => ({
            id: iteration.id,
            name: iteration.name,
            status: iteration.status,
            priority: iteration.priority,
            projectId: iteration.project_id,
            projectName: projectMap[iteration.project_id] || 'Unknown Project',
            startDate: iteration.start_date,
            endDate: iteration.end_date,
            rdTasks: tasksByIterationId[iteration.id] || []
        }))
    };
};

// --- Knowledge ---

export const createKnowledge = async (roadmapId, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'createKnowledge');
    await assertRoadmapAccessible(roadmapId, tid);
    const { title, url } = data;
    const id = uuidv4();

    return await prisma.roadmap_knowledge_urls.create({
        data: {
            id,
            tenant_id: tid,
            roadmap_id: roadmapId,
            title,
            url,
            created_at: new Date()
        }
    });
};

export const deleteKnowledge = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'deleteKnowledge');
    const row = await prisma.roadmap_knowledge_urls.findFirst({
        where: { id, tenant_id: tid },
        select: { roadmap_id: true }
    });
    if (row?.roadmap_id) {
        await assertRoadmapAccessible(row.roadmap_id, tid);
    } else {
        const err = new Error('Knowledge entry not found');
        err.statusCode = 404;
        throw err;
    }
    return await prisma.roadmap_knowledge_urls.delete({
        where: { id }
    });
};

// --- Product Lines ---

/** Fields for list/directory responses — excludes `ai_coding_property` (can be very large). */
const PRODUCT_LINE_DIRECTORY_SELECT = {
    id: true,
    name: true,
    git_repo: true,
    description: true,
    created_at: true,
    updated_at: true,
    logo_url: true,
    website: true
};

const PRODUCT_LINE_WITH_GIT_REPOS_INCLUDE = {
    product_line_git_repos: {
        orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    }
};

const productLineTenantWhere = (tenantId, id = null) => {
    const t = requireTenantId(tenantId, 'productLineTenantWhere');
    return {
        ...(id ? { id } : {}),
        tenant_id: t
    };
};

const mapProductLineRecord = (row) => {
    if (!row) return row;
    const { product_line_git_repos: relationRows, ...rest } = row;
    const repoRows = Array.isArray(relationRows) ? relationRows : [];
    const gitRepos = repoRows.map((repo) => ({
        id: Number(repo.id),
        git_repo: String(repo.git_repo || ''),
        description: repo.description ?? ''
    }));
    if (gitRepos.length === 0 && String(row.git_repo || '').trim()) {
        gitRepos.push({
            id: 0,
            git_repo: String(row.git_repo || '').trim(),
            description: ''
        });
    }
    return {
        ...rest,
        git_repos: gitRepos
    };
};

export const getProductLinesDirectory = async (tenantId = null) => {
    // Directory should expose all product lines in tenant scope, not only
    // lines already referenced by roadmaps.
    return await prisma.product_lines.findMany({
        where: productLineTenantWhere(tenantId),
        orderBy: { updated_at: 'desc' },
        select: PRODUCT_LINE_DIRECTORY_SELECT
    });
};

/** Full product-line list for settings/forms (`GET /product-lines`). */
export const getProductLines = async (tenantId = null) => {
    return await prisma.product_lines.findMany({
        where: productLineTenantWhere(tenantId),
        orderBy: { updated_at: 'desc' },
        select: PRODUCT_LINE_DIRECTORY_SELECT
    });
};

export const getProductLineById = async (id, tenantId = null) => {
    const row = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tenantId, id),
        include: PRODUCT_LINE_WITH_GIT_REPOS_INCLUDE
    });
    return mapProductLineRecord(row);
};

const normalizeDatabaseMetaPayload = (databaseMeta) => {
    if (databaseMeta === null || databaseMeta === undefined) return null;

    let parsed = databaseMeta;
    if (typeof parsed === 'string') {
        const trimmed = parsed.trim();
        if (!trimmed) return null;
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            const error = new Error('databaseMeta must be valid JSON.');
            error.statusCode = 400;
            throw error;
        }
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        const error = new Error('databaseMeta must be a JSON object.');
        error.statusCode = 400;
        throw error;
    }

    return parsed;
};

const DATABASE_META_CONFIG_KEY = '__connectionConfig';

const normalizeDatabaseConfigPayload = (databaseConfig) => {
    if (!databaseConfig || typeof databaseConfig !== 'object' || Array.isArray(databaseConfig)) {
        throw makeHttpError('databaseConfig must be an object.');
    }
    const type = String(databaseConfig.type || 'mysql').trim().toLowerCase();
    if (type !== 'mysql') {
        throw makeHttpError('Only MySQL database type is supported.');
    }
    const host = String(databaseConfig.host || '').trim();
    const database = String(databaseConfig.database || '').trim();
    const user = String(databaseConfig.user || '').trim();
    const password = String(databaseConfig.password || '').trim();
    const portRaw = Number(databaseConfig.port || 3306);
    const port = Number.isFinite(portRaw) && portRaw > 0 ? Math.floor(portRaw) : NaN;
    if (!host || !database || !user || !password || !Number.isFinite(port)) {
        throw makeHttpError('Database config requires host, port, database, user, and password.');
    }
    return { type, host, port, database, user, password };
};

const encryptDatabaseConfig = (databaseConfig) => ({
    type: 'mysql',
    host: encrypt(databaseConfig.host),
    port: encrypt(String(databaseConfig.port)),
    database: encrypt(databaseConfig.database),
    user: encrypt(databaseConfig.user),
    password: encrypt(databaseConfig.password)
});

const decryptDatabaseConfig = (encryptedConfig) => {
    if (!encryptedConfig || typeof encryptedConfig !== 'object' || Array.isArray(encryptedConfig)) return null;
    const type = String(encryptedConfig.type || 'mysql').trim().toLowerCase();
    if (type !== 'mysql') return null;
    const host = String(decrypt(String(encryptedConfig.host || '')) || '').trim();
    const database = String(decrypt(String(encryptedConfig.database || '')) || '').trim();
    const user = String(decrypt(String(encryptedConfig.user || '')) || '').trim();
    const password = String(decrypt(String(encryptedConfig.password || '')) || '').trim();
    const portValue = String(decrypt(String(encryptedConfig.port || '3306')) || '').trim();
    const port = Number(portValue || 3306);
    if (!host || !database || !user || !password || !Number.isFinite(port) || port <= 0) {
        return null;
    }
    return {
        type: 'mysql',
        host,
        port: Math.floor(port),
        database,
        user,
        password
    };
};

const splitDatabaseMetaAndConfig = (databaseMeta) => {
    if (!databaseMeta || typeof databaseMeta !== 'object' || Array.isArray(databaseMeta)) {
        return { databaseMeta: null, encryptedConfig: null };
    }
    const cloned = { ...databaseMeta };
    const encryptedConfig = cloned[DATABASE_META_CONFIG_KEY] && typeof cloned[DATABASE_META_CONFIG_KEY] === 'object'
        ? cloned[DATABASE_META_CONFIG_KEY]
        : null;
    delete cloned[DATABASE_META_CONFIG_KEY];
    return {
        databaseMeta: cloned,
        encryptedConfig
    };
};

const composeDatabaseMetaWithConfig = (databaseMeta, encryptedConfig) => {
    if (!databaseMeta && !encryptedConfig) return null;
    const nextMeta = databaseMeta && typeof databaseMeta === 'object' && !Array.isArray(databaseMeta)
        ? { ...databaseMeta }
        : {};
    if (encryptedConfig) {
        nextMeta[DATABASE_META_CONFIG_KEY] = encryptedConfig;
    }
    return nextMeta;
};

const buildDatabaseMetaSchemaFromMysql = async (databaseConfig) => {
    const connection = await mysql.createConnection({
        host: databaseConfig.host,
        port: databaseConfig.port,
        user: databaseConfig.user,
        password: databaseConfig.password,
        database: databaseConfig.database,
        connectTimeout: 10000
    });
    try {
        const [tableRows] = await connection.query(
            `SELECT TABLE_NAME AS tableName, TABLE_COMMENT AS tableComment
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME ASC`,
            [databaseConfig.database]
        );
        const [columnRows] = await connection.query(
            `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, COLUMN_TYPE AS columnType,
                    IS_NULLABLE AS isNullable, COLUMN_DEFAULT AS columnDefault, COLUMN_COMMENT AS columnComment,
                    ORDINAL_POSITION AS ordinalPosition
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME ASC, ORDINAL_POSITION ASC`,
            [databaseConfig.database]
        );
        const [indexRows] = await connection.query(
            `SELECT TABLE_NAME AS tableName, INDEX_NAME AS indexName, NON_UNIQUE AS nonUnique,
                    COLUMN_NAME AS columnName, SEQ_IN_INDEX AS seqInIndex
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME ASC, INDEX_NAME ASC, SEQ_IN_INDEX ASC`,
            [databaseConfig.database]
        );
        const [fkRows] = await connection.query(
            `SELECT kcu.TABLE_NAME AS tableName,
                    kcu.CONSTRAINT_NAME AS constraintName,
                    kcu.COLUMN_NAME AS columnName,
                    kcu.REFERENCED_TABLE_NAME AS referencedTableName,
                    kcu.REFERENCED_COLUMN_NAME AS referencedColumnName,
                    rc.DELETE_RULE AS deleteRule,
                    rc.UPDATE_RULE AS updateRule
             FROM information_schema.KEY_COLUMN_USAGE kcu
             LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
                ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
               AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
               AND rc.TABLE_NAME = kcu.TABLE_NAME
             WHERE kcu.TABLE_SCHEMA = ?
               AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
             ORDER BY kcu.TABLE_NAME ASC, kcu.CONSTRAINT_NAME ASC`,
            [databaseConfig.database]
        );

        const columnsByTable = new Map();
        for (const row of columnRows) {
            const key = String(row.tableName);
            if (!columnsByTable.has(key)) columnsByTable.set(key, []);
            columnsByTable.get(key).push({
                name: String(row.columnName || ''),
                type: String(row.columnType || ''),
                nullable: String(row.isNullable || '').toUpperCase() === 'YES',
                default: row.columnDefault === null || row.columnDefault === undefined ? null : String(row.columnDefault),
                comment: String(row.columnComment || '')
            });
        }

        const indexesByTable = new Map();
        for (const row of indexRows) {
            const tableName = String(row.tableName);
            const indexName = String(row.indexName || '');
            if (!indexesByTable.has(tableName)) indexesByTable.set(tableName, new Map());
            const tableIndexMap = indexesByTable.get(tableName);
            if (!tableIndexMap.has(indexName)) {
                tableIndexMap.set(indexName, {
                    name: indexName,
                    columns: [],
                    unique: Number(row.nonUnique) === 0
                });
            }
            tableIndexMap.get(indexName).columns.push(String(row.columnName || ''));
        }

        const foreignKeysByTable = new Map();
        for (const row of fkRows) {
            const tableName = String(row.tableName);
            if (!foreignKeysByTable.has(tableName)) foreignKeysByTable.set(tableName, []);
            foreignKeysByTable.get(tableName).push({
                name: String(row.constraintName || ''),
                column: String(row.columnName || ''),
                referencesTable: String(row.referencedTableName || ''),
                referencesColumn: String(row.referencedColumnName || ''),
                onDelete: String(row.deleteRule || ''),
                onUpdate: String(row.updateRule || '')
            });
        }

        const tables = tableRows.map((tableRow) => {
            const tableName = String(tableRow.tableName || '');
            const indexesMap = indexesByTable.get(tableName);
            return {
                name: tableName,
                comment: String(tableRow.tableComment || ''),
                columns: columnsByTable.get(tableName) || [],
                indexes: indexesMap ? Array.from(indexesMap.values()) : [],
                foreignKeys: foreignKeysByTable.get(tableName) || []
            };
        });

        return {
            version: '1.0.0',
            dialect: 'mysql',
            generatedAt: new Date().toISOString(),
            tables
        };
    } finally {
        await connection.end().catch(() => {});
    }
};

const API_NODE_TYPES = new Set(['collection', 'folder', 'request']);
const API_PROTOCOLS = new Set(['http', 'websocket']);
const API_HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const API_AUTO_COLLECTION_NAME = 'Auto Recorded APIs';

function makeHttpError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};

const quoteCliArg = (value) => JSON.stringify(String(value || ''));

const normalizeRelayClientRequestId = (value, prefix = 'product-line-api-record') => {
    const provided = String(value || '').trim();
    if (provided) return provided.slice(0, 64);
    return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 24)}`.slice(0, 64);
};

const toRelayJobPayload = (job) => ({
    id: String(job?.id || ''),
    clientRequestId: String(job?.clientRequestId || ''),
    status: String(job?.status || ''),
    exitCode: job?.exitCode ?? null,
    resultStdout: job?.resultStdout ?? null,
    resultStderr: job?.resultStderr ?? null,
    errorMessage: job?.errorMessage ?? null,
    runningLog: job?.runningLog ?? null,
    updatedAt: job?.updatedAt ?? null
});

const normalizeApiJsonField = (value, fieldName) => {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        try {
            return JSON.parse(trimmed);
        } catch {
            throw makeHttpError(`${fieldName} must be valid JSON.`);
        }
    }
    if (typeof value !== 'object') {
        throw makeHttpError(`${fieldName} must be a JSON object or array.`);
    }
    return value;
};

const normalizeApiStringListField = (value, fieldName) => {
    if (value === undefined || value === null || value === '') return null;
    if (!Array.isArray(value)) {
        throw makeHttpError(`${fieldName} must be an array of strings.`);
    }
    const normalized = value
        .map((item) => String(item || '').trim())
        .filter((item) => item.length > 0);
    return normalized.length > 0 ? normalized : null;
};

const normalizeCapturedSchemaRows = (value, fieldName) => {
    const normalized = normalizeApiJsonField(value, fieldName);
    if (normalized == null) return [];
    if (Array.isArray(normalized)) {
        return normalized
            .map((row) => {
                const rowObj = row && typeof row === 'object' ? row : {};
                return {
                    key: String(rowObj.key || '').trim(),
                    value: String(rowObj.value || ''),
                    description: String(rowObj.description || ''),
                    enabled: rowObj.enabled !== false
                };
            })
            .filter((row) => row.key.length > 0);
    }
    if (typeof normalized === 'object') {
        return Object.entries(normalized)
            .map(([key]) => ({ key: String(key || '').trim(), value: '', description: '', enabled: true }))
            .filter((row) => row.key.length > 0);
    }
    throw makeHttpError(`${fieldName} must be a JSON object or array.`);
};

const normalizeCapturedHttpBody = (value, fieldName) => {
    const normalized = normalizeApiJsonField(value, fieldName);
    if (normalized == null) return null;
    if (!normalized || typeof normalized !== 'object' || Array.isArray(normalized)) {
        throw makeHttpError(`${fieldName} must be a JSON object.`);
    }
    const raw = String(normalized.raw || '').trim();
    const format = String(normalized.format || 'json').trim().toLowerCase() || 'json';
    if (!raw) return null;
    return { raw, format };
};

const mergeSchemaRows = (existingValue, incomingValue) => {
    const existingRows = Array.isArray(existingValue)
        ? existingValue
        : (existingValue && typeof existingValue === 'object'
            ? Object.entries(existingValue).map(([key, value]) => ({
                key: String(key || '').trim(),
                value: String(value || ''),
                description: '',
                enabled: true
            })).filter((row) => row.key.length > 0)
            : []);
    const incomingRows = Array.isArray(incomingValue) ? incomingValue : [];
    if (incomingRows.length < 1) return existingRows;
    const merged = [...existingRows];
    const seen = new Set(existingRows.map((row) => String(row?.key || '').trim().toLowerCase()).filter(Boolean));
    incomingRows.forEach((row) => {
        const key = String(row?.key || '').trim();
        if (!key) return;
        const lowered = key.toLowerCase();
        if (seen.has(lowered)) return;
        seen.add(lowered);
        merged.push({
            key,
            value: String(row?.value || ''),
            description: String(row?.description || ''),
            enabled: row?.enabled !== false
        });
    });
    return merged;
};

const mergeSchemaHttpBody = (existingValue, incomingValue) => {
    const incoming = incomingValue && typeof incomingValue === 'object' ? incomingValue : null;
    if (!incoming) return existingValue ?? null;
    const existing = existingValue && typeof existingValue === 'object' ? existingValue : null;
    if (!existing) return incoming;
    const existingRaw = String(existing.raw || '').trim();
    if (!existingRaw) return incoming;
    return existing;
};

const formatCapturedRequestNodeName = (requestUrl) => {
    const raw = String(requestUrl || '').trim();
    if (!raw) return '/';
    try {
        const url = new URL(raw);
        return String(url.pathname || '/').trim() || '/';
    } catch {
        const withoutMethod = raw.replace(/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+/i, '').trim();
        const withoutHost = withoutMethod.replace(/^https?:\/\/[^/]+/i, '').trim();
        if (!withoutHost) return '/';
        const pathOnly = withoutHost.split('?')[0].trim();
        return pathOnly || '/';
    }
};

const normalizeCapturedApiRecord = (raw = {}, idx = 0) => {
    const protocol = String(raw.protocol || '').trim().toLowerCase();
    if (!API_PROTOCOLS.has(protocol)) {
        throw makeHttpError(`capturedRequests[${idx}].protocol must be one of: http, websocket.`);
    }
    const requestUrl = String(raw.requestUrl ?? raw.request_url ?? '').trim();
    if (!requestUrl) {
        throw makeHttpError(`capturedRequests[${idx}].requestUrl is required.`);
    }
    const methodRaw = String((raw.httpMethod ?? raw.http_method) || '').trim().toUpperCase();
    const httpMethod = protocol === 'http'
        ? (API_HTTP_METHODS.has(methodRaw) ? methodRaw : 'GET')
        : null;
    const sourcePageUrls = normalizeApiStringListField(
        raw.sourcePageUrls ?? raw.source_page_urls ?? (raw.sourcePageUrl ? [raw.sourcePageUrl] : null),
        `capturedRequests[${idx}].sourcePageUrls`
    ) || [];
    const queryParams = normalizeCapturedSchemaRows(
        raw.queryParams ?? raw.query_params,
        `capturedRequests[${idx}].queryParams`
    );
    const headers = normalizeCapturedSchemaRows(
        raw.headers ?? raw.request_headers,
        `capturedRequests[${idx}].headers`
    );
    const httpBody = protocol === 'http'
        ? normalizeCapturedHttpBody(
            raw.httpBody ?? raw.http_body,
            `capturedRequests[${idx}].httpBody`
        )
        : null;
    return {
        protocol,
        httpMethod,
        requestUrl,
        sourcePageUrls,
        queryParams,
        headers,
        httpBody
    };
};

const normalizeApiListPayload = (apiList) => {
    if (!apiList || typeof apiList !== 'object' || Array.isArray(apiList)) {
        throw makeHttpError('apiList must be an object.');
    }

    const rawNodes = Array.isArray(apiList.nodes) ? apiList.nodes : [];
    const rawRequests = Array.isArray(apiList.requests) ? apiList.requests : [];
    const nodes = [];
    const nodeById = new Map();

    for (let idx = 0; idx < rawNodes.length; idx += 1) {
        const raw = rawNodes[idx] || {};
        const id = String(raw.id || '').trim();
        if (!id) throw makeHttpError(`nodes[${idx}].id is required.`);
        if (nodeById.has(id)) throw makeHttpError(`nodes[${idx}].id must be unique.`);

        const nodeType = String(raw.nodeType || raw.node_type || '').trim().toLowerCase();
        if (!API_NODE_TYPES.has(nodeType)) {
            throw makeHttpError(`nodes[${idx}].nodeType must be one of: collection, folder, request.`);
        }

        const name = String(raw.name || '').trim();
        if (!name) throw makeHttpError(`nodes[${idx}].name is required.`);

        const parentIdRaw = raw.parentId ?? raw.parent_id ?? null;
        const parentId = parentIdRaw === null || parentIdRaw === undefined || String(parentIdRaw).trim() === ''
            ? null
            : String(parentIdRaw).trim();
        if (parentId && parentId === id) throw makeHttpError(`nodes[${idx}] cannot reference itself as parent.`);

        const sortOrder = Number.isFinite(Number(raw.sortOrder ?? raw.sort_order))
            ? Number(raw.sortOrder ?? raw.sort_order)
            : idx;

        const normalizedNode = {
            id,
            parent_id: parentId,
            node_type: nodeType,
            name,
            sort_order: sortOrder
        };
        nodes.push(normalizedNode);
        nodeById.set(id, normalizedNode);
    }

    for (const node of nodes) {
        if (node.parent_id && !nodeById.has(node.parent_id)) {
            throw makeHttpError(`Node "${node.id}" references missing parent "${node.parent_id}".`);
        }
    }

    const resolving = new Set();
    const resolved = new Set();
    const checkCycle = (nodeId) => {
        if (resolved.has(nodeId)) return;
        if (resolving.has(nodeId)) {
            throw makeHttpError(`Cycle detected in apiList nodes at "${nodeId}".`);
        }
        resolving.add(nodeId);
        const parentId = nodeById.get(nodeId)?.parent_id;
        if (parentId) checkCycle(parentId);
        resolving.delete(nodeId);
        resolved.add(nodeId);
    };
    nodes.forEach((node) => checkCycle(node.id));

    const requests = [];
    const requestNodeIds = new Set(nodes.filter((node) => node.node_type === 'request').map((node) => node.id));
    const seenRequestNodes = new Set();

    for (let idx = 0; idx < rawRequests.length; idx += 1) {
        const raw = rawRequests[idx] || {};
        const nodeId = String(raw.nodeId || raw.node_id || '').trim();
        if (!nodeId) throw makeHttpError(`requests[${idx}].nodeId is required.`);
        if (!requestNodeIds.has(nodeId)) {
            throw makeHttpError(`requests[${idx}].nodeId must reference a request node.`);
        }
        if (seenRequestNodes.has(nodeId)) {
            throw makeHttpError(`requests[${idx}].nodeId must be unique.`);
        }
        seenRequestNodes.add(nodeId);

        const protocol = String(raw.protocol || '').trim().toLowerCase();
        if (!API_PROTOCOLS.has(protocol)) {
            throw makeHttpError(`requests[${idx}].protocol must be one of: http, websocket.`);
        }

        const httpMethod = protocol === 'http'
            ? String(raw.httpMethod || raw.http_method || 'GET').trim().toUpperCase()
            : null;
        const requestUrl = String(raw.requestUrl ?? raw.request_url ?? '').trim() || null;

        requests.push({
            node_id: nodeId,
            protocol,
            http_method: httpMethod,
            request_url: requestUrl,
            source_page_urls: normalizeApiStringListField(
                raw.sourcePageUrls ?? raw.source_page_urls,
                `requests[${idx}].sourcePageUrls`
            ),
            description: String(raw.description || '').trim() || null,
            query_params: normalizeApiJsonField(raw.queryParams ?? raw.query_params, `requests[${idx}].queryParams`),
            request_headers: normalizeApiJsonField(raw.headers ?? raw.request_headers, `requests[${idx}].headers`),
            http_body: normalizeApiJsonField(raw.httpBody ?? raw.http_body, `requests[${idx}].httpBody`),
            ws_connect_payload: protocol === 'websocket'
                ? (String(raw.wsConnectPayload ?? raw.ws_connect_payload ?? '').trim() || null)
                : null,
            ws_message_template: protocol === 'websocket'
                ? (String(raw.wsMessageTemplate ?? raw.ws_message_template ?? '').trim() || null)
                : null
        });
    }

    return { nodes, requests };
};

const buildApiListSnapshot = (productLineId, nodesRows, requestRows) => {
    const _requestByNodeId = new Map(requestRows.map((row) => [String(row.node_id), row]));
    return {
        productLineId,
        nodes: nodesRows.map((row) => ({
            id: row.id,
            productLineId: row.product_line_id,
            parentId: row.parent_id || null,
            nodeType: row.node_type,
            name: row.name,
            sortOrder: row.sort_order
        })),
        requests: requestRows.map((row) => ({
            nodeId: row.node_id,
            protocol: row.protocol,
            httpMethod: row.http_method || null,
            requestUrl: row.request_url || null,
            sourcePageUrls: Array.isArray(row.source_page_urls) ? row.source_page_urls : null,
            description: row.description || null,
            queryParams: row.query_params || null,
            headers: row.request_headers || null,
            httpBody: row.http_body || null,
            wsConnectPayload: row.ws_connect_payload || null,
            wsMessageTemplate: row.ws_message_template || null
        })),
        updatedAt: (
            nodesRows.length > 0
                ? nodesRows.map((row) => row.updated_at).filter(Boolean).sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
                : null
        ) || null
    };
};

export const getProductLineDatabaseMeta = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getProductLineDatabaseMeta');
    const line = await prisma.product_lines.findFirst({
        where: { id, tenant_id: tid },
        select: {
            id: true,
            database_meta: true,
            updated_at: true
        }
    });
    if (!line) return null;
    const { databaseMeta, encryptedConfig } = splitDatabaseMetaAndConfig(line.database_meta);
    return {
        id: line.id,
        database_meta: databaseMeta || null,
        updated_at: line.updated_at,
        database_config: decryptDatabaseConfig(encryptedConfig)
    };
};

export const updateProductLineDatabaseMeta = async (id, databaseMeta, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateProductLineDatabaseMeta');
    const normalized = normalizeDatabaseMetaPayload(databaseMeta);
    const existing = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: { database_meta: true }
    });
    if (!existing) throw makeHttpError('Product line not found', 404);
    const { encryptedConfig } = splitDatabaseMetaAndConfig(existing.database_meta);
    const mergedMeta = composeDatabaseMetaWithConfig(normalized, encryptedConfig);
    const updateResult = await prisma.product_lines.updateMany({
        where: { id, tenant_id: tid },
        data: {
            database_meta: mergedMeta,
            updated_at: new Date()
        }
    });
    if (updateResult.count === 0) throw makeHttpError('Product line not found', 404);
    return await prisma.product_lines.findFirst({
        where: { id, tenant_id: tid },
        select: {
            id: true,
            database_meta: true,
            updated_at: true
        }
    });
};

export const upsertProductLineDatabaseConfig = async (id, databaseConfig, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'upsertProductLineDatabaseConfig');
    const normalizedConfig = normalizeDatabaseConfigPayload(databaseConfig);
    const encryptedConfig = encryptDatabaseConfig(normalizedConfig);
    const existing = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: { database_meta: true }
    });
    if (!existing) throw makeHttpError('Product line not found', 404);
    const { databaseMeta } = splitDatabaseMetaAndConfig(existing.database_meta);
    const mergedMeta = composeDatabaseMetaWithConfig(
        databaseMeta || { version: '1.0.0', dialect: 'mysql', tables: [] },
        encryptedConfig
    );
    const updateResult = await prisma.product_lines.updateMany({
        where: { id, tenant_id: tid },
        data: {
            database_meta: mergedMeta,
            updated_at: new Date()
        }
    });
    if (updateResult.count === 0) throw makeHttpError('Product line not found', 404);
    return await prisma.product_lines.findFirst({
        where: { id, tenant_id: tid },
        select: {
            id: true,
            database_meta: true,
            updated_at: true
        }
    });
};

export const refreshProductLineDatabaseMeta = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'refreshProductLineDatabaseMeta');
    const line = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: {
            id: true,
            database_meta: true
        }
    });
    if (!line) throw makeHttpError('Product line not found', 404);
    const { encryptedConfig } = splitDatabaseMetaAndConfig(line.database_meta);
    const databaseConfig = decryptDatabaseConfig(encryptedConfig);
    if (!databaseConfig) {
        throw makeHttpError('Database connection config is missing or invalid. Please configure it first.');
    }
    const generatedMeta = await buildDatabaseMetaSchemaFromMysql(databaseConfig);
    const mergedMeta = composeDatabaseMetaWithConfig(generatedMeta, encryptedConfig);
    const updateResult = await prisma.product_lines.updateMany({
        where: { id, tenant_id: tid },
        data: {
            database_meta: mergedMeta,
            updated_at: new Date()
        }
    });
    if (updateResult.count === 0) throw makeHttpError('Product line not found', 404);
    const updatedLine = await prisma.product_lines.findFirst({
        where: { id, tenant_id: tid },
        select: {
            id: true,
            database_meta: true,
            updated_at: true
        }
    });
    return {
        id: updatedLine.id,
        database_meta: generatedMeta,
        updated_at: updatedLine.updated_at,
        database_config: databaseConfig
    };
};

export const getProductLineApiList = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getProductLineApiList');
    const line = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: { id: true }
    });
    if (!line) return null;

    const nodesRows = await prisma.product_line_api_nodes.findMany({
        where: { product_line_id: id, tenant_id: tid },
        orderBy: [
            { sort_order: 'asc' },
            { created_at: 'asc' }
        ]
    });
    const requestNodeIds = nodesRows.filter((row) => row.node_type === 'request').map((row) => row.id);
    const requestRows = requestNodeIds.length > 0
        ? await prisma.product_line_api_requests.findMany({
            where: { node_id: { in: requestNodeIds }, tenant_id: tid }
        })
        : [];

    return buildApiListSnapshot(id, nodesRows, requestRows);
};

export const updateProductLineApiList = async (id, apiList, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateProductLineApiList');
    const normalized = normalizeApiListPayload(apiList);
    return await prisma.$transaction(async (tx) => {
        const line = await tx.product_lines.findFirst({
            where: productLineTenantWhere(tid, id),
            select: { id: true, tenant_id: true }
        });
        if (!line) throw makeHttpError('Product line not found', 404);
        const lineTenantId = String(line.tenant_id || '').trim();

        const existingNodes = await tx.product_line_api_nodes.findMany({
            where: { product_line_id: id, tenant_id: lineTenantId },
            select: { id: true }
        });
        const existingNodeIds = existingNodes.map((row) => row.id);
        if (existingNodeIds.length > 0) {
            await tx.product_line_api_requests.deleteMany({
                where: {
                    node_id: { in: existingNodeIds },
                    tenant_id: lineTenantId
                }
            });
        }
        await tx.product_line_api_nodes.deleteMany({
            where: { product_line_id: id, tenant_id: lineTenantId }
        });

        const nodesById = new Map(normalized.nodes.map((node) => [node.id, node]));
        const depthCache = new Map();
        const getDepth = (nodeId) => {
            if (depthCache.has(nodeId)) return depthCache.get(nodeId);
            const node = nodesById.get(nodeId);
            if (!node) return 0;
            if (!node.parent_id) {
                depthCache.set(nodeId, 0);
                return 0;
            }
            const depth = getDepth(node.parent_id) + 1;
            depthCache.set(nodeId, depth);
            return depth;
        };
        const sortedNodes = [...normalized.nodes].sort((a, b) => {
            const depthDiff = getDepth(a.id) - getDepth(b.id);
            if (depthDiff !== 0) return depthDiff;
            return a.sort_order - b.sort_order;
        });

        for (const node of sortedNodes) {
            await tx.product_line_api_nodes.create({
                data: {
                    ...prismaTenantData(lineTenantId),
                    id: node.id,
                    product_line_id: id,
                    parent_id: node.parent_id,
                    node_type: node.node_type,
                    name: node.name,
                    sort_order: node.sort_order,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });
        }

        if (normalized.requests.length > 0) {
            await tx.product_line_api_requests.createMany({
                data: normalized.requests.map((request) => ({
                    ...prismaTenantData(lineTenantId),
                    ...request,
                    created_at: new Date(),
                    updated_at: new Date()
                }))
            });
        }

        const touched = await tx.product_lines.updateMany({
            where: { id, tenant_id: lineTenantId },
            data: { updated_at: new Date() }
        });
        if (touched.count === 0) throw makeHttpError('Product line not found', 404);

        const nodesRows = await tx.product_line_api_nodes.findMany({
            where: { product_line_id: id, tenant_id: lineTenantId },
            orderBy: [
                { sort_order: 'asc' },
                { created_at: 'asc' }
            ]
        });
        const requestNodeIds = nodesRows.filter((row) => row.node_type === 'request').map((row) => row.id);
        const requestRows = requestNodeIds.length > 0
            ? await tx.product_line_api_requests.findMany({
                where: { node_id: { in: requestNodeIds }, tenant_id: lineTenantId }
            })
            : [];
        return buildApiListSnapshot(id, nodesRows, requestRows);
    });
};

const getCapturedRequestMergeKey = (request) => {
    const protocol = String(request?.protocol || '').toLowerCase();
    const method = String(request?.http_method || request?.httpMethod || '').toUpperCase();
    const requestUrl = String(request?.request_url || request?.requestUrl || '').trim();
    if (protocol === 'http') {
        return `${protocol}|${method || 'GET'}|${requestUrl}`;
    }
    return `${protocol}|${requestUrl}`;
};

export const dispatchProductLineApiRecordStart = async ({
    productLineId,
    tenantId,
    userId,
    clientRequestId,
    sourceIdentity
} = {}) => {
    const resolvedProductLineId = String(productLineId || '').trim();
    if (!resolvedProductLineId) throw makeHttpError('productLineId is required.');
    const actorId = toNullableInt(userId);
    if (!actorId) throw makeHttpError('userId is required.');
    const line = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tenantId, resolvedProductLineId),
        select: { id: true, name: true, website: true }
    });
    if (!line) throw makeHttpError('Product line not found', 404);

    const website = String(line.website || '').trim();
    if (!website) {
        throw makeHttpError('Product line website is required before recording APIs.');
    }

    const safeClientRequestId = normalizeRelayClientRequestId(clientRequestId, 'product-line-api-record');
    const safeSourceIdentity = String(
        sourceIdentity || `product-line-api:${line.id}`
    ).trim().slice(0, 64);
    const sourceFlags = safeSourceIdentity
        ? ` --source-type product_line_api --source-identity ${quoteCliArg(safeSourceIdentity)}`
        : '';
    const goal = `Start from ${website} and monitor/collect product API requests while browsing related product pages.`;
    const command = `dsphere browser-extension record start --goal ${quoteCliArg(goal)} --relay-client-request-id ${quoteCliArg(safeClientRequestId)} --auto-open-sidepanel${sourceFlags}`;
    const relayJob = await webCliRelayService.enqueueRunnerWebCliRelayJob({
        userId: String(actorId),
        message: command,
        clientRequestId: safeClientRequestId
    });

    return {
        ok: true,
        command,
        relayJob: toRelayJobPayload(relayJob),
        productLine: {
            id: line.id,
            name: line.name || '',
            website
        }
    };
};

export const getProductLineApiRecordStatus = async ({ userId, clientRequestId } = {}) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw makeHttpError('userId is required.');
    const resolvedClientRequestId = String(clientRequestId || '').trim();
    if (!resolvedClientRequestId) throw makeHttpError('clientRequestId is required.');
    const relayJob = await webCliRelayService.getRunnerWebCliRelayJobForUser({
        userId: String(actorId),
        clientRequestId: resolvedClientRequestId
    });
    return {
        ok: true,
        relayJob: relayJob ? toRelayJobPayload(relayJob) : null
    };
};

export const mergeCapturedProductLineApiRequests = async (
    productLineId,
    capturedRequests = [],
    metadata = {},
    tenantId = null
) => {
    const tid = requireTenantId(tenantId, 'mergeCapturedProductLineApiRequests');
    const resolvedProductLineId = String(productLineId || '').trim();
    if (!resolvedProductLineId) throw makeHttpError('productLineId is required.');
    const safeClientRequestId = String(metadata?.clientRequestId || '').trim().slice(0, 64);
    const actorId = toNullableInt(metadata?.userId);
    if (safeClientRequestId) {
        if (!actorId) throw makeHttpError('userId is required when clientRequestId is provided.');
        const relayJob = await webCliRelayService.getRunnerWebCliRelayJobForUser({
            userId: String(actorId),
            clientRequestId: safeClientRequestId
        });
        if (!relayJob) {
            throw makeHttpError('Relay job not found for clientRequestId.');
        }
    }
    const normalizedCapturedRequests = Array.isArray(capturedRequests)
        ? capturedRequests.map((item, idx) => normalizeCapturedApiRecord(item, idx))
        : [];
    if (normalizedCapturedRequests.length === 0) {
        throw makeHttpError('capturedRequests must be a non-empty array.');
    }

    return prisma.$transaction(async (tx) => {
        const line = await tx.product_lines.findFirst({
            where: productLineTenantWhere(tid, resolvedProductLineId),
            select: { id: true, tenant_id: true }
        });
        if (!line) throw makeHttpError('Product line not found', 404);
        const lineTenantId = String(line.tenant_id || '').trim();

        let nodesRows = await tx.product_line_api_nodes.findMany({
            where: { product_line_id: resolvedProductLineId, tenant_id: lineTenantId },
            orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }]
        });

        let autoCollection = nodesRows.find((node) => !node.parent_id && node.node_type === 'collection' && node.name === API_AUTO_COLLECTION_NAME);
        if (!autoCollection) {
            const rootSortOrder = nodesRows.filter((node) => !node.parent_id).reduce((max, node) => Math.max(max, Number(node.sort_order || 0)), -1) + 1;
            autoCollection = await tx.product_line_api_nodes.create({
                data: {
                    ...prismaTenantData(lineTenantId),
                    id: uuidv4(),
                    product_line_id: resolvedProductLineId,
                    parent_id: null,
                    node_type: 'collection',
                    name: API_AUTO_COLLECTION_NAME,
                    sort_order: rootSortOrder,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });
            nodesRows = [...nodesRows, autoCollection];
        }

        const requestNodeIds = nodesRows.filter((node) => node.node_type === 'request').map((node) => node.id);
        const requestRows = requestNodeIds.length > 0
            ? await tx.product_line_api_requests.findMany({
                where: { node_id: { in: requestNodeIds }, tenant_id: lineTenantId }
            })
            : [];

        const existingByMergeKey = new Map();
        requestRows.forEach((requestRow) => {
            existingByMergeKey.set(getCapturedRequestMergeKey(requestRow), requestRow);
        });
        const existingNodeById = new Map(nodesRows.map((node) => [String(node.id), node]));

        let nextRequestSortOrder = nodesRows
            .filter((node) => node.parent_id === autoCollection.id)
            .reduce((max, node) => Math.max(max, Number(node.sort_order || 0)), -1) + 1;

        for (const captured of normalizedCapturedRequests) {
            const mergeKey = getCapturedRequestMergeKey({
                protocol: captured.protocol,
                http_method: captured.httpMethod,
                request_url: captured.requestUrl
            });
            const existingRequest = existingByMergeKey.get(mergeKey);
            if (existingRequest) {
                const existingSourceUrls = Array.isArray(existingRequest.source_page_urls)
                    ? existingRequest.source_page_urls.map((item) => String(item))
                    : [];
                const mergedSourceUrls = Array.from(new Set([...existingSourceUrls, ...captured.sourcePageUrls]));
                const mergedQueryParams = mergeSchemaRows(existingRequest.query_params, captured.queryParams);
                const mergedHeaders = mergeSchemaRows(existingRequest.request_headers, captured.headers);
                const mergedHttpBody = mergeSchemaHttpBody(existingRequest.http_body, captured.httpBody);
                const sourceChanged = JSON.stringify(mergedSourceUrls) !== JSON.stringify(existingSourceUrls);
                const queryChanged = JSON.stringify(mergedQueryParams) !== JSON.stringify(existingRequest.query_params || []);
                const headersChanged = JSON.stringify(mergedHeaders) !== JSON.stringify(existingRequest.request_headers || []);
                const bodyChanged = JSON.stringify(mergedHttpBody || null) !== JSON.stringify(existingRequest.http_body || null);
                if (sourceChanged || queryChanged || headersChanged || bodyChanged) {
                    await tx.product_line_api_requests.updateMany({
                        where: { node_id: existingRequest.node_id, tenant_id: lineTenantId },
                        data: {
                            source_page_urls: mergedSourceUrls,
                            query_params: mergedQueryParams,
                            request_headers: mergedHeaders,
                            http_body: mergedHttpBody,
                            updated_at: new Date()
                        }
                    });
                }
                const existingNode = existingNodeById.get(String(existingRequest.node_id));
                const nextNodeName = formatCapturedRequestNodeName(captured.requestUrl);
                if (existingNode && existingNode.name !== nextNodeName) {
                    await tx.product_line_api_nodes.updateMany({
                        where: { id: existingNode.id, tenant_id: lineTenantId },
                        data: {
                            name: nextNodeName,
                            updated_at: new Date()
                        }
                    });
                    existingNodeById.set(String(existingNode.id), { ...existingNode, name: nextNodeName });
                }
                continue;
            }

            const nodeId = uuidv4();
            await tx.product_line_api_nodes.create({
                data: {
                    ...prismaTenantData(lineTenantId),
                    id: nodeId,
                    product_line_id: resolvedProductLineId,
                    parent_id: autoCollection.id,
                    node_type: 'request',
                    name: formatCapturedRequestNodeName(captured.requestUrl),
                    sort_order: nextRequestSortOrder,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });
            nextRequestSortOrder += 1;

            const createdRequest = await tx.product_line_api_requests.create({
                data: {
                    ...prismaTenantData(lineTenantId),
                    node_id: nodeId,
                    protocol: captured.protocol,
                    http_method: captured.httpMethod,
                    request_url: captured.requestUrl,
                    source_page_urls: captured.sourcePageUrls,
                    description: null,
                    query_params: captured.queryParams || [],
                    request_headers: captured.headers || [],
                    http_body: captured.protocol === 'http' ? (captured.httpBody || { raw: '', format: 'json' }) : null,
                    ws_connect_payload: null,
                    ws_message_template: null,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });
            existingByMergeKey.set(mergeKey, createdRequest);
        }

        const touched = await tx.product_lines.updateMany({
            where: { id: resolvedProductLineId, tenant_id: lineTenantId },
            data: { updated_at: new Date() }
        });
        if (touched.count === 0) throw makeHttpError('Product line not found', 404);

        const nextNodesRows = await tx.product_line_api_nodes.findMany({
            where: { product_line_id: resolvedProductLineId, tenant_id: lineTenantId },
            orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }]
        });
        const nextRequestNodeIds = nextNodesRows.filter((row) => row.node_type === 'request').map((row) => row.id);
        const nextRequestRows = nextRequestNodeIds.length > 0
            ? await tx.product_line_api_requests.findMany({
                where: { node_id: { in: nextRequestNodeIds }, tenant_id: lineTenantId }
            })
            : [];
        return buildApiListSnapshot(resolvedProductLineId, nextNodesRows, nextRequestRows);
    });
};

const SSH_GIT_REPO_REGEX = /^[^\s@]+@[^:\s]+:[^\s]+\.git$/;
const normalizeAndValidateGitRepo = (value) => {
    const normalized = String(value ?? '').trim();
    if (!normalized) return null;
    if (!SSH_GIT_REPO_REGEX.test(normalized)) {
        throw makeHttpError('git_repo must use SSH format, e.g. dsphere@github.com:dsphere/internal.git');
    }
    return normalized;
};

const normalizeAndValidateGitRepoList = (value) => {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) {
        throw makeHttpError('git_repos must be an array.');
    }
    return value.map((item, index) => {
        if (!item || typeof item !== 'object') {
            throw makeHttpError(`git_repos[${index}] must be an object.`);
        }
        const repo = normalizeAndValidateGitRepo(item.git_repo);
        if (!repo) {
            throw makeHttpError(`git_repos[${index}].git_repo is required.`);
        }
        const description = String(item.description ?? '').trim();
        return {
            git_repo: repo,
            description: description || null,
            sort_order: index
        };
    });
};

export const createProductLine = async (data, userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'createProductLine');
    const { name, git_repo, source_project_name, git_repos, ai_coding_property, description, logo_url, website } = data;
    const normalizedGitRepoList = normalizeAndValidateGitRepoList(git_repos);
    const normalizedLegacyGitRepo = normalizeAndValidateGitRepo(git_repo ?? source_project_name);
    const effectiveGitRepoList = normalizedGitRepoList ?? (
        normalizedLegacyGitRepo
            ? [{ git_repo: normalizedLegacyGitRepo, description: null, sort_order: 0 }]
            : []
    );
    const normalizedGitRepo = effectiveGitRepoList[0]?.git_repo || null;
    const id = uuidv4();

    const result = await prisma.$transaction(async (tx) => {
        const productLine = await tx.product_lines.create({
            data: {
                ...prismaTenantData(tid),
                id,
                name,
                git_repo: normalizedGitRepo,
                ai_coding_property: ai_coding_property ?? null,
                description,
                logo_url,
                website,
                created_at: new Date(),
                updated_at: new Date()
            }
        });

        if (effectiveGitRepoList.length > 0) {
            await tx.product_line_git_repos.createMany({
                data: effectiveGitRepoList.map((repo) => ({
                    ...prismaTenantData(tid),
                    product_line_id: id,
                    git_repo: repo.git_repo,
                    description: repo.description,
                    sort_order: repo.sort_order
                }))
            });
        }

        const projectId = uuidv4();
        const safeCreatedBy = userId ? parseInt(userId) : null;
        await tx.rd_projects.create({
            data: {
                ...prismaTenantData(tid),
                id: projectId,
                name,
                description: description || null,
                status: 'Planning',
                priority: 'Medium',
                product_line_id: id,
                members: JSON.stringify([]),
                customer_ids: JSON.stringify([]),
                tags: JSON.stringify([]),
                progress: 0,
                created_by: isNaN(safeCreatedBy) ? null : safeCreatedBy,
                created_at: new Date(),
                updated_at: new Date()
            }
        });

        return productLine.id;
    });

    return getProductLineById(result, tid);
};

export const updateProductLine = async (id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateProductLine');
    const existing = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: { id: true }
    });
    if (!existing) throw makeHttpError('Product line not found', 404);

    const { name, git_repo, source_project_name, git_repos, ai_coding_property, description, logo_url, website } = data;
    const normalizedGitRepoList = normalizeAndValidateGitRepoList(git_repos);
    const updateData = {
        description,
        logo_url,
        website,
        updated_at: new Date()
    };
    if (name !== undefined) updateData.name = name;
    if (normalizedGitRepoList !== undefined) {
        updateData.git_repo = normalizedGitRepoList[0]?.git_repo || null;
    } else if (git_repo !== undefined || source_project_name !== undefined) {
        updateData.git_repo = normalizeAndValidateGitRepo(git_repo ?? source_project_name);
    }
    if (ai_coding_property !== undefined) updateData.ai_coding_property = ai_coding_property;

    if (normalizedGitRepoList !== undefined) {
        await prisma.$transaction(async (tx) => {
            const touched = await tx.product_lines.updateMany({
                where: { id, tenant_id: tid },
                data: updateData
            });
            if (touched.count === 0) throw makeHttpError('Product line not found', 404);
            await tx.product_line_git_repos.deleteMany({
                where: { product_line_id: id, tenant_id: tid }
            });
            if (normalizedGitRepoList.length > 0) {
                await tx.product_line_git_repos.createMany({
                    data: normalizedGitRepoList.map((repo) => ({
                        ...prismaTenantData(tid),
                        product_line_id: id,
                        git_repo: repo.git_repo,
                        description: repo.description,
                        sort_order: repo.sort_order
                    }))
                });
            }
        });
        return getProductLineById(id, tid);
    }

    const touched = await prisma.product_lines.updateMany({
        where: { id, tenant_id: tid },
        data: updateData
    });
    if (touched.count === 0) throw makeHttpError('Product line not found', 404);
    return getProductLineById(id, tid);
};

export const updateProductLineAiCodingProperty = async (id, aiCodingProperty, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateProductLineAiCodingProperty');
    const existing = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: { ai_coding_property: true }
    });
    if (!existing) throw makeHttpError('Product line not found', 404);
    const existingProperty = existing?.ai_coding_property && typeof existing.ai_coding_property === 'object'
        ? existing.ai_coding_property
        : {};
    const nextValue = aiCodingProperty && typeof aiCodingProperty === 'object'
        ? aiCodingProperty
        : null;
    const mergedProperty = nextValue
        ? {
            ...existingProperty,
            ...nextValue,
            rules: Array.isArray(nextValue.rules)
                ? nextValue.rules
                : (Array.isArray(existingProperty.rules) ? existingProperty.rules : []),
            generatedRules: Array.isArray(nextValue.generatedRules)
                ? nextValue.generatedRules
                : (Array.isArray(existingProperty.generatedRules) ? existingProperty.generatedRules : [])
        }
        : null;
    const touched = await prisma.product_lines.updateMany({
        where: { id, tenant_id: tid },
        data: {
            ai_coding_property: mergedProperty,
            updated_at: new Date()
        }
    });
    if (touched.count === 0) throw makeHttpError('Product line not found', 404);
    return getProductLineById(id, tid);
};

export const deleteProductLine = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'deleteProductLine');
    const existing = await prisma.product_lines.findFirst({
        where: productLineTenantWhere(tid, id),
        select: { id: true }
    });
    if (!existing) throw makeHttpError('Product line not found', 404);
    const deleted = await prisma.product_lines.deleteMany({
        where: { id, tenant_id: tid }
    });
    if (deleted.count === 0) throw makeHttpError('Product line not found', 404);
    return { id };
};

// --- Attachments ---

export const uploadAttachment = async (roadmapId, file, userId, userName, tenantId = null) => {
    await assertRoadmapAccessible(roadmapId, tenantId);
    await throwIfStorageQuotaExceeded(tenantId, file.buffer?.length || 0);
    console.log('[uploadAttachment] Starting upload for roadmap:', roadmapId);
    console.log('[uploadAttachment] File:', file.originalname, 'Size:', file.size);

    const { uploadToOSS } = await import('../../utils/ossClient.js');

    // Upload file to OSS (multer provides buffer and originalname)
    const { url: _url, path } = await uploadToOSS(file.buffer, file.originalname, 'roadmap-attachments', tenantId);
    console.log('[uploadAttachment] OSS upload successful. Path:', path);

    // Determine file type
    const ext = file.originalname.split('.').pop().toLowerCase();
    let fileType = null;
    if (['pdf'].includes(ext)) fileType = 'pdf';
    else if (['doc', 'docx'].includes(ext)) fileType = 'doc';
    else if (['xls', 'xlsx'].includes(ext)) fileType = 'xls';
    else if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(ext)) fileType = 'img';

    console.log('[uploadAttachment] Creating database record...');
    // Create attachment record
    const attachment = await prisma.roadmap_attachments.create({
        data: {
            id: uuidv4(),
            roadmap_id: roadmapId,
            file_name: file.originalname,
            file_path: path,
            file_size: file.size,
            file_type: fileType,
            uploaded_by: userId,
            uploaded_by_name: userName,
            created_at: new Date()
        }
    });

    console.log('[uploadAttachment] Database record created. ID:', attachment.id);

    return {
        id: attachment.id,
        roadmapId: attachment.roadmap_id,
        fileName: attachment.file_name,
        filePath: attachment.file_path,
        fileSize: attachment.file_size,
        fileType: attachment.file_type,
        uploadedBy: attachment.uploaded_by,
        uploadedByName: attachment.uploaded_by_name,
        createdAt: attachment.created_at
    };
};

export const deleteAttachment = async (attachmentId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'deleteAttachment');
    const attachment = await prisma.roadmap_attachments.findFirst({
        where: { id: attachmentId }
    });

    if (!attachment) {
        throw new Error('Attachment not found');
    }
    if (attachment.roadmap_id) {
        await assertRoadmapAccessible(attachment.roadmap_id, tid);
    }

    // Delete from OSS (optional, can fail silently)
    try {
        const { getOSSClientForTenant } = await import('../../utils/ossClient.js');
        const client = await getOSSClientForTenant(tenantId);
        if (client && attachment.file_path) {
            await client.delete(attachment.file_path);
        }
    } catch (error) {
        console.error('Failed to delete file from OSS:', error.message);
        // Continue with database deletion even if OSS deletion fails
    }

    // Delete from database
    await prisma.roadmap_attachments.delete({
        where: { id: attachmentId }
    });
};
