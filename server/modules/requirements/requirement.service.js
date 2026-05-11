import { v4 as uuidv4 } from 'uuid';
import prisma from '../../utils/prisma.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const buildRequirementTenantScope = async (tenantId, alias = 'pr') => {
    const tid = requireTenantId(tenantId);
    const [tenantUsers, tenantCustomers] = await Promise.all([
        prisma.$queryRawUnsafe('SELECT id FROM users WHERE tenant_id = ?', tid),
        prisma.$queryRawUnsafe('SELECT id FROM customers WHERE tenant_id = ?', tid)
    ]);
    const userIds = (tenantUsers || []).map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
    const customerIds = (tenantCustomers || []).map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
    const clauses = [];
    const params = [];

    if (userIds.length > 0) {
        const placeholders = userIds.map(() => '?').join(', ');
        clauses.push(`(${alias}.created_by IN (${placeholders}) OR ${alias}.product_manager_id IN (${placeholders}))`);
        params.push(...userIds, ...userIds);
    }

    if (customerIds.length > 0) {
        const customerContains = customerIds
            .map(() => `JSON_CONTAINS(COALESCE(${alias}.customer_ids, JSON_ARRAY()), ?) OR JSON_CONTAINS(COALESCE(${alias}.customer_ids, JSON_ARRAY()), ?)`)
            .join(' OR ');
        clauses.push(`(${customerContains})`);
        for (const cid of customerIds) {
            params.push(JSON.stringify(String(cid)), JSON.stringify(cid));
        }
    }

    if (clauses.length === 0) {
        return { sql: '1=0', params: [] };
    }
    return { sql: clauses.join(' OR '), params };
};

// Helper functions to normalize enum values for Prisma
const normalizeSource = (source) => {
    const normalized = String(source || '').trim();
    if (!normalized) return 'Internal';
    if (normalized === 'Sales_Project') return 'Sales Project';
    if (normalized.toLowerCase() === 'rdproject' || normalized.toUpperCase().startsWith('RDPROJECT-')) return 'RDProject';
    return normalized;
};

const denormalizeSource = (source) => {
    const normalized = String(source || '').trim();
    if (!normalized) return 'Internal';
    if (normalized === 'Sales_Project') return 'Sales Project';
    if (normalized.toUpperCase().startsWith('RDPROJECT-')) return 'RDProject';
    return normalized;
};

const normalizeStatus = (status) => {
    if (!status) return 'Pending';
    if (status === 'In Progress') return 'In_Progress';
    return status;
};

const denormalizeStatus = (status) => {
    if (!status) return 'Pending';
    if (status === 'In_Progress') return 'In Progress';
    return status;
};

const parseIntOrNull = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number.parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};

const parseJsonArray = (value) => {
    if (Array.isArray(value)) return value;
    if (value === null || value === undefined || value === '') return [];
    if (typeof value !== 'string') return [];
    try {
        let parsed = JSON.parse(value);
        if (typeof parsed === 'string') {
            parsed = JSON.parse(parsed);
        }
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const normalizeIdArray = (value) => Array.from(
    new Set((Array.isArray(value) ? value : []).map((id) => String(id || '').trim()).filter(Boolean))
);

class RequirementService {
    async syncRequirementIterationMapping(requirementId, previousIterationIds, nextIterationIds) {
        const prev = normalizeIdArray(previousIterationIds);
        const next = normalizeIdArray(nextIterationIds);
        const prevSet = new Set(prev);
        const nextSet = new Set(next);

        const toAdd = next.filter((id) => !prevSet.has(id));
        const toRemove = prev.filter((id) => !nextSet.has(id));

        for (const iterationId of toAdd) {
            const rows = await prisma.$queryRaw`
                SELECT requirement_ids FROM product_iterations WHERE id = ${iterationId} LIMIT 1
            `;
            if (!rows || rows.length === 0) continue;
            const existingRequirementIds = normalizeIdArray(parseJsonArray(rows[0].requirement_ids));
            if (existingRequirementIds.includes(requirementId)) continue;
            await prisma.$executeRaw`
                UPDATE product_iterations
                SET requirement_ids = ${JSON.stringify([...existingRequirementIds, requirementId])}
                WHERE id = ${iterationId}
            `;
        }

        for (const iterationId of toRemove) {
            const rows = await prisma.$queryRaw`
                SELECT requirement_ids FROM product_iterations WHERE id = ${iterationId} LIMIT 1
            `;
            if (!rows || rows.length === 0) continue;
            const existingRequirementIds = normalizeIdArray(parseJsonArray(rows[0].requirement_ids));
            if (!existingRequirementIds.includes(requirementId)) continue;
            const nextRequirementIds = existingRequirementIds.filter((id) => id !== requirementId);
            await prisma.$executeRaw`
                UPDATE product_iterations
                SET requirement_ids = ${JSON.stringify(nextRequirementIds)}
                WHERE id = ${iterationId}
            `;
        }
    }

    buildLinkWarnings(requirement) {
        const warnings = [];
        if (denormalizeSource(requirement.source) === 'Sales Project' && !requirement.project_requirement_id && !requirement.project_name) {
            warnings.push('missing_sales_project_link');
        }
        if (!requirement.prd_id) {
            warnings.push('missing_prd_link');
        }
        const ticketIds = (() => {
            if (!requirement.ticket_ids) return [];
            if (Array.isArray(requirement.ticket_ids)) return requirement.ticket_ids;
            try {
                const parsed = JSON.parse(requirement.ticket_ids);
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        })();
        if (ticketIds.length === 0) {
            warnings.push('missing_rdtask_link');
        }
        return warnings;
    }

    /**
     * Get all product requirements with optional filters
     */
    async getRequirements(filters = {}, tenantId = null) {
        const tid = requireTenantId(tenantId);
        const {
            source,
            status,
            statuses: statusesParam,
            priority,
            search,
            customerId,
            page,
            limit,
            ids,
            productLineId,
            productManagerId,
            productManagerName,
            featureNames: featureNamesParam,
            sortBy,
            sortOrder,
        } = filters;
        const hasPagination = page !== undefined || limit !== undefined;
        const pageNum = Number(page) > 0 ? Number(page) : 1;
        const limitNum = Number(limit) > 0 ? Number(limit) : 20;
        const offset = (pageNum - 1) * limitNum;

        const fnames = (() => {
            if (!featureNamesParam) return [];
            if (Array.isArray(featureNamesParam)) {
                return featureNamesParam.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 30);
            }
            return String(featureNamesParam)
                .split('|')
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 30);
        })();

        let featureDbIds = [];
        if (fnames.length > 0) {
            const items = await prisma.quotation_function_items.findMany({
                where: { name: { in: fnames } },
                select: { id: true },
            });
            featureDbIds = items.map((i) => i.id);
            if (featureDbIds.length === 0) {
                if (hasPagination) {
                    return {
                        data: [],
                        pagination: {
                            page: pageNum,
                            limit: limitNum,
                            total: 0,
                            totalPages: 1,
                        },
                    };
                }
                return [];
            }
        }

        const whereParams = [];
        let whereClause = ` WHERE 1=1`;
        const tenantScope = await buildRequirementTenantScope(tid, 'pr');
        whereClause += ` AND (${tenantScope.sql})`;
        whereParams.push(...tenantScope.params);

        if (source) {
            if (String(source).trim() === 'RDProject') {
                whereClause += ` AND (pr.source = ? OR pr.source LIKE ?)`;
                whereParams.push('RDProject', 'RDPROJECT-%');
            } else {
                whereClause += ` AND pr.source = ?`;
                whereParams.push(source);
            }
        }

        const statusList = (() => {
            if (statusesParam == null || statusesParam === '') return [];
            return String(statusesParam)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((s) => normalizeStatus(s));
        })();
        if (statusList.length > 0) {
            whereClause += ` AND pr.status IN (${statusList.map(() => '?').join(', ')})`;
            whereParams.push(...statusList);
        } else if (status) {
            whereClause += ` AND pr.status = ?`;
            whereParams.push(normalizeStatus(status));
        }

        if (priority) {
            whereClause += ` AND pr.priority = ?`;
            whereParams.push(priority);
        }

        if (search) {
            whereClause += ` AND (pr.title LIKE ? OR pr.description LIKE ? OR pr.requirement_field LIKE ? OR p.name LIKE ?)`;
            const searchPattern = `%${search}%`;
            whereParams.push(searchPattern, searchPattern, searchPattern, searchPattern);
        }

        if (productLineId && String(productLineId).trim()) {
            whereClause += ` AND JSON_CONTAINS(COALESCE(pr.product_line_ids, JSON_ARRAY()), CAST(? AS JSON), '$')`;
            whereParams.push(JSON.stringify(String(productLineId).trim()));
        }

        if (productManagerId != null && String(productManagerId).trim() !== '' && /^\d+$/.test(String(productManagerId).trim())) {
            whereClause += ` AND pr.product_manager_id = ?`;
            whereParams.push(Number.parseInt(String(productManagerId).trim(), 10));
        }
        if (productManagerName && String(productManagerName).trim()) {
            whereClause += ` AND pm.name = ?`;
            whereParams.push(String(productManagerName).trim());
        }

        if (featureDbIds.length > 0) {
            const ors = featureDbIds.map(
                () => 'JSON_CONTAINS(COALESCE(pr.feature_ids, JSON_ARRAY()), CAST(? AS JSON), \'$\')'
            );
            whereClause += ` AND (${ors.join(' OR ')})`;
            for (const fid of featureDbIds) {
                whereParams.push(JSON.stringify(Number(fid)));
            }
        }

        if (customerId) {
            const normalizedCustomerId = String(customerId).trim();
            whereClause += ` AND (JSON_CONTAINS(COALESCE(pr.customer_ids, JSON_ARRAY()), ?)`;
            whereParams.push(JSON.stringify(normalizedCustomerId));

            const numericCustomerId = Number(normalizedCustomerId);
            if (Number.isFinite(numericCustomerId)) {
                whereClause += ` OR JSON_CONTAINS(COALESCE(pr.customer_ids, JSON_ARRAY()), ?))`;
                whereParams.push(JSON.stringify(numericCustomerId));
            } else {
                whereClause += `)`;
            }
        }

        const parsedIds = Array.isArray(ids)
            ? ids.map((id) => String(id || '').trim()).filter(Boolean)
            : String(ids || '').split(',').map((id) => id.trim()).filter(Boolean);
        if (parsedIds.length > 0) {
            const idPlaceholders = parsedIds.map(() => '?').join(', ');
            whereClause += ` AND pr.id IN (${idPlaceholders})`;
            whereParams.push(...parsedIds);
        }

        let query = `
            SELECT 
                pr.*,
                u.name as created_by_name,
                pm.name as product_manager_name,
                pm.avatar_url as product_manager_avatar_url,
                prr.project_id as project_id,
                p.name as project_name,
                pd.name as prd_name
            FROM product_requirements pr
            LEFT JOIN users u ON pr.created_by = u.id
            LEFT JOIN users pm ON pr.product_manager_id = pm.id
            LEFT JOIN project_requirements prr ON pr.project_requirement_id = prr.id
            LEFT JOIN sales_project p ON prr.project_id = p.id
            LEFT JOIN prd_documents pd ON pr.prd_id = pd.id
            ${whereClause}
        `;

        const dir = String(sortOrder || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
        const sb = String(sortBy || '').trim();
        let orderSql = 'ORDER BY pr.created_at DESC';
        if (sb === 'dueDate') {
            orderSql = `ORDER BY pr.expected_delivery_date ${dir}, pr.created_at DESC`;
        } else if (sb === 'manager') {
            orderSql = `ORDER BY pm.name ${dir}, pr.created_at DESC`;
        } else if (sb === 'status') {
            orderSql = `ORDER BY pr.status ${dir}, pr.created_at DESC`;
        } else if (sb === 'priority') {
            orderSql =
                dir === 'DESC'
                    ? `ORDER BY FIELD(pr.priority, 'Low','Medium','High','Critical') DESC, pr.created_at DESC`
                    : `ORDER BY FIELD(pr.priority, 'Critical','High','Medium','Low') DESC, pr.created_at DESC`;
        }
        query += ` ${orderSql}`;
        const selectParams = [...whereParams];
        if (hasPagination) {
            query += ` LIMIT ? OFFSET ?`;
            selectParams.push(limitNum, offset);
        }

        const requirements = await prisma.$queryRawUnsafe(query, ...selectParams);
        const mapped = requirements.map((requirement) => ({
            ...requirement,
            source: denormalizeSource(requirement.source),
            status: denormalizeStatus(requirement.status),
            linkWarnings: this.buildLinkWarnings(requirement)
        }));

        // Resolve feature_ids to names (quotation_function_items) for list display
        const parseFeatureIds = (raw) => {
            if (!raw) return [];
            let arr;
            if (typeof raw === 'string') {
                try { arr = JSON.parse(raw); } catch { return []; }
            } else {
                arr = raw;
            }
            if (!Array.isArray(arr)) return [];
            return arr.map((id) => (typeof id === 'number' ? id : Number(id))).filter((n) => Number.isFinite(n));
        };
        const allFids = [...new Set(mapped.flatMap((r) => parseFeatureIds(r.feature_ids)))];
        if (allFids.length > 0) {
            const tid = requireTenantId(tenantId);
            const items = await prisma.quotation_function_items.findMany({ where: { id: { in: allFids }, tenant_id: tid }, select: { id: true, name: true } });
            const idToName = new Map(items.map((i) => [i.id, i.name]));
            mapped.forEach((r) => {
                const fids = parseFeatureIds(r.feature_ids);
                r.feature_names = fids.map((id) => idToName.get(id) || `#${id}`);
            });
        } else {
            mapped.forEach((r) => { r.feature_names = []; });
        }

        if (!hasPagination) {
            return mapped;
        }

        const countQuery = `
            SELECT COUNT(*) as total
            FROM product_requirements pr
            ${whereClause}
        `;
        const countRows = await prisma.$queryRawUnsafe(countQuery, ...whereParams);
        const total = Number(countRows?.[0]?.total || 0);

        return {
            data: mapped,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                totalPages: Math.ceil(total / limitNum) || 1
            }
        };
    }

    /**
     * Get a single product requirement by ID
     */
    async getRequirementById(id, tenantId = null) {
        const tid = requireTenantId(tenantId);
        const tenantScope = await buildRequirementTenantScope(tid, 'pr');
        const rows = await prisma.$queryRawUnsafe(
            `SELECT pr.* FROM product_requirements pr WHERE pr.id = ? AND (${tenantScope.sql}) LIMIT 1`,
            id,
            ...tenantScope.params
        );
        const requirement = rows?.[0] || null;

        if (!requirement) {
            throw new Error('Requirement not found');
        }

        // Parse JSON fields
        const parseJsonField = (field) => {
            if (!field) return [];
            if (typeof field === 'string') {
                try {
                    return JSON.parse(field);
                } catch (e) {
                    console.error('Error parsing JSON field:', e);
                    return [];
                }
            }
            return field;
        };

        let productManagerName = null;
        let productManagerAvatarUrl = null;
        if (requirement.product_manager_id) {
            const manager = await prisma.users.findUnique({
                where: { id: Number(requirement.product_manager_id) },
                select: { name: true, avatar_url: true }
            });
            productManagerName = manager?.name || null;
            productManagerAvatarUrl = manager?.avatar_url || null;
        }

        return {
            ...requirement,
            source: denormalizeSource(requirement.source),
            status: denormalizeStatus(requirement.status),
            projectIds: parseJsonField(requirement.project_ids),
            ticketIds: parseJsonField(requirement.ticket_ids),
            customerIds: parseJsonField(requirement.customer_ids),
            productLineIds: parseJsonField(requirement.product_line_ids),
            iterationIds: parseJsonField(requirement.iteration_ids),
            featureIds: parseJsonField(requirement.feature_ids).map((id) => (typeof id === 'number' ? id : Number(id))).filter((n) => Number.isFinite(n)),
            expectedDeliveryDate: requirement.expected_delivery_date,
            requirementField: requirement.requirement_field,
            productManagerId: requirement.product_manager_id ? String(requirement.product_manager_id) : null,
            productManagerName,
            productManagerAvatarUrl,
            projectRequirementId: requirement.project_requirement_id,
            prdId: requirement.prd_id,
            cursorBranch: requirement.cursor_branch || null,
            prdLink: requirement.prd_link || null,
            prdStatus: requirement.prd_status || null,
            createdBy: requirement.created_by,
            updatedBy: requirement.updated_by,
            createdAt: requirement.created_at,
            updatedAt: requirement.updated_at,
            linkWarnings: this.buildLinkWarnings(requirement)
        };
    }

    /**
     * Create a new product requirement
     */
    async createRequirement(data, userId, tenantId = null) {
        requireTenantId(tenantId);
        const {
            title,
            description,
            priority = 'Medium',
            status = 'Pending',
            source = 'Internal',
            expectedDeliveryDate,
            productManagerId,
            requirementField,
            projectRequirementId,
            prdId,
            projectIds = [],
            ticketIds = [],
            customerIds = [],
            productLineIds = [],
            iterationIds = [],
            featureIds = []
        } = data;


        const requirement = await prisma.product_requirements.create({
            data: {
                id: uuidv4(),
                title,
                description,
                priority,
                status: normalizeStatus(status),
                source: normalizeSource(source),
                expected_delivery_date: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
                product_manager_id: productManagerId ? parseInt(productManagerId, 10) : null,
                requirement_field: requirementField || null,
                project_requirement_id: projectRequirementId || null,
                prd_id: prdId || null,
                project_ids: JSON.stringify(projectIds),
                ticket_ids: JSON.stringify(ticketIds),
                customer_ids: JSON.stringify(customerIds),
                product_line_ids: JSON.stringify(productLineIds),
                iteration_ids: JSON.stringify(iterationIds),
                feature_ids: JSON.stringify(Array.isArray(featureIds) ? featureIds : []),
                created_by: parseIntOrNull(userId),
                updated_by: parseIntOrNull(userId)
            }
        });

        await this.syncRequirementIterationMapping(requirement.id, [], iterationIds);

        // Auto-sync: Update project requirement's product_requirement_ids array
        if (projectRequirementId) {
            try {
                await prisma.$executeRaw`
                    UPDATE project_requirements 
                    SET product_requirement_ids = JSON_ARRAY_APPEND(
                        COALESCE(product_requirement_ids, '[]'), 
                        '$', 
                        ${requirement.id}
                    )
                    WHERE id = ${projectRequirementId}
                `;
            } catch (error) {
                console.error('Error updating project requirement mapping:', error);
                // Don't fail the creation if sync fails
            }
        }

        return requirement;
    }

    /**
     * Update an existing product requirement
     */
    async updateRequirement(id, data, userId, tenantId = null) {
        const tid = requireTenantId(tenantId);
        await this.getRequirementById(id, tid);
        const {
            title,
            description,
            priority,
            status,
            source,
            expectedDeliveryDate,
            productManagerId,
            requirementField,
            projectRequirementId,
            prdId,
            projectIds,
            ticketIds,
            customerIds,
            productLineIds,
            iterationIds,
            featureIds
        } = data;

        const updateData = {};
        let previousIterationIds = [];

        if (iterationIds !== undefined) {
            const existing = await prisma.product_requirements.findUnique({
                where: { id },
                select: { iteration_ids: true }
            });
            previousIterationIds = normalizeIdArray(parseJsonArray(existing?.iteration_ids));
        }

        if (userId !== undefined) {
            updateData.updated_by = parseIntOrNull(userId);
        }

        if (title !== undefined) updateData.title = title;
        if (description !== undefined) updateData.description = description;
        if (priority !== undefined) updateData.priority = priority;
        if (status !== undefined) updateData.status = normalizeStatus(status);
        if (source !== undefined) updateData.source = normalizeSource(source);
        if (expectedDeliveryDate !== undefined) {
            updateData.expected_delivery_date = expectedDeliveryDate ? new Date(expectedDeliveryDate) : null;
        }
        if (productManagerId !== undefined) {
            updateData.product_manager_id = productManagerId ? parseInt(productManagerId, 10) : null;
        }
        if (requirementField !== undefined) updateData.requirement_field = requirementField;
        if (projectRequirementId !== undefined) updateData.project_requirement_id = projectRequirementId;
        if (prdId !== undefined) updateData.prd_id = prdId || null;
        if (projectIds !== undefined) updateData.project_ids = JSON.stringify(projectIds);
        if (ticketIds !== undefined) updateData.ticket_ids = JSON.stringify(ticketIds);
        if (customerIds !== undefined) updateData.customer_ids = JSON.stringify(customerIds);
        if (productLineIds !== undefined) updateData.product_line_ids = JSON.stringify(productLineIds);
        if (iterationIds !== undefined) updateData.iteration_ids = JSON.stringify(iterationIds);
        if (featureIds !== undefined) updateData.feature_ids = JSON.stringify(Array.isArray(featureIds) ? featureIds : []);

        const requirement = await prisma.product_requirements.update({
            where: { id },
            data: updateData
        });

        if (iterationIds !== undefined) {
            await this.syncRequirementIterationMapping(id, previousIterationIds, iterationIds);
        }

        return requirement;
    }

    /**
     * Delete a product requirement
     */
    async deleteRequirement(id, tenantId = null) {
        const tid = requireTenantId(tenantId);
        // Get the requirement first to check if it has a project_requirement_id
        const requirement = await this.getRequirementById(id, tid);

        const linkedIterationIds = normalizeIdArray(parseJsonArray(requirement?.iteration_ids));

        await prisma.product_requirements.delete({
            where: { id }
        });

        await this.syncRequirementIterationMapping(id, linkedIterationIds, []);

        // Auto-sync: Remove from project requirement's product_requirement_ids array
        if (requirement && requirement.project_requirement_id) {
            try {
                await prisma.$executeRaw`
                    UPDATE project_requirements 
                    SET product_requirement_ids = JSON_REMOVE(
                        product_requirement_ids,
                        JSON_UNQUOTE(JSON_SEARCH(product_requirement_ids, 'one', ${id}))
                    )
                    WHERE id = ${requirement.project_requirement_id}
                    AND JSON_SEARCH(product_requirement_ids, 'one', ${id}) IS NOT NULL
                `;
            } catch (error) {
                console.error('Error removing product requirement from project mapping:', error);
                // Don't fail the deletion if sync fails
            }
        }

        return { success: true };
    }

    /**
     * Get requirements by source
     */
    async getRequirementsBySource(source, tenantId = null) {
        return await this.getRequirements({ source }, tenantId);
    }

    /**
     * Get requirements by status
     */
    async getRequirementsByStatus(status, tenantId = null) {
        return await this.getRequirements({ status }, tenantId);
    }
}

export default new RequirementService();
