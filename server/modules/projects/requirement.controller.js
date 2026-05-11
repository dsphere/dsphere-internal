import prisma from '../../utils/prisma.js';
import { v4 as uuidv4 } from 'uuid';
import {
    createProjectEventEntry,
    getRequestActor,
    escapeHtml,
    truncateText
} from './projectEvent.helper.js';
import {
    guardProjectRequirementById,
    guardProjectRequirementInProject,
    requireSalesProjectAccessOr404,
} from './projectAccess.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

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

// Get all requirements for a project
export const getProjectRequirements = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!req.auth?.userId && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const _userId = req.headers['x-user-id'];

        const requirements = await prisma.project_requirements.findMany({
            where: { project_id: parseInt(projectId), tenant_id: tenantId },
            orderBy: { created_at: 'desc' }
        });

        // Format the response
        const formatted = requirements.map(req => {
            // Helper function to safely parse JSON (handles double-encoding and pre-parsed values)
            const safeJsonParse = (jsonString, fieldName) => {
                if (!jsonString) return [];

                // If it's already an object/array, return it directly (Prisma auto-parsed it)
                if (typeof jsonString === 'object') {
                    return jsonString;
                }

                try {
                    let parsed = JSON.parse(jsonString);
                    // If the result is still a string, parse again (double-encoded)
                    if (typeof parsed === 'string') {
                        parsed = JSON.parse(parsed);
                    }
                    return parsed;
                } catch (error) {
                    console.error(`Failed to parse ${fieldName} for requirement ${req.id}:`, error.message);
                    return [];
                }
            };

            return {
                id: req.id,
                projectId: req.project_id,
                title: req.title,
                description: req.description,
                priority: req.priority,
                status: req.status,
                customerIds: safeJsonParse(req.customer_ids, 'customer_ids'),
                expectedDeliveryDate: req.expected_delivery_date ? req.expected_delivery_date.toISOString().split('T')[0] : null,
                productLineIds: safeJsonParse(req.product_line_ids, 'product_line_ids'),
                productRequirementIds: safeJsonParse(req.product_requirement_ids, 'product_requirement_ids'),
                createdBy: req.created_by,
                createdByName: req.created_by_name,
                createdAt: req.created_at,
                updatedAt: req.updated_at
            };
        });

        res.json(formatted);
    } catch (error) {
        console.error('Error fetching project requirements:', error);
        res.status(500).json({ error: 'Failed to fetch requirements' });
    }
};

// Create a new requirement
export const createProjectRequirement = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const userIdHeader = req.headers['x-user-id'];
        const userId = userIdHeader ? parseInt(userIdHeader, 10) : null;
        const { title, description, priority, status, customerIds, expectedDeliveryDate, productLineIds, productRequirementIds } = req.body;

        if (!title) {
            return res.status(400).json({ error: 'title is required' });
        }

        // Get user name
        const user = userId
            ? await prisma.users.findUnique({
                  where: { id: userId },
                  select: { name: true }
              })
            : null;

        const requirement = await prisma.$transaction(async (tx) => {
            const createdProjectRequirement = await tx.project_requirements.create({
                data: {
                    project_id: parseInt(projectId),
                    tenant_id: tenantId,
                    title,
                    description: description || '',
                    priority: priority || 'Medium',
                    status: status || 'Pending',
                    customer_ids: customerIds && customerIds.length > 0 ? JSON.stringify(customerIds) : null,
                    expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                    product_line_ids: productLineIds && productLineIds.length > 0 ? JSON.stringify(productLineIds) : null,
                    product_requirement_ids: productRequirementIds && productRequirementIds.length > 0 ? JSON.stringify(productRequirementIds) : null,
                    created_by: userId ?? null,
                    created_by_name: user?.name || 'Unknown'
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
                    source: 'Sales Project',
                    expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                    project_requirement_id: createdProjectRequirement.id,
                    project_ids: JSON.stringify([String(projectId)]),
                    ticket_ids: null,
                    customer_ids: customerIds && ensureArray(customerIds).length > 0 ? JSON.stringify(ensureArray(customerIds)) : null,
                    product_line_ids: productLineIds && ensureArray(productLineIds).length > 0 ? JSON.stringify(ensureArray(productLineIds)) : null,
                    created_by: userId ?? null,
                    updated_by: userId ?? null,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });

            const existingProductRequirementIds = ensureArray(createdProjectRequirement.product_requirement_ids);
            const mergedProductRequirementIds = Array.from(new Set([
                ...existingProductRequirementIds.map(String),
                createdProductRequirement.id
            ]));

            return tx.project_requirements.update({
                where: { id: createdProjectRequirement.id, tenant_id: tenantId },
                data: {
                    product_requirement_ids: mergedProductRequirementIds,
                    updated_at: new Date()
                }
            });
        });

        try {
            const actor = getRequestActor(req);
            const summary = [
                '<strong>Requirement Created</strong>',
                `<strong>Title:</strong> ${escapeHtml(requirement.title || '-')}`,
                `<strong>Priority:</strong> ${escapeHtml(requirement.priority || '-')}`,
                `<strong>Status:</strong> ${escapeHtml(requirement.status || '-')}`,
                `<strong>Expected Delivery:</strong> ${requirement.expected_delivery_date ? requirement.expected_delivery_date.toISOString().split('T')[0] : '-'}`,
                `<strong>Customer Links:</strong> ${(customerIds || []).length}`,
                `<strong>Product Lines:</strong> ${(productLineIds || []).length}`,
                `<strong>Description:</strong> ${escapeHtml(truncateText(requirement.description || ''))}`
            ].join('<br/>');
            await createProjectEventEntry(projectId, {
                type: 'Requirement',
                description: summary,
                actor
            }, tenantId);
        } catch (eventError) {
            console.error('Failed to create project event for requirement create:', eventError);
        }

        // Helper function to safely parse JSON (handles double-encoding)
        const safeJsonParse = (jsonString) => {
            if (!jsonString) return [];
            try {
                let parsed = JSON.parse(jsonString);
                // If the result is still a string, parse again (double-encoded)
                if (typeof parsed === 'string') {
                    parsed = JSON.parse(parsed);
                }
                return parsed;
            } catch {
                return [];
            }
        };

        res.json({
            id: requirement.id,
            projectId: requirement.project_id,
            title: requirement.title,
            description: requirement.description,
            priority: requirement.priority,
            status: requirement.status,
            customerIds: safeJsonParse(requirement.customer_ids),
            expectedDeliveryDate: requirement.expected_delivery_date ? requirement.expected_delivery_date.toISOString().split('T')[0] : null,
            productLineIds: safeJsonParse(requirement.product_line_ids),
            productRequirementIds: safeJsonParse(requirement.product_requirement_ids),
            createdBy: requirement.created_by,
            createdByName: requirement.created_by_name,
            createdAt: requirement.created_at,
            updatedAt: requirement.updated_at
        });
    } catch (error) {
        console.error('Error creating requirement:', error);
        res.status(500).json({ error: 'Failed to create requirement' });
    }
};

// Update a requirement
export const updateProjectRequirement = async (req, res) => {
    try {
        const { projectId, id } = req.params;
        if (!(await guardProjectRequirementInProject(req, res, projectId, id))) return;
        const tenantId = tenantIdFromReq(req);
        const { title, description, priority, status, customerIds, expectedDeliveryDate, productLineIds, productRequirementIds } = req.body;

        const requirement = await prisma.project_requirements.update({
            where: { id, tenant_id: tenantId },
            data: {
                title,
                description,
                priority,
                status,
                customer_ids: customerIds && customerIds.length > 0 ? JSON.stringify(customerIds) : null,
                expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                product_line_ids: productLineIds && productLineIds.length > 0 ? JSON.stringify(productLineIds) : null,
                product_requirement_ids: productRequirementIds && productRequirementIds.length > 0 ? JSON.stringify(productRequirementIds) : null,
                updated_at: new Date()
            }
        });

        try {
            const actor = getRequestActor(req);
            const summary = [
                '<strong>Requirement Updated</strong>',
                `<strong>Title:</strong> ${escapeHtml(requirement.title || '-')}`,
                `<strong>Priority:</strong> ${escapeHtml(requirement.priority || '-')}`,
                `<strong>Status:</strong> ${escapeHtml(requirement.status || '-')}`,
                `<strong>Expected Delivery:</strong> ${requirement.expected_delivery_date ? requirement.expected_delivery_date.toISOString().split('T')[0] : '-'}`,
                `<strong>Customer Links:</strong> ${(customerIds || []).length}`,
                `<strong>Product Lines:</strong> ${(productLineIds || []).length}`,
                `<strong>Description:</strong> ${escapeHtml(truncateText(requirement.description || ''))}`
            ].join('<br/>');
            await createProjectEventEntry(projectId, {
                type: 'Requirement',
                description: summary,
                actor
            }, tenantId);
        } catch (eventError) {
            console.error('Failed to create project event for requirement update:', eventError);
        }

        // Helper function to safely parse JSON (handles double-encoding)
        const safeJsonParse = (jsonString) => {
            if (!jsonString) return [];
            try {
                let parsed = JSON.parse(jsonString);
                // If the result is still a string, parse again (double-encoded)
                if (typeof parsed === 'string') {
                    parsed = JSON.parse(parsed);
                }
                return parsed;
            } catch {
                return [];
            }
        };

        res.json({
            id: requirement.id,
            projectId: requirement.project_id,
            title: requirement.title,
            description: requirement.description,
            priority: requirement.priority,
            status: requirement.status,
            customerIds: safeJsonParse(requirement.customer_ids),
            expectedDeliveryDate: requirement.expected_delivery_date ? requirement.expected_delivery_date.toISOString().split('T')[0] : null,
            productLineIds: safeJsonParse(requirement.product_line_ids),
            productRequirementIds: safeJsonParse(requirement.product_requirement_ids),
            createdBy: requirement.created_by,
            createdByName: requirement.created_by_name,
            createdAt: requirement.created_at,
            updatedAt: requirement.updated_at
        });
    } catch (error) {
        console.error('Error updating requirement:', error);
        res.status(500).json({ error: 'Failed to update requirement' });
    }
};

// Delete a requirement
export const deleteProjectRequirement = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardProjectRequirementById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);

        await prisma.project_requirements.delete({
            where: { id, tenant_id: tenantId }
        });

        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting requirement:', error);
        res.status(500).json({ error: 'Failed to delete requirement' });
    }
};
