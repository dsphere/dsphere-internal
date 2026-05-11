import prisma from '../../utils/prisma.js';
import { encrypt, decrypt } from '../../encryption.js';
import { getProjectChecklistExportData } from './projectChecklist.service.js';

const normalizeJsonArray = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

const normalizeResourceIds = (value) => {
    const items = normalizeJsonArray(value);
    return items
        .map((item) => {
            if (item && typeof item === 'object' && 'id' in item) {
                return String(item.id);
            }
            if (item === null || item === undefined) return null;
            return String(item);
        })
        .filter(Boolean);
};

const mapEnvironmentToPrisma = (value) => {
    if (value === 'Customer_IDC' || value === 'Dsphere_Cloud') return value;
    return 'Customer_IDC';
};

const normalizeDeploymentStatus = (value) => {
    const allowed = new Set(['In Progress', 'Canceled', 'Completed']);
    return allowed.has(value) ? value : 'In Progress';
};

const hasDeploymentHistoriesModel = () => {
    return !!prisma?.deployment_histories;
};

const hasDeploymentResourcesModel = () => {
    return !!prisma?.deployment_resources;
};

const normalizeSalesProjectId = (value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : null;
};

const assertSalesProjectBelongsToCustomer = async (customerId, salesProjectId, tenantId) => {
    if (!salesProjectId) return;
    const project = await prisma.projects.findFirst({
        where: {
            id: Number(salesProjectId),
            customer_id: Number(customerId),
            tenant_id: tenantId
        },
        select: { id: true }
    });
    if (!project) {
        throw new Error('Sales project does not belong to selected customer');
    }
};

const encryptCredentials = (value) => {
    if (!value) return '';
    return encrypt(value);
};

const decryptCredentials = (value) => {
    if (!value) return '';
    return decrypt(value);
};

const toDateString = (value) => {
    if (!value) return '';
    if (value instanceof Date) return value.toISOString().split('T')[0];
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
};

const formatRecord = (record, maps) => {
    const memberIds = normalizeJsonArray(record.member_ids);
    const resourceIds = normalizeJsonArray(record.resource_ids);
  const linkWarnings = [];
  if (!record.sales_project_id) linkWarnings.push('missing_sales_project_link');
  if (!record.product_line_id) linkWarnings.push('missing_product_line_link');
  if (resourceIds.length === 0) linkWarnings.push('missing_resource_link');
    return {
        id: String(record.id),
        customerId: String(record.customer_id),
        customerName: maps.customerMap.get(record.customer_id) || '',
        salesProjectId: record.sales_project_id ? String(record.sales_project_id) : '',
        salesProjectName: record.sales_project_id ? (maps.projectMap.get(record.sales_project_id) || '') : '',
        environment: record.environment,
        status: normalizeDeploymentStatus(record.status),
        productLineId: record.product_line_id,
        productLineName: maps.productLineMap.get(record.product_line_id) || '',
        date: toDateString(record.date),
        members: memberIds,
        memberNames: memberIds.map((id) => maps.memberMap.get(Number(id)) || String(id)),
        resourceIds,
        description: record.description || '',
        resources: resourceIds.length ? JSON.stringify(resourceIds) : (record.resources || ''),
        credentials: decryptCredentials(record.credentials || ''),
    linkWarnings,
        createdAt: record.created_at,
        updatedAt: record.updated_at
    };
};

const buildMaps = async (records, tenantId) => {
    const customerIds = [...new Set(records.map((r) => r.customer_id))];
    const projectIds = [
        ...new Set(records.map((r) => r.sales_project_id).filter((id) => Number.isInteger(Number(id))).map((id) => Number(id)))
    ];
    const productLineIds = [...new Set(records.map((r) => r.product_line_id))];
    const memberIds = [
        ...new Set(records.flatMap((r) => normalizeJsonArray(r.member_ids)).map((id) => Number(id)).filter((id) => Number.isInteger(id)))
    ];

    const [customers, projects, productLines, members] = await Promise.all([
        customerIds.length
            ? prisma.customers.findMany({ where: { id: { in: customerIds }, tenant_id: tenantId, }, select: { id: true, company_name: true, short_name: true } })
            : Promise.resolve([]),
        projectIds.length
            ? prisma.projects.findMany({ where: { id: { in: projectIds }, tenant_id: tenantId, }, select: { id: true, name: true } })
            : Promise.resolve([]),
        productLineIds.length
            ? prisma.product_lines.findMany({ where: { id: { in: productLineIds }, tenant_id: tenantId, }, select: { id: true, name: true } })
            : Promise.resolve([]),
        memberIds.length
            ? prisma.users.findMany({ where: { id: { in: memberIds }, tenant_id: tenantId, }, select: { id: true, name: true } })
            : Promise.resolve([])
    ]);

    return {
        customerMap: new Map(customers.map((c) => [c.id, c.short_name || c.company_name])),
        projectMap: new Map(projects.map((p) => [p.id, p.name])),
        productLineMap: new Map(productLines.map((p) => [p.id, p.name])),
        memberMap: new Map(members.map((m) => [m.id, m.name]))
    };
};

export const getDeploymentHistories = async (tenantId) => {
    const records = hasDeploymentHistoriesModel()
        ? await prisma.deployment_histories.findMany({
            where: { tenant_id: tenantId },
            orderBy: [{ date: 'desc' }, { created_at: 'desc' }]
        })
        : await prisma.$queryRawUnsafe(`
            SELECT *
            FROM deployment_histories
            WHERE tenant_id = ?
            ORDER BY date DESC, created_at DESC
        `, tenantId);

    const maps = await buildMaps(records, tenantId);
    return records.map((r) => formatRecord(r, maps));
};

export const createDeploymentHistory = async (data, tenantId) => {
    const resourceIds = normalizeResourceIds(data.resources);
    const salesProjectId = normalizeSalesProjectId(data.salesProjectId);
    const status = normalizeDeploymentStatus(data.status);
    await assertSalesProjectBelongsToCustomer(data.customerId, salesProjectId, tenantId);
    let record;
    if (hasDeploymentHistoriesModel()) {
        record = await prisma.deployment_histories.create({
            data: {
                tenant_id: tenantId,
                customer_id: Number(data.customerId),
                sales_project_id: salesProjectId,
                product_line_id: data.productLineId,
                environment: mapEnvironmentToPrisma(data.environment),
                status,
                date: new Date(data.date),
                member_ids: data.members || [],
                resource_ids: resourceIds,
                description: data.description || '',
                resources: data.resources || '',
                credentials: encryptCredentials(data.credentials || '')
            }
        });
    } else {
        await prisma.$executeRawUnsafe(
            `
            INSERT INTO deployment_histories
                (tenant_id, customer_id, sales_project_id, product_line_id, environment, status, date, member_ids, resource_ids, description, resources, credentials)
            VALUES
                (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            tenantId,
            Number(data.customerId),
            salesProjectId,
            data.productLineId,
            mapEnvironmentToPrisma(data.environment),
            status,
            data.date,
            JSON.stringify(data.members || []),
            JSON.stringify(resourceIds),
            data.description || '',
            data.resources || '',
            encryptCredentials(data.credentials || '')
        );
        const insertedRows = await prisma.$queryRawUnsafe(`
            SELECT * FROM deployment_histories WHERE tenant_id = ? ORDER BY id DESC LIMIT 1
        `, tenantId);
        record = insertedRows[0];
    }

    const maps = await buildMaps([record], tenantId);
    return formatRecord(record, maps);
};

export const updateDeploymentHistory = async (id, data, tenantId) => {
    const resourceIds = data.resources !== undefined ? normalizeResourceIds(data.resources) : undefined;
    const salesProjectId = normalizeSalesProjectId(data.salesProjectId);
    let customerIdForValidation = data.customerId !== undefined ? Number(data.customerId) : null;
    if (data.salesProjectId !== undefined && !customerIdForValidation) {
        const existing = hasDeploymentHistoriesModel()
            ? await prisma.deployment_histories.findUnique({
                where: { id: Number(id), tenant_id: tenantId },
                select: { customer_id: true }
            })
            : (await prisma.$queryRawUnsafe(
                `SELECT customer_id FROM deployment_histories WHERE id = ? AND tenant_id = ? LIMIT 1`,
                Number(id), tenantId
            ))[0];
        customerIdForValidation = existing?.customer_id ? Number(existing.customer_id) : null;
    }
    if (data.salesProjectId !== undefined && customerIdForValidation) {
        await assertSalesProjectBelongsToCustomer(customerIdForValidation, salesProjectId, tenantId);
    }
    let record;
    if (hasDeploymentHistoriesModel()) {
        const updateData = {};
        if (data.customerId !== undefined) updateData.customer_id = Number(data.customerId);
        if (data.salesProjectId !== undefined) updateData.sales_project_id = salesProjectId;
        if (data.productLineId !== undefined) updateData.product_line_id = data.productLineId;
        if (data.environment !== undefined) updateData.environment = mapEnvironmentToPrisma(data.environment);
        if (data.status !== undefined) updateData.status = normalizeDeploymentStatus(data.status);
        if (data.date !== undefined) updateData.date = new Date(data.date);
        if (data.members !== undefined) updateData.member_ids = data.members || [];
        if (resourceIds !== undefined) updateData.resource_ids = resourceIds;
        if (data.description !== undefined) updateData.description = data.description || '';
        if (data.resources !== undefined) updateData.resources = data.resources || '';
        if (data.credentials !== undefined) updateData.credentials = encryptCredentials(data.credentials || '');

        record = await prisma.deployment_histories.update({
            where: { id: Number(id), tenant_id: tenantId },
            data: updateData
        });
    } else {
        const fields = [];
        const params = [];
        if (data.customerId !== undefined) {
            fields.push('customer_id = ?');
            params.push(Number(data.customerId));
        }
        if (data.productLineId !== undefined) {
            fields.push('product_line_id = ?');
            params.push(data.productLineId);
        }
        if (data.salesProjectId !== undefined) {
            fields.push('sales_project_id = ?');
            params.push(salesProjectId);
        }
        if (data.environment !== undefined) {
            fields.push('environment = ?');
            params.push(mapEnvironmentToPrisma(data.environment));
        }
        if (data.status !== undefined) {
            fields.push('status = ?');
            params.push(normalizeDeploymentStatus(data.status));
        }
        if (data.date !== undefined) {
            fields.push('date = ?');
            params.push(data.date);
        }
        if (data.members !== undefined) {
            fields.push('member_ids = ?');
            params.push(JSON.stringify(data.members || []));
        }
        if (resourceIds !== undefined) {
            fields.push('resource_ids = ?');
            params.push(JSON.stringify(resourceIds));
        }
        if (data.description !== undefined) {
            fields.push('description = ?');
            params.push(data.description || '');
        }
        if (data.resources !== undefined) {
            fields.push('resources = ?');
            params.push(data.resources || '');
        }
        if (data.credentials !== undefined) {
            fields.push('credentials = ?');
            params.push(encryptCredentials(data.credentials || ''));
        }
        fields.push('updated_at = CURRENT_TIMESTAMP');
        params.push(Number(id));
        params.push(tenantId);

        if (fields.length > 0) {
            const query = `
                UPDATE deployment_histories
                SET ${fields.join(', ')}
                WHERE id = ? AND tenant_id = ?
            `;
            await prisma.$executeRawUnsafe(query, ...params);
        }
        const rows = await prisma.$queryRawUnsafe(
            `SELECT * FROM deployment_histories WHERE id = ? AND tenant_id = ? LIMIT 1`,
            Number(id), tenantId
        );
        record = rows[0];
    }

    const maps = await buildMaps([record], tenantId);
    return formatRecord(record, maps);
};

export const deleteDeploymentHistory = async (id, tenantId) => {
    if (hasDeploymentHistoriesModel()) {
        await prisma.deployment_histories.delete({ where: { id: Number(id), tenant_id: tenantId } });
    } else {
        await prisma.$executeRawUnsafe(`DELETE FROM deployment_histories WHERE id = ? AND tenant_id = ?`, Number(id), tenantId);
    }
    return { success: true };
};

const parseSelectedResources = (resourceIdsValue, resourcesValue) => {
    const ids = normalizeJsonArray(resourceIdsValue).map((id) => String(id));
    const resourcesParsed = normalizeJsonArray(resourcesValue);
    const quantityMap = new Map();
    const extraIds = [];

    resourcesParsed.forEach((item) => {
        if (item && typeof item === 'object' && 'id' in item) {
            const id = String(item.id);
            extraIds.push(id);
            if (item.quantity !== undefined && item.quantity !== null) {
                quantityMap.set(id, String(item.quantity));
            }
        } else if (item !== null && item !== undefined) {
            extraIds.push(String(item));
        }
    });

    const mergedIds = [...new Set([...ids, ...extraIds])];
    return { ids: mergedIds, quantityMap };
};

export const getDeploymentHistoryResourcesForPdf = async (id, tenantId) => {
    const history = hasDeploymentHistoriesModel()
        ? await prisma.deployment_histories.findUnique({ where: { id: Number(id), tenant_id: tenantId } })
        : (await prisma.$queryRawUnsafe(`SELECT * FROM deployment_histories WHERE id = ? AND tenant_id = ? LIMIT 1`, Number(id), tenantId))[0];

    if (!history) {
        throw new Error('Deployment history not found');
    }

    const maps = await buildMaps([history], tenantId);
    const { ids: selectedResourceIds, quantityMap } = parseSelectedResources(history.resource_ids, history.resources);
    const resourceIntIds = selectedResourceIds.map((rid) => Number(rid)).filter((rid) => Number.isInteger(rid));

    const resources = resourceIntIds.length
        ? (hasDeploymentResourcesModel()
            ? await prisma.deployment_resources.findMany({ where: { id: { in: resourceIntIds }, tenant_id: tenantId } })
            : await prisma.$queryRawUnsafe(
                `SELECT * FROM deployment_resources WHERE id IN (${resourceIntIds.map(() => '?').join(',')}) AND tenant_id = ?`,
                ...resourceIntIds, tenantId
            ))
        : [];

    const resourceRows = resources.map((resource) => {
        const idKey = String(resource.id);
        return {
            id: idKey,
            category: resource.resource_category || '-',
            type: resource.resource_type || '-',
            quantity: quantityMap.get(idKey) || resource.quantity || '-'
        };
    });

    return {
        deployment: formatRecord(history, maps),
        resourceRows
    };
};

export const getDeploymentOfficialPdfData = async (id, tenantId) => {
    const history = hasDeploymentHistoriesModel()
        ? await prisma.deployment_histories.findUnique({ where: { id: Number(id), tenant_id: tenantId } })
        : (await prisma.$queryRawUnsafe(`SELECT * FROM deployment_histories WHERE id = ? AND tenant_id = ? LIMIT 1`, Number(id), tenantId))[0];

    if (!history) {
        throw new Error('Deployment history not found');
    }
    if (!history.sales_project_id) {
        throw new Error('Sales project is required for official deployment export');
    }

    const maps = await buildMaps([history], tenantId);
    const deployment = formatRecord(history, maps);
    const checklistData = await getProjectChecklistExportData(String(history.sales_project_id), tenantId);
    const { ids: selectedResourceIds, quantityMap } = parseSelectedResources(history.resource_ids, history.resources);
    const resourceIntIds = selectedResourceIds.map((rid) => Number(rid)).filter((rid) => Number.isInteger(rid));

    const resources = resourceIntIds.length
        ? (hasDeploymentResourcesModel()
            ? await prisma.deployment_resources.findMany({ where: { id: { in: resourceIntIds }, tenant_id: tenantId } })
            : await prisma.$queryRawUnsafe(
                `SELECT * FROM deployment_resources WHERE id IN (${resourceIntIds.map(() => '?').join(',')}) AND tenant_id = ?`,
                ...resourceIntIds, tenantId
            ))
        : [];

    const resourceRows = resources.map((resource) => {
        const idKey = String(resource.id);
        return {
            id: idKey,
            category: resource.resource_category || '-',
            type: resource.resource_type || '-',
            requiredLevel: resource.required_level || '-',
            quantity: quantityMap.get(idKey) || resource.quantity || '-',
            configuration: resource.configuration || '-',
            usageDescription: resource.usage_description || '-'
        };
    });

    return {
        deployment,
        checklistData,
        resourceRows
    };
};
