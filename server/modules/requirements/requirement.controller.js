import requirementService from './requirement.service.js';

/**
 * Requirement Controller
 * REST API routes:
 *   router.get('/', getRequirements)  // req.auth, tenantId filter
 *   router.get('/customer/:customerId', getRequirements)
 *   router.get('/:id', getRequirementById)
 *   router.post('/', createRequirement)
 *   router.put('/:id', updateRequirement)
 *   router.delete('/:id', deleteRequirement)
 */

class RequirementController {
    tenantIdFromReq(req) {
        return req.auth?.tenantId || req.resolvedTenant?.id || null;
    }
    sanitizeForJson(value) {
        if (typeof value === 'bigint') return value.toString();
        if (value instanceof Date) return value.toISOString();
        if (Array.isArray(value)) return value.map((item) => this.sanitizeForJson(item));
        if (value && typeof value === 'object') {
            return Object.fromEntries(
                Object.entries(value).map(([key, item]) => [key, this.sanitizeForJson(item)])
            );
        }
        return value;
    }

    /** Safely parse JSON field from DB (may be string, already array/object, or invalid). */
    safeJsonParseField(value) {
        if (value == null) return [];
        if (typeof value === 'object' && Array.isArray(value)) return value;
        if (typeof value === 'object') return value;
        try {
            let parsed = JSON.parse(value);
            if (typeof parsed === 'string') parsed = JSON.parse(parsed);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    /**
     * Get all requirements with optional filters
     */
    async getRequirements(req, res) {
        try {
            const {
                source,
                status,
                statuses,
                priority,
                search,
                page,
                limit,
                view,
                ids,
                productLineId,
                productManagerId,
                productManagerName,
                featureNames,
                sortBy,
                sortOrder,
            } = req.query;
            const customerId = req.params.customerId || req.query.customerId;
            const serviceResult = await requirementService.getRequirements({
                source,
                status,
                statuses,
                priority,
                search,
                customerId,
                ids,
                page,
                limit,
                productLineId,
                productManagerId,
                productManagerName,
                featureNames,
                sortBy,
                sortOrder,
            }, this.tenantIdFromReq(req));
            const hasPagination = !Array.isArray(serviceResult);
            const requirements = hasPagination ? (serviceResult.data || []) : serviceResult;

            // Parse JSON fields
            const parsedRequirements = requirements.map(req => {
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
                    } catch (e) {
                        console.error(`Failed to parse ${fieldName} for requirement ${req.id}:`, e.message);
                        return [];
                    }
                };

                return this.sanitizeForJson({
                    ...req,
                    projectIds: safeJsonParse(req.project_ids, 'project_ids'),
                    ticketIds: safeJsonParse(req.ticket_ids, 'ticket_ids'),
                    customerIds: safeJsonParse(req.customer_ids, 'customer_ids'),
                    productLineIds: safeJsonParse(req.product_line_ids, 'product_line_ids'),
                    iterationIds: safeJsonParse(req.iteration_ids, 'iteration_ids'),
                    featureIds: (() => {
                        const raw = safeJsonParse(req.feature_ids, 'feature_ids');
                        return Array.isArray(raw) ? raw.map((id) => (typeof id === 'number' ? id : Number(id))).filter((n) => Number.isFinite(n)) : [];
                    })(),
                    featureNames: Array.isArray(req.feature_names) ? req.feature_names : [],
                    expectedDeliveryDate: req.expected_delivery_date,
                    productManagerId: req.product_manager_id ? String(req.product_manager_id) : null,
                    productManagerName: req.product_manager_name || null,
                    productManagerAvatarUrl: req.product_manager_avatar_url || null,
                    requirementField: req.requirement_field,
                    projectRequirementId: req.project_requirement_id,
                    prdId: req.prd_id,
                    prdName: req.prd_name,
                    cursorBranch: req.cursor_branch || null,
                    prdLink: req.prd_link || null,
                    prdStatus: req.prd_status || null,
                    createdBy: req.created_by,
                    createdByName: req.created_by_name,
                    projectId: req.project_id ? String(req.project_id) : '',
                    projectName: req.project_name,
                    updatedBy: req.updated_by,
                    createdAt: req.created_at,
                    updatedAt: req.updated_at
                });
            });

            if (String(view || '').trim().toLowerCase() === 'sales_project_detail') {
                const slimRequirements = parsedRequirements.map((req) => ({
                    id: req.id,
                    title: req.title || '',
                    priority: req.priority || 'Medium',
                    status: req.status || 'Pending',
                    source: req.source || 'Internal',
                    productLineIds: Array.isArray(req.productLineIds) ? req.productLineIds : [],
                    iterationIds: Array.isArray(req.iterationIds) ? req.iterationIds : []
                }));
                if (hasPagination) {
                    return res.json({
                        data: slimRequirements,
                        pagination: serviceResult.pagination
                    });
                }
                return res.json(slimRequirements);
            }

            if (hasPagination) {
                return res.json({
                    data: parsedRequirements,
                    pagination: serviceResult.pagination
                });
            }

            res.json(parsedRequirements);
        } catch (error) {
            console.error('Error fetching requirements:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to fetch requirements' });
        }
    }

    /**
     * Get a single requirement by ID
     */
    async getRequirementById(req, res) {
        try {
            const { id } = req.params;
            const requirement = await requirementService.getRequirementById(id, this.tenantIdFromReq(req));

            // Service already parses all JSON fields, no need to parse again
            res.json(requirement);
        } catch (error) {
            console.error('Error fetching requirement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            if (error.message === 'Requirement not found') {
                res.status(404).json({ error: 'Requirement not found' });
            } else {
                res.status(500).json({ error: 'Failed to fetch requirement' });
            }
        }
    }

    /**
     * Create a new requirement
     */
    async createRequirement(req, res) {
        try {
            const userIdHeader = req.headers['x-user-id'];
            const userId = userIdHeader ? parseInt(userIdHeader, 10) : null;
            const requirement = await requirementService.createRequirement(req.body, userId, this.tenantIdFromReq(req));

            // Parse JSON fields (DB may return string or already-parsed array/object)
            const parsed = {
                ...requirement,
                projectIds: this.safeJsonParseField(requirement.project_ids),
                ticketIds: this.safeJsonParseField(requirement.ticket_ids),
                customerIds: this.safeJsonParseField(requirement.customer_ids),
                productLineIds: this.safeJsonParseField(requirement.product_line_ids),
                iterationIds: this.safeJsonParseField(requirement.iteration_ids),
                expectedDeliveryDate: requirement.expected_delivery_date,
                productManagerId: requirement.product_manager_id ? String(requirement.product_manager_id) : null,
                requirementField: requirement.requirement_field,
                projectRequirementId: requirement.project_requirement_id,
                prdId: requirement.prd_id,
                cursorBranch: requirement.cursor_branch || null,
                prdLink: requirement.prd_link || null,
                prdStatus: requirement.prd_status || null,
                createdBy: requirement.created_by,
                updatedBy: requirement.updated_by,
                createdAt: requirement.created_at,
                updatedAt: requirement.updated_at
            };

            res.status(201).json(parsed);
        } catch (error) {
            console.error('Error creating requirement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to create requirement' });
        }
    }

    /**
     * Update an existing requirement
     */
    async updateRequirement(req, res) {
        try {
            const { id } = req.params;
            const userIdHeader = req.headers['x-user-id'];
            const userId = userIdHeader ? parseInt(userIdHeader, 10) : null;
            const requirement = await requirementService.updateRequirement(id, req.body, userId, this.tenantIdFromReq(req));

            // Parse JSON fields (DB may return string or already-parsed array/object)
            const parsed = {
                ...requirement,
                projectIds: this.safeJsonParseField(requirement.project_ids),
                ticketIds: this.safeJsonParseField(requirement.ticket_ids),
                customerIds: this.safeJsonParseField(requirement.customer_ids),
                productLineIds: this.safeJsonParseField(requirement.product_line_ids),
                iterationIds: this.safeJsonParseField(requirement.iteration_ids),
                expectedDeliveryDate: requirement.expected_delivery_date,
                productManagerId: requirement.product_manager_id ? String(requirement.product_manager_id) : null,
                requirementField: requirement.requirement_field,
                projectRequirementId: requirement.project_requirement_id,
                prdId: requirement.prd_id,
                cursorBranch: requirement.cursor_branch || null,
                prdLink: requirement.prd_link || null,
                prdStatus: requirement.prd_status || null,
                createdBy: requirement.created_by,
                updatedBy: requirement.updated_by,
                createdAt: requirement.created_at,
                updatedAt: requirement.updated_at
            };

            res.json(parsed);
        } catch (error) {
            console.error('Error updating requirement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to update requirement' });
        }
    }

    /**
     * Delete a requirement
     */
    async deleteRequirement(req, res) {
        try {
            const { id } = req.params;
            await requirementService.deleteRequirement(id, this.tenantIdFromReq(req));
            res.json({ success: true });
        } catch (error) {
            console.error('Error deleting requirement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to delete requirement' });
        }
    }
}

export default new RequirementController();
