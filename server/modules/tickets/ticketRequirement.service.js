import prisma from '../../utils/prisma.js';
import { v4 as uuidv4 } from 'uuid';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const assertTicketInTenant = async (ticketId, tenantId) => {
    const tid = requireTenantId(tenantId);
    const rows = await prisma.$queryRawUnsafe(
        'SELECT id FROM tickets WHERE id = ? AND tenant_id = ? LIMIT 1',
        Number(ticketId),
        tid
    );
    if (!rows || rows.length === 0) {
        const err = new Error('Ticket not found');
        err.statusCode = 404;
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

const ensureStringArray = (value) => ensureArray(value).map((item) => String(item));

const parseIntOrNull = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};

const mapRequirement = (req) => ({
    id: req.id,
    ticketId: req.ticket_id.toString(),
    title: req.title,
    description: req.description,
    priority: req.priority,
    status: req.status,
    customerIds: ensureArray(req.customer_ids),
    expectedDeliveryDate: req.expected_delivery_date,
    productLineIds: ensureArray(req.product_line_ids),
    productRequirementIds: ensureStringArray(req.product_requirement_ids),
    createdBy: req.created_by ? req.created_by.toString() : null,
    createdByName: req.created_by_name,
    createdAt: req.created_at,
    updatedAt: req.updated_at
});

export const getTicketRequirements = async (ticketId, tenantId = null) => {
    await assertTicketInTenant(ticketId, tenantId);
    const requirements = await prisma.ticket_requirements.findMany({
        where: { ticket_id: parseInt(ticketId), tenant_id: tenantId },
        orderBy: { created_at: 'desc' }
    });

    return requirements.map(mapRequirement);
};

export const createTicketRequirement = async (userId, userName, data, tenantId = null) => {
    await assertTicketInTenant(data.ticketId, tenantId);
    const tid = requireTenantId(tenantId);
    const {
        ticketId,
        title,
        description,
        priority = 'Medium',
        status = 'Pending',
        customerIds,
        expectedDeliveryDate,
        productLineIds,
        productRequirementIds
    } = data;

    const requirement = await prisma.$transaction(async (tx) => {
        const created = await tx.ticket_requirements.create({
            data: {
                id: uuidv4(),
                tenant_id: tid,
                ticket_id: parseInt(ticketId),
                title,
                description,
                priority,
                status,
                customer_ids: customerIds || null,
                expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                product_line_ids: productLineIds || null,
                product_requirement_ids: productRequirementIds || null,
                created_by: parseIntOrNull(userId),
                created_by_name: userName,
            }
        });

        const createdProductRequirement = await tx.product_requirements.create({
            data: {
                id: uuidv4(),
                tenant_id: tenantId,
                title,
                description: description || '',
                priority: priority || 'Medium',
                status: normalizeRequirementStatus(status || 'Pending'),
                source: 'Ticket',
                expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                project_ids: null,
                ticket_ids: JSON.stringify([String(ticketId)]),
                customer_ids: customerIds && ensureArray(customerIds).length > 0 ? JSON.stringify(ensureArray(customerIds)) : null,
                product_line_ids: productLineIds && ensureArray(productLineIds).length > 0 ? JSON.stringify(ensureArray(productLineIds)) : null,
                created_by: parseIntOrNull(userId),
                updated_by: parseIntOrNull(userId),
                created_at: new Date(),
                updated_at: new Date()
            }
        });

        const existingProductRequirementIds = ensureArray(created.product_requirement_ids);
        const mergedProductRequirementIds = Array.from(new Set([
            ...existingProductRequirementIds.map(String),
            createdProductRequirement.id
        ]));

        return tx.ticket_requirements.update({
            where: { id: created.id, tenant_id: tid },
            data: {
                product_requirement_ids: mergedProductRequirementIds,
                updated_at: new Date()
            }
        });
    });

    return mapRequirement(requirement);
};

export const updateTicketRequirement = async (id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const existing = await prisma.ticket_requirements.findUnique({ where: { id, tenant_id: tid } });
    if (!existing) throw new Error('Ticket requirement not found');
    await assertTicketInTenant(existing.ticket_id, tenantId);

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

    const requirement = await prisma.ticket_requirements.update({
        where: { id, tenant_id: tid },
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

export const deleteTicketRequirement = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const existing = await prisma.ticket_requirements.findUnique({ where: { id, tenant_id: tid } });
    if (!existing) throw new Error('Ticket requirement not found');
    await assertTicketInTenant(existing.ticket_id, tenantId);

    await prisma.ticket_requirements.delete({ where: { id, tenant_id: tid } });
    return { success: true };
};
