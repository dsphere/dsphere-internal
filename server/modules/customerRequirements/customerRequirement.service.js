import prisma from '../../utils/prisma.js';
import { v4 as uuidv4 } from 'uuid';
import { createTask as createRDTask } from '../rd_projects/rdProject.service.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const parseIntOrNull = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};

const getTenantUserIds = async (tenantId) => {
    const tid = requireTenantId(tenantId);
    const users = await prisma.users.findMany({
        where: { tenant_id: tid },
        select: { id: true }
    });
    return users.map((u) => Number(u.id)).filter((n) => Number.isFinite(n));
};

const getTenantCustomerIds = async (tenantId) => {
    const tid = requireTenantId(tenantId);
    const customers = await prisma.customers.findMany({
        where: { tenant_id: tid },
        select: { id: true }
    });
    return customers.map((c) => Number(c.id)).filter((n) => Number.isFinite(n));
};

const buildCustomerRequirementTenantScope = async (tenantId, alias = 'cr') => {
    const [tenantUserIds, tenantCustomerIds] = await Promise.all([
        getTenantUserIds(tenantId),
        getTenantCustomerIds(tenantId)
    ]);
    const clauses = [];
    const params = [];
    if (tenantUserIds.length > 0) {
        clauses.push(`${alias}.created_by IN (${tenantUserIds.map(() => '?').join(', ')})`);
        params.push(...tenantUserIds);
    }
    if (tenantCustomerIds.length > 0) {
        const customerContains = tenantCustomerIds
            .map(() => `JSON_CONTAINS(COALESCE(${alias}.customer_ids, JSON_ARRAY()), ?) OR JSON_CONTAINS(COALESCE(${alias}.customer_ids, JSON_ARRAY()), ?)`)
            .join(' OR ');
        clauses.push(`(${customerContains})`);
        for (const cid of tenantCustomerIds) {
            params.push(JSON.stringify(String(cid)), JSON.stringify(cid));
        }
    }
    if (clauses.length === 0) {
        return { whereClause: '1=0', params: [], tenantUserIds, tenantCustomerIds };
    }
    return { whereClause: clauses.join(' OR '), params, tenantUserIds, tenantCustomerIds };
};

const assertCustomerRequirementInTenant = async (id, tenantId) => {
    const scope = await buildCustomerRequirementTenantScope(tenantId, 'cr');
    const rows = await prisma.$queryRawUnsafe(
        `SELECT cr.* FROM customer_requirements cr WHERE cr.id = ? AND (${scope.whereClause}) LIMIT 1`,
        id,
        ...scope.params
    );
    return rows?.[0] || null;
};

const assertCustomersInTenant = async (customerIds, tenantId) => {
    const ids = ensureArray(customerIds).map((v) => Number(v)).filter((n) => Number.isFinite(n));
    if (ids.length === 0) return;
    const tenantCustomerIds = await getTenantCustomerIds(tenantId);
    const allowed = new Set(tenantCustomerIds.map((v) => Number(v)));
    const forbidden = ids.find((id) => !allowed.has(id));
    if (forbidden) {
        const err = new Error('Customer is not accessible in this tenant');
        err.code = 'TENANT_FORBIDDEN';
        throw err;
    }
};

const normalizeRequirementStatus = (status) => {
    if (!status) return 'Pending';
    if (status === 'In Progress') return 'In_Progress';
    return status;
};

const ensureArray = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const mapRequirement = (req) => ({
    id: req.id,
    title: req.title,
    description: req.description,
    priority: req.priority,
    status: req.status,
    customerIds: ensureArray(req.customer_ids),
    expectedDeliveryDate: req.expected_delivery_date,
    productLineIds: ensureArray(req.product_line_ids),
    productRequirementIds: ensureArray(req.product_requirement_ids).map((item) => String(item)),
    createdBy: req.created_by ? req.created_by.toString() : null,
    createdByName: req.created_by_name,
    createdAt: req.created_at,
    updatedAt: req.updated_at
});

export const getAllRequirements = async (tenantId = null) => {
    const scope = await buildCustomerRequirementTenantScope(tenantId, 'cr');
    const requirements = await prisma.$queryRawUnsafe(
        `SELECT cr.* FROM customer_requirements cr WHERE (${scope.whereClause}) ORDER BY cr.created_at DESC`,
        ...scope.params
    );

    return requirements.map(mapRequirement);
};

export const getRequirementById = async (id, tenantId = null) => {
    const requirement = await assertCustomerRequirementInTenant(id, tenantId);

    return requirement ? mapRequirement(requirement) : null;
};

export const createRequirement = async (userId, userName, data, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const {
        title,
        description,
        priority = 'Medium',
        status = 'Pending',
        customerIds,
        expectedDeliveryDate,
        productLineIds,
        productRequirementIds
    } = data;
    await assertCustomersInTenant(customerIds, tid);
    const actorUserId = parseIntOrNull(userId);
    if (!actorUserId) {
        const err = new Error('Invalid user context');
        err.code = 'TENANT_FORBIDDEN';
        throw err;
    }
    const tenantUserIds = await getTenantUserIds(tid);
    if (!tenantUserIds.includes(actorUserId)) {
        const err = new Error('User is not accessible in this tenant');
        err.code = 'TENANT_FORBIDDEN';
        throw err;
    }

    const priorityMap = { 'High': 'High', 'Medium': 'Medium', 'Low': 'Low' };
    const rdTaskPriority = priorityMap[priority] || 'Medium';

    const requirement = await prisma.$transaction(async (tx) => {
        const createdCustomerRequirement = await tx.customer_requirements.create({
            data: {
                id: uuidv4(),
                title,
                description,
                priority,
                status,
                customer_ids: customerIds || null,
                expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                product_line_ids: productLineIds || null,
                product_requirement_ids: productRequirementIds || null,
                created_by: actorUserId,
                created_by_name: userName
            }
        });

        const createdProductRequirement = await tx.product_requirements.create({
            data: {
                id: uuidv4(),
                title,
                description: description || '',
                priority: priority || 'Medium',
                status: normalizeRequirementStatus(status || 'Pending'),
                source: 'Ticket',
                expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                project_ids: null,
                ticket_ids: null,
                customer_ids: customerIds && ensureArray(customerIds).length > 0 ? ensureArray(customerIds) : null,
                product_line_ids: productLineIds && ensureArray(productLineIds).length > 0 ? ensureArray(productLineIds) : null,
                created_by: actorUserId,
                updated_by: actorUserId,
                created_at: new Date(),
                updated_at: new Date()
            }
        });

        const existingProductRequirementIds = ensureArray(createdCustomerRequirement.product_requirement_ids);
        const mergedProductRequirementIds = Array.from(new Set([
            ...existingProductRequirementIds.map(String),
            createdProductRequirement.id
        ]));

        return tx.customer_requirements.update({
            where: { id: createdCustomerRequirement.id },
            data: {
                product_requirement_ids: mergedProductRequirementIds,
                updated_at: new Date()
            }
        });
    });

    // Also create an RD Task so it appears in the R&D Workspace
    const safeCustomerIds = ensureArray(customerIds).map(String).filter(Boolean);
    const firstProductLineId = ensureArray(productLineIds).map(String).filter(Boolean)[0] || null;
    try {
        await createRDTask(userId, true, userName, null, {
            projectId: '',
            title,
            description: description || '',
            status: 'New',
            priority: rdTaskPriority,
            category: 'Product Demand',
            customerIds: safeCustomerIds,
            dueDate: expectedDeliveryDate || null,
            productLineId: firstProductLineId,
        }, tid);
    } catch (err) {
        console.error('[CustomerRequirement] Failed to create linked RD task:', err);
    }

    return mapRequirement(requirement);
};

export const updateRequirement = async (id, data, tenantId = null) => {
    const existing = await assertCustomerRequirementInTenant(id, tenantId);
    if (!existing) throw new Error('Customer requirement not found');
    await assertCustomersInTenant(data.customerIds, tenantId);

    const {
        title,
        description,
        priority,
        status,
        customerIds,
        expectedDeliveryDate,
        productLineIds,
        productRequirementIds
    } = data;

    const requirement = await prisma.customer_requirements.update({
        where: { id },
        data: {
            title,
            description,
            priority,
            status,
            customer_ids: customerIds !== undefined ? customerIds : existing.customer_ids,
            expected_delivery_date: expectedDeliveryDate !== undefined
                ? (expectedDeliveryDate ? new Date(expectedDeliveryDate) : null)
                : existing.expected_delivery_date,
            product_line_ids: productLineIds !== undefined ? productLineIds : existing.product_line_ids,
            product_requirement_ids: productRequirementIds !== undefined ? productRequirementIds : existing.product_requirement_ids
        }
    });

    return mapRequirement(requirement);
};

export const deleteRequirement = async (id, tenantId = null) => {
    const existing = await assertCustomerRequirementInTenant(id, tenantId);
    if (!existing) throw new Error('Customer requirement not found');

    await prisma.customer_requirements.delete({ where: { id } });
    return { success: true };
};
